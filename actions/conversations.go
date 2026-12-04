package actions

import (
	"context"
	"errors"

	"go.laravel.com/broadcast"
	"go.laravel.com/date"
	"go.laravel.com/db"
	"go.laravel.com/event"
	"go.laravel.com/model"

	"app/events"
	"app/models"
)

type unreadCountRow struct {
	ConversationID int64 `db:"conversation_id"`
	UnreadCount    int64 `db:"unread_count"`
}

type undeliveredMessageRow struct {
	ID             int64 `db:"id"`
	ConversationID int64 `db:"conversation_id"`
}

func ParticipantConversation(ctx context.Context, conversationID, userID int64) (models.Conversation, error) {
	return model.Query[models.Conversation]().
		WhereEq("id", conversationID).
		WhereGroup(func(q *model.Builder[models.Conversation]) *model.Builder[models.Conversation] {
			return q.WhereEq("participant_one_id", userID).OrWhereEq("participant_two_id", userID)
		}).
		First(ctx)
}

func UnreadCountsForUser(ctx context.Context, userID int64, conversationIDs []int64) (map[int64]int64, error) {
	counts := make(map[int64]int64, len(conversationIDs))
	if len(conversationIDs) == 0 {
		return counts, nil
	}

	rows, err := db.Table("conversation_unread_counts").
		WhereEq("user_id", userID).
		WhereIn("conversation_id", conversationIDs).
		Get[unreadCountRow](ctx)
	if err != nil {
		return nil, err
	}

	for i := range rows {
		counts[rows[i].ConversationID] = rows[i].UnreadCount
	}

	return counts, nil
}

func UnreadCountForUser(ctx context.Context, conversationID, userID int64) (int64, error) {
	count, err := model.Query[models.ConversationUnreadCount]().
		WhereEq("conversation_id", conversationID).
		WhereEq("user_id", userID).
		Value[int64](ctx, "unread_count")
	if err != nil {
		var notFound *db.NotFoundError
		if errors.As(err, &notFound) {
			return 0, nil
		}
		return 0, err
	}

	return count, nil
}

func DecrementUnreadCountForUser(ctx context.Context, conversationID, userID int64) (int64, bool, error) {
	now := date.Now(ctx)
	affected, err := db.Table("conversation_unread_counts").
		WhereEq("conversation_id", conversationID).
		WhereEq("user_id", userID).
		WhereGt("unread_count", 0).
		Update(ctx, db.Values{
			"unread_count": db.Raw("unread_count - 1"),
			"updated_at":   now,
		})
	if err != nil {
		return 0, false, err
	}
	if affected == 0 {
		return 0, false, nil
	}

	unreadCount, err := UnreadCountForUser(ctx, conversationID, userID)
	if err != nil {
		return 0, false, err
	}

	return unreadCount, true, nil
}

type hiddenMessageRow struct {
	MessageID int64 `db:"message_id"`
}

func HiddenMessageIDsForUser(ctx context.Context, userID int64, messageIDs []int64) (map[int64]bool, error) {
	hidden := make(map[int64]bool)
	if len(messageIDs) == 0 {
		return hidden, nil
	}

	rows, err := db.Table("message_deletions").
		Select("message_id").
		WhereEq("user_id", userID).
		WhereIn("message_id", messageIDs).
		Get[hiddenMessageRow](ctx)
	if err != nil {
		return nil, err
	}

	for i := range rows {
		hidden[rows[i].MessageID] = true
	}

	return hidden, nil
}

func ReactionsForMessage(ctx context.Context, messageID int64) ([]events.ReactionSummary, error) {
	byMessage, err := ReactionsForMessages(ctx, []int64{messageID})
	if err != nil {
		return nil, err
	}
	if list, ok := byMessage[messageID]; ok {
		return list, nil
	}
	return []events.ReactionSummary{}, nil
}

func ReactionsForMessages(ctx context.Context, messageIDs []int64) (map[int64][]events.ReactionSummary, error) {
	result := make(map[int64][]events.ReactionSummary, len(messageIDs))
	if len(messageIDs) == 0 {
		return result, nil
	}

	reactions, err := model.Query[models.MessageReaction]().
		WhereIn("message_id", messageIDs).
		OrderBy("created_at").
		OrderBy("id").
		Get(ctx)
	if err != nil {
		return nil, err
	}

	type emojiIndex map[string]int
	indices := make(map[int64]emojiIndex)

	for i := range reactions {
		reaction := reactions[i]
		byEmoji, ok := indices[reaction.MessageID]
		if !ok {
			byEmoji = make(emojiIndex)
			indices[reaction.MessageID] = byEmoji
		}

		idx, exists := byEmoji[reaction.Emoji]
		if !exists {
			idx = len(result[reaction.MessageID])
			byEmoji[reaction.Emoji] = idx
			result[reaction.MessageID] = append(result[reaction.MessageID], events.ReactionSummary{
				Emoji:   reaction.Emoji,
				Count:   0,
				UserIDs: []int64{},
			})
		}

		summary := &result[reaction.MessageID][idx]
		summary.Count++
		summary.UserIDs = append(summary.UserIDs, reaction.UserID)
	}

	return result, nil
}

type latestMessageIDRow struct {
	ConversationID int64 `db:"conversation_id"`
	LatestID       int64 `db:"latest_id"`
}

