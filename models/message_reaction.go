package models

import "time"

type MessageReaction struct {
	ID        int64     `json:"id"`
	MessageID int64     `json:"message_id"`
	UserID    int64     `json:"user_id"`
	Emoji     string    `json:"emoji"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`

	Message *Message `json:"message,omitzero" model:"belongs_to"`
	User    *User    `json:"user,omitzero" model:"belongs_to"`
}
