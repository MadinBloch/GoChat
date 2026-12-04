package models

import (
	"context"
	"fmt"
	"strings"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/date"
	"go.laravel.com/db"
	"go.laravel.com/model"
)

type Message struct {
	ID               int64      `json:"id"`
	ConversationID   int64      `json:"conversation_id"`
	SenderID         int64      `json:"sender_id"`
	ReplyToMessageID *int64     `json:"reply_to_message_id"`
	Content          string     `json:"content"`
	DeliveredAt      *time.Time `json:"delivered_at"`
	SeenAt           *time.Time `json:"seen_at"`
	EditedAt         *time.Time `json:"edited_at"`
	DeletedAt        *time.Time `json:"deleted_at"`
	CreatedAt        time.Time  `json:"created_at"`
	UpdatedAt        time.Time  `json:"updated_at"`

	Conversation *Conversation     `json:"conversation,omitzero" model:"belongs_to"`
	Sender       *User             `json:"sender,omitzero" model:"belongs_to,foreign_key=sender_id"`
	ReplyTo      *Message          `json:"reply_to,omitzero" model:"belongs_to,foreign_key=reply_to_message_id"`
	Reactions    []MessageReaction `json:"reactions,omitzero" model:"has_many"`
}

func UpdateMessage(message *Message) auth.Ability[User] {
	return func(user *User) error {
		if !ownsMessage(user, message) {
			return auth.Deny("You can only edit your own messages.")
		}
		return nil
	}
}

func DeleteMessageForEveryone(message *Message) auth.Ability[User] {
	return func(user *User) error {
		if !ownsMessage(user, message) {
			return auth.Deny("You can only delete your own messages for everyone.")
		}
		return nil
	}
}

func ownsMessage(user *User, message *Message) bool {
	return user != nil && message != nil && message.SenderID == user.ID
}

func (m *Message) Creating(ctx context.Context) error {
	conversation, err := m.validate(ctx)
	if err != nil {
		return err
	}

	recipientID := conversation.OtherParticipantID(m.SenderID)
	now := date.Now(ctx)

	_, err = db.Table("conversation_unread_counts").UpsertSet(ctx,
		[]db.Values{{
			"conversation_id": m.ConversationID,
			"user_id":         recipientID,
			"unread_count":    1,
			"created_at":      now,
			"updated_at":      now,
		}},
		[]string{"conversation_id", "user_id"},
		db.Values{
			"unread_count": db.Raw("conversation_unread_counts.unread_count + ?", db.Excluded("unread_count")),
			"updated_at":   now,
		},
	)
	return err
}

func (m *Message) Updating(ctx context.Context, values db.Values) error {
	if content, ok := values["content"].(string); ok {
		m.Content = content
	}
	if conversationID, ok := values["conversation_id"].(int64); ok {
		m.ConversationID = conversationID
	}
	if senderID, ok := values["sender_id"].(int64); ok {
		m.SenderID = senderID
	}
	if rawReplyToID, exists := values["reply_to_message_id"]; exists {
		switch v := rawReplyToID.(type) {
		case nil:
			m.ReplyToMessageID = nil
		case *int64:
			m.ReplyToMessageID = v
		case int64:
			m.ReplyToMessageID = &v
		}
	}
	if rawDeletedAt, exists := values["deleted_at"]; exists {
		switch v := rawDeletedAt.(type) {
		case nil:
			m.DeletedAt = nil
		case *time.Time:
			m.DeletedAt = v
		case time.Time:
			m.DeletedAt = &v
		}
	}

	_, err := m.validate(ctx)
	if err != nil {
		return err
	}

	if _, hasContent := values["content"]; hasContent {
		values["content"] = m.Content
	}

	return nil
}

func (m *Message) validate(ctx context.Context) (Conversation, error) {
	m.Content = strings.TrimSpace(m.Content)
	if m.DeletedAt == nil && m.Content == "" {
		return Conversation{}, fmt.Errorf("message content is required")
	}
	if m.ConversationID == 0 {
		return Conversation{}, fmt.Errorf("conversation is required")
	}
	if m.SenderID == 0 {
		return Conversation{}, fmt.Errorf("message sender is required")
	}

	conversation, err := model.Find[Conversation](ctx, m.ConversationID)
	if err != nil {
		return Conversation{}, fmt.Errorf("conversation is invalid: %w", err)
	}
	if m.SenderID != conversation.ParticipantOneID && m.SenderID != conversation.ParticipantTwoID {
		return Conversation{}, fmt.Errorf("message sender must belong to the conversation")
	}

	if m.ReplyToMessageID != nil {
		if *m.ReplyToMessageID <= 0 {
			return Conversation{}, fmt.Errorf("reply target message is invalid")
		}
		if m.ID != 0 && *m.ReplyToMessageID == m.ID {
			return Conversation{}, fmt.Errorf("a message cannot reply to itself")
		}

		parent, err := model.Find[Message](ctx, *m.ReplyToMessageID)
		if err != nil {
			return Conversation{}, fmt.Errorf("reply target message is invalid: %w", err)
		}
		if parent.ConversationID != m.ConversationID {
			return Conversation{}, fmt.Errorf("reply target message must belong to the same conversation")
		}
		if m.ID == 0 && parent.DeletedAt != nil {
			return Conversation{}, fmt.Errorf("reply target message has been deleted")
		}
	}

	return conversation, nil
}