func LastMessagesForUser(ctx context.Context, userID int64, conversationIDs []int64) (map[int64]models.Message, error) {
	result := make(map[int64]models.Message, len(conversationIDs))
	if len(conversationIDs) == 0 {
		return result, nil
	}

	hiddenForUser := db.Table("message_deletions").
		Select("message_id").
		WhereEq("user_id", userID)

	latestRows, err := db.Table("messages").
		Select("conversation_id").
		SelectRaw("max(id) as latest_id").
		WhereIn("conversation_id", conversationIDs).
		WhereNotIn("id", hiddenForUser).
		GroupBy("conversation_id").
		Get[latestMessageIDRow](ctx)
	if err != nil {
		return nil, err
	}
	if len(latestRows) == 0 {
		return result, nil
	}

	latestIDs := make([]int64, len(latestRows))
	for i := range latestRows {
		latestIDs[i] = latestRows[i].LatestID
	}

	messages, err := model.Query[models.Message]().
		WhereIn("id", latestIDs).
		Get(ctx)
	if err != nil {
		return nil, err
	}

	for i := range messages {
		result[messages[i].ConversationID] = messages[i]
	}

	return result, nil
}

func MarkConversationAsRead(ctx context.Context, conversationID, userID int64) error {
	return db.Transaction(ctx, func(ctx context.Context) error {
		now := date.Now(ctx)

		affected, err := db.Table("conversation_unread_counts").
			WhereEq("conversation_id", conversationID).
			WhereEq("user_id", userID).
			WhereGt("unread_count", 0).
			Update(ctx, db.Values{
				"unread_count": 0,
				"updated_at":   now,
			})
		if err != nil {
			return err
		}

		if affected > 0 {
			if err := event.Dispatch(broadcast.ToOthers(ctx), events.UnreadCountUpdated{
				UserID:         userID,
				ConversationID: conversationID,
				UnreadCount:    0,
			}); err != nil {
				return err
			}
		}

		seenIDs, err := db.Table("messages").
			WhereEq("conversation_id", conversationID).
			WhereNe("sender_id", userID).
			WhereNull("seen_at").
			WhereNull("deleted_at").
			OrderBy("id").
			LockForUpdate().
			Pluck[int64](ctx, "id")
		if err != nil {
			return err
		}
		if len(seenIDs) == 0 {
			return nil
		}

		_, err = db.Table("messages").
			WhereIn("id", seenIDs).
			WhereNull("seen_at").
			Update(ctx, db.Values{
				"delivered_at": db.Raw("coalesce(delivered_at, ?)", now),
				"seen_at":      now,
				"updated_at":   now,
			})
		if err != nil {
			return err
		}

		return event.Dispatch(broadcast.ToOthers(ctx), events.MessagesSeen{
			ConversationID: conversationID,
			MessageIDs:     seenIDs,
			SeenAt:         now,
		})
	})
}

func MarkConversationAsDelivered(ctx context.Context, conversationID, userID int64) ([]int64, error) {
	deliveredIDs := make([]int64, 0)

	err := db.Transaction(ctx, func(ctx context.Context) error {
		now := date.Now(ctx)

		ids, err := db.Table("messages").
			WhereEq("conversation_id", conversationID).
			WhereNe("sender_id", userID).
			WhereNull("delivered_at").
			WhereNull("deleted_at").
			OrderBy("id").
			LockForUpdate().
			Pluck[int64](ctx, "id")
		if err != nil {
			return err
		}
		if len(ids) == 0 {
			return nil
		}

		_, err = db.Table("messages").
			WhereIn("id", ids).
			WhereNull("delivered_at").
			Update(ctx, db.Values{
				"delivered_at": now,
				"updated_at":   now,
			})
		if err != nil {
			return err
		}

		deliveredIDs = ids

		return event.Dispatch(broadcast.ToOthers(ctx), events.MessagesDelivered{
			ConversationID: conversationID,
			MessageIDs:     ids,
			DeliveredAt:    now,
		})
	})
	if err != nil {
		return nil, err
	}

	return deliveredIDs, nil
}

func MarkAllConversationsAsDelivered(ctx context.Context, userID int64) (int64, error) {
	var total int64

	err := db.Transaction(ctx, func(ctx context.Context) error {
		now := date.Now(ctx)

		userConversations := db.Table("conversations").
			Select("id").
			WhereGroup(func(q *db.Query) *db.Query {
				return q.WhereEq("participant_one_id", userID).OrWhereEq("participant_two_id", userID)
			})

		rows, err := db.Table("messages").
			Select("id", "conversation_id").
			WhereIn("conversation_id", userConversations).
			WhereNe("sender_id", userID).
			WhereNull("delivered_at").
			WhereNull("deleted_at").
			OrderBy("id").
			LockForUpdate().
			Get[undeliveredMessageRow](ctx)
		if err != nil {
			return err
		}
		if len(rows) == 0 {
			return nil
		}

		allIDs := make([]int64, len(rows))
		byConversation := make(map[int64][]int64)
		var conversationOrder []int64
		for i := range rows {
			allIDs[i] = rows[i].ID
			if _, seen := byConversation[rows[i].ConversationID]; !seen {
				conversationOrder = append(conversationOrder, rows[i].ConversationID)
			}
			byConversation[rows[i].ConversationID] = append(byConversation[rows[i].ConversationID], rows[i].ID)
		}

		_, err = db.Table("messages").
			WhereIn("id", allIDs).
			WhereNull("delivered_at").
			Update(ctx, db.Values{
				"delivered_at": now,
				"updated_at":   now,
			})
		if err != nil {
			return err
		}

		for _, conversationID := range conversationOrder {
			if err := event.Dispatch(broadcast.ToOthers(ctx), events.MessagesDelivered{
				ConversationID: conversationID,
				MessageIDs:     byConversation[conversationID],
				DeliveredAt:    now,
			}); err != nil {
				return err
			}
		}

		total = int64(len(rows))
		return nil
	})
	if err != nil {
		return 0, err
	}

	return total, nil
}
