package messagedeletions

import (
	"context"
	"errors"

	"go.laravel.com/date"
	"go.laravel.com/db"
	"go.laravel.com/event"
	"go.laravel.com/model"
	"go.laravel.com/web"

	"app/actions"
	"app/events"
	"app/models"
)

func Store(r *web.Request) *web.Response {
	conversationID, err := r.PathInt("conversation")
	if err != nil {
		return web.Abort(404)
	}

	messageID, err := r.PathInt("message")
	if err != nil {
		return web.Abort(404)
	}

	current := models.CurrentUser(r)
	if _, err := actions.ParticipantConversation(r, conversationID, current.ID); err != nil {
		var notFound *db.NotFoundError
		if errors.As(err, &notFound) {
			return web.Abort(404)
		}
		return web.Fail(err)
	}

	message, err := model.Query[models.Message]().
		WhereEq("id", messageID).
		WhereEq("conversation_id", conversationID).
		First(r)
	if err != nil {
		var notFound *db.NotFoundError
		if errors.As(err, &notFound) {
			return web.Abort(404)
		}
		return web.Fail(err)
	}

	err = db.Transaction(r, func(ctx context.Context) error {
		now := date.Now(ctx)
		inserted, err := db.Table("message_deletions").InsertOrIgnore(ctx, db.Values{
			"message_id": message.ID,
			"user_id":    current.ID,
			"created_at": now,
		})
		if err != nil {
			return err
		}

		if inserted > 0 && message.SenderID != current.ID && message.SeenAt == nil && message.DeletedAt == nil {
			unreadCount, updated, err := actions.DecrementUnreadCountForUser(ctx, conversationID, current.ID)
			if err != nil {
				return err
			}
			if updated {
				return event.Dispatch(ctx, events.UnreadCountUpdated{
					UserID:         current.ID,
					ConversationID: conversationID,
					UnreadCount:    unreadCount,
				})
			}
		}

		return nil
	})
	if err != nil {
		return web.Fail(err)
	}

	return web.NoContent()
}
