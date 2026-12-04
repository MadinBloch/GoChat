package events

import (
	"fmt"
	"time"

	"go.laravel.com/broadcast"
)

type ReplyMessage struct {
	ID        int64      `json:"id"`
	Content   string     `json:"content"`
	Sender    Sender     `json:"sender"`
	DeletedAt *time.Time `json:"deleted_at"`
	CreatedAt time.Time  `json:"created_at"`
}

type ReactionSummary struct {
	Emoji   string  `json:"emoji"`
	Count   int     `json:"count"`
	UserIDs []int64 `json:"user_ids"`
}

type MessageCreated struct {
	ID               int64             `json:"id"`
	ConversationID   int64             `json:"conversation_id"`
	Content          string            `json:"content"`
	Sender           Sender            `json:"sender"`
	ReplyToMessageID *int64            `json:"reply_to_message_id"`
	ReplyTo          *ReplyMessage     `json:"reply_to"`
	Reactions        []ReactionSummary `json:"reactions"`
	DeliveredAt      *time.Time        `json:"delivered_at"`
	SeenAt           *time.Time        `json:"seen_at"`
	EditedAt         *time.Time        `json:"edited_at"`
	DeletedAt        *time.Time        `json:"deleted_at"`
	CreatedAt        time.Time         `json:"created_at"`
	UpdatedAt        time.Time         `json:"updated_at"`
}

type MessageUpdated struct {
	ID               int64             `json:"id"`
	ConversationID   int64             `json:"conversation_id"`
	Content          string            `json:"content"`
	Sender           Sender            `json:"sender"`
	ReplyToMessageID *int64            `json:"reply_to_message_id"`
	ReplyTo          *ReplyMessage     `json:"reply_to"`
	Reactions        []ReactionSummary `json:"reactions"`
	DeliveredAt      *time.Time        `json:"delivered_at"`
	SeenAt           *time.Time        `json:"seen_at"`
	EditedAt         *time.Time        `json:"edited_at"`
	DeletedAt        *time.Time        `json:"deleted_at"`
	CreatedAt        time.Time         `json:"created_at"`
	UpdatedAt        time.Time         `json:"updated_at"`
}

func (MessageUpdated) BroadcastAs() string {
	return "message.updated"
}

func (e MessageUpdated) BroadcastOn() []broadcast.Channel {
	return []broadcast.Channel{broadcast.Private(fmt.Sprintf("conversations.%d", e.ConversationID))}
}

func (MessageUpdated) BroadcastNow() bool {
	return true
}

type MessageDeleted struct {
	ID               int64         `json:"id"`
	ConversationID   int64         `json:"conversation_id"`
	Content          string        `json:"content"`
	Sender           Sender        `json:"sender"`
	ReplyToMessageID *int64        `json:"reply_to_message_id"`
	ReplyTo          *ReplyMessage `json:"reply_to"`
	DeliveredAt      *time.Time    `json:"delivered_at"`
	SeenAt           *time.Time    `json:"seen_at"`
	EditedAt         *time.Time    `json:"edited_at"`
	DeletedAt        *time.Time    `json:"deleted_at"`
	CreatedAt        time.Time     `json:"created_at"`
	UpdatedAt        time.Time     `json:"updated_at"`
}

func (MessageDeleted) BroadcastAs() string {
	return "message.deleted"
}

func (e MessageDeleted) BroadcastOn() []broadcast.Channel {
	return []broadcast.Channel{broadcast.Private(fmt.Sprintf("conversations.%d", e.ConversationID))}
}

func (MessageDeleted) BroadcastNow() bool {
	return true
}

type MessageReactionsUpdated struct {
	MessageID      int64             `json:"message_id"`
	ConversationID int64             `json:"conversation_id"`
	Reactions      []ReactionSummary `json:"reactions"`
}

func (MessageReactionsUpdated) BroadcastAs() string {
	return "message.reactions.updated"
}

func (e MessageReactionsUpdated) BroadcastOn() []broadcast.Channel {
	return []broadcast.Channel{broadcast.Private(fmt.Sprintf("conversations.%d", e.ConversationID))}
}

func (MessageReactionsUpdated) BroadcastNow() bool {
	return true
}

type Sender struct {
	ID    int64  `json:"id"`
	Name  string `json:"name"`
	Email string `json:"email"`
}

func (MessageCreated) BroadcastAs() string {
	return "message.created"
}

func (e MessageCreated) BroadcastOn() []broadcast.Channel {
	return []broadcast.Channel{broadcast.Private(fmt.Sprintf("conversations.%d", e.ConversationID))}
}

func (MessageCreated) BroadcastNow() bool {
	return true
}

type UnreadCountUpdated struct {
	UserID         int64 `json:"user_id"`
	ConversationID int64 `json:"conversation_id"`
	UnreadCount    int64 `json:"unread_count"`
}

func (UnreadCountUpdated) BroadcastAs() string {
	return "unread.updated"
}

func (e UnreadCountUpdated) BroadcastOn() []broadcast.Channel {
	return []broadcast.Channel{broadcast.Private(fmt.Sprintf("users.%d", e.UserID))}
}

func (UnreadCountUpdated) BroadcastNow() bool {
	return true
}

type MessagesDelivered struct {
	ConversationID int64     `json:"conversation_id"`
	MessageIDs     []int64   `json:"message_ids"`
	DeliveredAt    time.Time `json:"delivered_at"`
}

func (MessagesDelivered) BroadcastAs() string {
	return "messages.delivered"
}

func (e MessagesDelivered) BroadcastOn() []broadcast.Channel {
	return []broadcast.Channel{broadcast.Private(fmt.Sprintf("conversations.%d", e.ConversationID))}
}

func (MessagesDelivered) BroadcastNow() bool {
	return true
}

type MessagesSeen struct {
	ConversationID int64     `json:"conversation_id"`
	MessageIDs     []int64   `json:"message_ids"`
	SeenAt         time.Time `json:"seen_at"`
}

func (MessagesSeen) BroadcastAs() string {
	return "messages.seen"
}

func (e MessagesSeen) BroadcastOn() []broadcast.Channel {
	return []broadcast.Channel{broadcast.Private(fmt.Sprintf("conversations.%d", e.ConversationID))}
}

func (MessagesSeen) BroadcastNow() bool {
	return true
}
