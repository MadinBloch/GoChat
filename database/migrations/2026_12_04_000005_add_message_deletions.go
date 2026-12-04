package migrations

import (
	"context"

	"go.laravel.com/schema"
)

func addMessageDeletions(ctx context.Context) error {
	if err := schema.Alter(ctx, "messages", func(table *schema.Blueprint) {
		table.Timestamp("deleted_at").Nullable()
		table.Index("conversation_id", "deleted_at")
	}); err != nil {
		return err
	}

	return schema.Create(ctx, "message_deletions", func(table *schema.Blueprint) {
		table.ID()
		table.ForeignID("message_id").References("messages").CascadeOnDelete()
		table.ForeignID("user_id").References("users").CascadeOnDelete()
		table.Timestamp("created_at").UseCurrent()

		table.Unique("message_id", "user_id")
		table.Index("user_id", "message_id")
	})
}
