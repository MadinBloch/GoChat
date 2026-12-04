package conversations

import (
	"context"
	"errors"
	"strings"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/broadcast"
	"go.laravel.com/date"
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

type NewMessage struct {
	Content          string `json:"content"`
	ReplyToMessageID *int64 `json:"reply_to_message_id"`
	conversationID   int64
}

func (f *NewMessage) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Content, rule.Required, rule.Max(10000)),
		rule.Field(&f.ReplyToMessageID, model.Exists[models.Message]().Where("conversation_id", f.conversationID).Where("deleted_at", nil)),
	)
}

type UpdateMessage struct {
	Content string `json:"content"`
}

func (f *UpdateMessage) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Content, rule.Required, rule.Max(10000)),
	)
}

type ReplyMessageResponse struct {
	ID        int64               `json:"id"`
	Content   string              `json:"content"`
	Sender    ParticipantResponse `json:"sender"`
	DeletedAt *time.Time          `json:"deleted_at"`
	CreatedAt time.Time           `json:"created_at"`
}

type MessageResponse struct {
	ID               int64                    `json:"id"`
	Content          string                   `json:"content"`
	Sender           ParticipantResponse      `json:"sender"`
	ReplyToMessageID *int64                   `json:"reply_to_message_id"`
	ReplyTo          *ReplyMessageResponse    `json:"reply_to"`
	Reactions        []events.ReactionSummary `json:"reactions"`
	DeliveredAt      *time.Time               `json:"delivered_at"`
	SeenAt           *time.Time               `json:"seen_at"`
	EditedAt         *time.Time               `json:"edited_at"`
	DeletedAt        *time.Time               `json:"deleted_at"`
	CreatedAt        time.Time                `json:"created_at"`
	UpdatedAt        time.Time                `json:"updated_at"`
}

func MessageStore(r *web.Request) *web.Response {
	conversation, failure := participantConversation(r)
	if failure != nil {
		return failure
	}

	form := NewMessage{conversationID: conversation.ID}
	if err := r.ValidateInto(&form); err != nil {
		return web.Fail(err)
	}

	current := models.CurrentUser(r)
	recipientID := conversation.OtherParticipantID(current.ID)

	var message models.Message
	err := db.Transaction(r, func(ctx context.Context) error {
		message = models.Message{
			ConversationID:   conversation.ID,
			SenderID:         current.ID,
			ReplyToMessageID: form.ReplyToMessageID,
			Content:          strings.TrimSpace(form.Content),
		}
		if err := model.Create(ctx, &message); err != nil {
			return err
		}

		loaded, err := model.Query[models.Message]().
			With("sender", "reply_to", "reply_to.sender").
			Find(ctx, message.ID)
		if err != nil {
			return err
		}
		message = loaded

		unreadCount, err := actions.UnreadCountForUser(ctx, conversation.ID, recipientID)
		if err != nil {
			return err
		}

		if err := event.Dispatch(broadcast.ToOthers(ctx), events.MessageCreated{
			ID:               message.ID,
			ConversationID:   message.ConversationID,
			Content:          message.Content,
			Sender:           eventSender(message.Sender),
			ReplyToMessageID: message.ReplyToMessageID,
			ReplyTo:          eventReplyMessage(message.ReplyTo),
			Reactions:        []events.ReactionSummary{},
			DeliveredAt:      message.DeliveredAt,
			SeenAt:           message.SeenAt,
			EditedAt:         message.EditedAt,
			DeletedAt:        message.DeletedAt,
			CreatedAt:        message.CreatedAt,
			UpdatedAt:        message.UpdatedAt,
		}); err != nil {
			return err
		}

		return event.Dispatch(ctx, events.UnreadCountUpdated{
			UserID:         recipientID,
			ConversationID: conversation.ID,
			UnreadCount:    unreadCount,
		})
	})
	if err != nil {
		return web.Fail(err)
	}

	return web.Created(messageResponse(&message))
}

