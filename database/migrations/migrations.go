package migrations

import "go.laravel.com/db"

var All = []db.Migration{
	{Name: "0001_01_01_000000_create_users_table", Run: createUsersTable},
	{Name: "0001_01_01_000001_create_cache_table", Run: createCacheTable},
	{Name: "0001_01_01_000002_create_jobs_table", Run: createJobsTable},
	{Name: "2026_12_03_000000_create_conversations_table", Run: createConversationsTable},
	{Name: "2026_12_03_000001_create_messages_table", Run: createMessagesTable},
	{Name: "2026_12_04_000000_create_conversation_unread_counts_table", Run: createConversationUnreadCountsTable},
	{Name: "2026_12_04_000001_add_receipts_to_messages_table", Run: addReceiptsToMessagesTable},
	{Name: "2026_12_04_000002_add_presence_to_users_and_user_presences_table", Run: addPresenceToUsersAndUserPresencesTable},
	{Name: "2026_12_04_000003_add_reply_to_message_id_to_messages_table", Run: addReplyToMessageIDToMessagesTable},
	{Name: "2026_12_04_000004_add_edited_at_to_messages_table", Run: addEditedAtToMessagesTable},
	{Name: "2026_12_04_000005_add_message_deletions", Run: addMessageDeletions},
	{Name: "2026_12_04_000006_create_message_reactions_table", Run: createMessageReactionsTable},
}
