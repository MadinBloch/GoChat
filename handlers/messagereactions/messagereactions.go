package messagereactions

import (
	"context"
	"errors"
	"strings"

	"go.laravel.com/broadcast"
	"go.laravel.com/db"
	"go.laravel.com/event"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/actions"
	"app/events"
	"app/models"
)

type ToggleReaction struct {
	Emoji string `json:"emoji"`
}

func (f *ToggleReaction) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Emoji, rule.Required, rule.In("👍", "😂", "😮", "😢", "🔥")),
	)
}

type ReactionResponse struct {
	MessageID      int64                    `json:"message_id"`
	ConversationID int64                    `json:"conversation_id"`
	Reactions      []events.ReactionSummary `json:"reactions"`
}

func Store(r *web.Request) *web.Response {
	conversationID, message, current, failure := authorizedMessage(r)
	if failure != nil {
		return failure
	}

	if message.DeletedAt != nil {
		return web.Invalid("emoji", "Deleted messages cannot be reacted to.")
	}

	form, err := r.Validate[ToggleReaction]()
	if err != nil {
		return web.Fail(err)
	}

	emoji := strings.TrimSpace(form.Emoji)
	var reactions []events.ReactionSummary

	err = db.Transaction(r, func(ctx context.Context) error {
		existing, err := model.Query[models.MessageReaction]().
			WhereEq("message_id", message.ID).
			WhereEq("user_id", current.ID).
			First(ctx)
		if err == nil {
			if existing.Emoji == emoji {
				if err := model.Delete(ctx, &existing); err != nil {
					return err
				}
			} else {
				if err := model.Update(ctx, &existing, db.Values{"emoji": emoji}); err != nil {
					return err
				}
			}
		} else {
			var notFound *db.NotFoundError
			if !errors.As(err, &notFound) {
				return err
			}

			reaction := models.MessageReaction{
				MessageID: message.ID,
				UserID:    current.ID,
				Emoji:     emoji,
			}
			if err := model.Create(ctx, &reaction); err != nil {
				return err
			}
		}

		reactions, err = actions.ReactionsForMessage(ctx, message.ID)
		if err != nil {
			return err
		}

		return event.Dispatch(broadcast.ToOthers(ctx), events.MessageReactionsUpdated{
			MessageID:      message.ID,
			ConversationID: conversationID,
			Reactions:      reactions,
		})
	})
	if err != nil {
		return web.Fail(err)
	}

	return web.JSON(ReactionResponse{
		MessageID:      message.ID,
		ConversationID: conversationID,
		Reactions:      reactions,
	})
}

func Destroy(r *web.Request) *web.Response {
	conversationID, message, current, failure := authorizedMessage(r)
	if failure != nil {
		return failure
	}

	var reactions []events.ReactionSummary
	err := db.Transaction(r, func(ctx context.Context) error {
		deleted, err := db.Table("message_reactions").
			WhereEq("message_id", message.ID).
			WhereEq("user_id", current.ID).
			Delete(ctx)
		if err != nil {
			return err
		}

		reactions, err = actions.ReactionsForMessage(ctx, message.ID)
		if err != nil {
			return err
		}

		if deleted > 0 {
			return event.Dispatch(broadcast.ToOthers(ctx), events.MessageReactionsUpdated{
				MessageID:      message.ID,
				ConversationID: conversationID,
				Reactions:      reactions,
			})
		}

		return nil
	})
	if err != nil {
		return web.Fail(err)
	}

	return web.JSON(ReactionResponse{
		MessageID:      message.ID,
		ConversationID: conversationID,
		Reactions:      reactions,
	})
}

func authorizedMessage(r *web.Request) (int64, models.Message, *models.User, *web.Response) {
	conversationID, err := r.PathInt("conversation")
	if err != nil {
		return 0, models.Message{}, nil, web.Abort(404)
	}

	messageID, err := r.PathInt("message")
	if err != nil {
		return 0, models.Message{}, nil, web.Abort(404)
	}

	current := models.CurrentUser(r)
	if _, err := actions.ParticipantConversation(r, conversationID, current.ID); err != nil {
		var notFound *db.NotFoundError
		if errors.As(err, &notFound) {
			return 0, models.Message{}, nil, web.Abort(404)
		}
		return 0, models.Message{}, nil, web.Fail(err)
	}

	message, err := model.Query[models.Message]().
		WhereEq("id", messageID).
		WhereEq("conversation_id", conversationID).
		First(r)
	if err != nil {
		var notFound *db.NotFoundError
		if errors.As(err, &notFound) {
			return 0, models.Message{}, nil, web.Abort(404)
		}
		return 0, models.Message{}, nil, web.Fail(err)
	}

	hidden, err := actions.HiddenMessageIDsForUser(r, current.ID, []int64{message.ID})
	if err != nil {
		return 0, models.Message{}, nil, web.Fail(err)
	}
	if hidden[message.ID] {
		return 0, models.Message{}, nil, web.Abort(404)
	}

	return conversationID, message, current, nil
}