func MessageIndex(r *web.Request) *web.Response {
	conversation, failure := participantConversation(r)
	if failure != nil {
		return failure
	}

	current := models.CurrentUser(r)
	hiddenForUser := db.Table("message_deletions").
		Select("message_id").
		WhereEq("user_id", current.ID)

	messages, err := model.Query[models.Message]().
		WhereEq("conversation_id", conversation.ID).
		WhereNotIn("id", hiddenForUser).
		With("sender", "reply_to", "reply_to.sender").
		OrderBy("created_at").
		OrderBy("id").
		Paginate(r, r.Page(20))
	if err != nil {
		return web.Fail(err)
	}

	items := messages.Items()
	messageIDs := make([]int64, 0, len(items))
	replyIDs := make([]int64, 0, len(items))
	for i := range items {
		if items[i].DeletedAt == nil {
			messageIDs = append(messageIDs, items[i].ID)
		}
		if items[i].ReplyToMessageID != nil {
			replyIDs = append(replyIDs, *items[i].ReplyToMessageID)
		}
	}

	hiddenReplies, err := actions.HiddenMessageIDsForUser(r, current.ID, replyIDs)
	if err != nil {
		return web.Fail(err)
	}

	reactionsByMessage, err := actions.ReactionsForMessages(r, messageIDs)
	if err != nil {
		return web.Fail(err)
	}

	return web.JSON(messages.Map(func(message models.Message) MessageResponse {
		return messageResponseForUser(&message, hiddenReplies, reactionsByMessage[message.ID])
	}))
}

func MessageUpdate(r *web.Request) *web.Response {
	conversation, failure := participantConversation(r)
	if failure != nil {
		return failure
	}

	message, failure := conversationMessage(r, conversation.ID)
	if failure != nil {
		return failure
	}

	if err := auth.Authorize(r, models.UpdateMessage(&message)); err != nil {
		return web.Fail(err)
	}

	if message.DeletedAt != nil {
		return web.Invalid("content", "Deleted messages cannot be edited.")
	}

	form, err := r.Validate[UpdateMessage]()
	if err != nil {
		return web.Fail(err)
	}

	var reactions []events.ReactionSummary
	err = db.Transaction(r, func(ctx context.Context) error {
		now := date.Now(ctx)
		if err := model.Update(ctx, &message, db.Values{
			"content":   strings.TrimSpace(form.Content),
			"edited_at": now,
		}); err != nil {
			return err
		}

		loaded, err := model.Query[models.Message]().
			With("sender", "reply_to", "reply_to.sender").
			Find(ctx, message.ID)
		if err != nil {
			return err
		}
		message = loaded

		reactions, err = actions.ReactionsForMessage(ctx, message.ID)
		if err != nil {
			return err
		}

		return event.Dispatch(broadcast.ToOthers(ctx), events.MessageUpdated{
			ID:               message.ID,
			ConversationID:   message.ConversationID,
			Content:          message.Content,
			Sender:           eventSender(message.Sender),
			ReplyToMessageID: message.ReplyToMessageID,
			ReplyTo:          eventReplyMessage(message.ReplyTo),
			Reactions:        reactions,
			DeliveredAt:      message.DeliveredAt,
			SeenAt:           message.SeenAt,
			EditedAt:         message.EditedAt,
			DeletedAt:        message.DeletedAt,
			CreatedAt:        message.CreatedAt,
			UpdatedAt:        message.UpdatedAt,
		})
	})
	if err != nil {
		return web.Fail(err)
	}

	return web.JSON(messageResponseForUser(&message, nil, reactions))
}

func MessageDestroy(r *web.Request) *web.Response {
	conversation, failure := participantConversation(r)
	if failure != nil {
		return failure
	}

	message, failure := conversationMessage(r, conversation.ID)
	if failure != nil {
		return failure
	}

	if err := auth.Authorize(r, models.DeleteMessageForEveryone(&message)); err != nil {
		return web.Fail(err)
	}

	if message.DeletedAt != nil {
		loaded, err := model.Query[models.Message]().
			With("sender", "reply_to", "reply_to.sender").
			Find(r, message.ID)
		if err != nil {
			return web.Fail(err)
		}
		return web.JSON(messageResponse(&loaded))
	}

	recipientID := conversation.OtherParticipantID(message.SenderID)

	err := db.Transaction(r, func(ctx context.Context) error {
		now := date.Now(ctx)
		if err := model.Update(ctx, &message, db.Values{
			"content":    "",
			"deleted_at": now,
		}); err != nil {
			return err
		}

		if _, err := db.Table("message_reactions").
			WhereEq("message_id", message.ID).
			Delete(ctx); err != nil {
			return err
		}

		loaded, err := model.Query[models.Message]().
			With("sender", "reply_to", "reply_to.sender").
			Find(ctx, message.ID)
		if err != nil {
			return err
		}
		message = loaded

		if message.SeenAt == nil {
			unreadCount, updated, err := actions.DecrementUnreadCountForUser(ctx, conversation.ID, recipientID)
			if err != nil {
				return err
			}
			if updated {
				if err := event.Dispatch(ctx, events.UnreadCountUpdated{
					UserID:         recipientID,
					ConversationID: conversation.ID,
					UnreadCount:    unreadCount,
				}); err != nil {
					return err
				}
			}
		}

		return event.Dispatch(broadcast.ToOthers(ctx), events.MessageDeleted{
			ID:               message.ID,
			ConversationID:   message.ConversationID,
			Content:          "",
			Sender:           eventSender(message.Sender),
			ReplyToMessageID: message.ReplyToMessageID,
			ReplyTo:          nil,
			DeliveredAt:      message.DeliveredAt,
			SeenAt:           message.SeenAt,
			EditedAt:         nil,
			DeletedAt:        message.DeletedAt,
			CreatedAt:        message.CreatedAt,
			UpdatedAt:        message.UpdatedAt,
		})
	})
	if err != nil {
		return web.Fail(err)
	}

	return web.JSON(messageResponse(&message))
}

