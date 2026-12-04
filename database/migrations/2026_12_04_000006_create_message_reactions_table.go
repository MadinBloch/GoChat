package migrations

import (
	"context"

	"go.laravel.com/schema"
)

func createMessageReactionsTable(ctx context.Context) error {
	return schema.Create(ctx, "message_reactions", func(table *schema.Blueprint) {
		table.ID()
		table.ForeignID("message_id").References("messages").CascadeOnDelete()
		table.ForeignID("user_id").References("users").CascadeOnDelete()
		table.String("emoji").Length(32)
		table.Timestamps()

		table.Unique("message_id", "user_id")
		table.Index("message_id", "created_at")
	})
}
