package migrations

import (
	"context"

	"go.laravel.com/schema"
)

func addEditedAtToMessagesTable(ctx context.Context) error {
	return schema.Alter(ctx, "messages", func(table *schema.Blueprint) {
		table.Timestamp("edited_at").Nullable()
	})
}