func conversationMessage(r *web.Request, conversationID int64) (models.Message, *web.Response) {
	messageID, err := r.PathInt("message")
	if err != nil {
		return models.Message{}, web.Abort(404)
	}

	message, err := model.Query[models.Message]().
		WhereEq("id", messageID).
		WhereEq("conversation_id", conversationID).
		First(r)
	if err != nil {
		var notFound *db.NotFoundError
		if errors.As(err, &notFound) {
			return models.Message{}, web.Abort(404)
		}
		return models.Message{}, web.Fail(err)
	}

	return message, nil
}

func participantConversation(r *web.Request) (models.Conversation, *web.Response) {
	conversationID, err := r.PathInt("conversation")
	if err != nil {
		return models.Conversation{}, web.Abort(404)
	}

	current := models.CurrentUser(r)
	conversation, err := actions.ParticipantConversation(r, conversationID, current.ID)
	if err != nil {
		var notFound *db.NotFoundError
		if errors.As(err, &notFound) {
			return models.Conversation{}, web.Abort(404)
		}
		return models.Conversation{}, web.Fail(err)
	}

	return conversation, nil
}

func messageResponse(message *models.Message) MessageResponse {
	return messageResponseForUser(message, nil, nil)
}

func messageResponseForUser(
	message *models.Message,
	hiddenReplyIDs map[int64]bool,
	reactions []events.ReactionSummary,
) MessageResponse {
	if reactions == nil {
		reactions = []events.ReactionSummary{}
	}

	if message.DeletedAt != nil {
		return MessageResponse{
			ID:               message.ID,
			Content:          "",
			Sender:           participantResponse(message.Sender),
			ReplyToMessageID: message.ReplyToMessageID,
			ReplyTo:          nil,
			Reactions:        []events.ReactionSummary{},
			DeliveredAt:      message.DeliveredAt,
			SeenAt:           message.SeenAt,
			EditedAt:         nil,
			DeletedAt:        message.DeletedAt,
			CreatedAt:        message.CreatedAt,
			UpdatedAt:        message.UpdatedAt,
		}
	}

	var replyTo *ReplyMessageResponse
	if message.ReplyTo != nil && !hiddenReplyIDs[message.ReplyTo.ID] {
		replyContent := message.ReplyTo.Content
		if message.ReplyTo.DeletedAt != nil {
			replyContent = ""
		}
		replyTo = &ReplyMessageResponse{
			ID:        message.ReplyTo.ID,
			Content:   replyContent,
			Sender:    participantResponse(message.ReplyTo.Sender),
			DeletedAt: message.ReplyTo.DeletedAt,
			CreatedAt: message.ReplyTo.CreatedAt,
		}
	}

	return MessageResponse{
		ID:               message.ID,
		Content:          message.Content,
		Sender:           participantResponse(message.Sender),
		ReplyToMessageID: message.ReplyToMessageID,
		ReplyTo:          replyTo,
		Reactions:        reactions,
		DeliveredAt:      message.DeliveredAt,
		SeenAt:           message.SeenAt,
		EditedAt:         message.EditedAt,
		DeletedAt:        message.DeletedAt,
		CreatedAt:        message.CreatedAt,
		UpdatedAt:        message.UpdatedAt,
	}
}

func eventSender(user *models.User) events.Sender {
	if user == nil {
		return events.Sender{}
	}
	return events.Sender{
		ID:    user.ID,
		Name:  user.Name,
		Email: user.Email,
	}
}

func eventReplyMessage(message *models.Message) *events.ReplyMessage {
	if message == nil {
		return nil
	}
	content := message.Content
	if message.DeletedAt != nil {
		content = ""
	}
	return &events.ReplyMessage{
		ID:        message.ID,
		Content:   content,
		Sender:    eventSender(message.Sender),
		DeletedAt: message.DeletedAt,
		CreatedAt: message.CreatedAt,
	}
}
