package feature_test

import (
	"net/http"
	"testing"
	"time"

	"go.laravel.com/broadcast"
	"go.laravel.com/broadcasttest"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"

	"app/database/factories"
	"app/events"
	"app/models"
	"app/tests"
)

func TestParticipantCanSendMessage(t *testing.T) {
	client := tests.New(t)
	broadcasts := broadcasttest.New(client)
	first := client.Create(factories.User)
	second := client.Create(factories.User)
	conversation := createConversationForTest(t, client, first, second)

	client.ActingAs(&first).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages", map[string]any{"content": "Hello from the first user"}).
		AssertStatus(http.StatusCreated).
		AssertJSONPath("content", "Hello from the first user").
		AssertJSONPath("sender.id", first.ID)

	client.AssertDatabaseCount("messages", 1)
	broadcasts.AssertBroadcastedTimes[events.MessageCreated](1)
	broadcasts.AssertBroadcasted(func(event events.MessageCreated, b broadcasttest.Broadcast) bool {
		return event.ConversationID == conversation.ID &&
			event.Content == "Hello from the first user" &&
			event.Sender.ID == first.ID &&
			len(b.Channels) == 1 &&
			b.Channels[0] == broadcast.Private("conversations."+formatID(conversation.ID))
	})
}

func TestParticipantCanListMessagesChronologically(t *testing.T) {
	client := tests.New(t)
	first := client.Create(factories.User)
	second := client.Create(factories.User)
	conversation := createConversationForTest(t, client, first, second)

	firstMessage := createMessageForTest(t, client, conversation, first, "First")
	secondMessage := createMessageForTest(t, client, conversation, second, "Second")

	client.ActingAs(&second).
		GetJSON("/api/conversations/"+formatID(conversation.ID)+"/messages").
		AssertOK().
		AssertJSONPath("per_page", 20).
		AssertJSONPath("total", 2).
		AssertJSONPath("data.0.id", firstMessage.ID).
		AssertJSONPath("data.0.sender.id", first.ID).
		AssertJSONPath("data.1.id", secondMessage.ID).
		AssertJSONPath("data.1.sender.id", second.ID)
}

func TestMessageListSupportsTwentyMessagesPerPage(t *testing.T) {
	client := tests.New(t)
	first := client.Create(factories.User)
	second := client.Create(factories.User)
	conversation := createConversationForTest(t, client, first, second)

	for i := 0; i < 25; i++ {
		createMessageForTest(t, client, conversation, first, "Message "+formatID(int64(i)))
	}

	client.ActingAs(&first).
		GetJSON("/api/conversations/"+formatID(conversation.ID)+"/messages?page=1").
		AssertOK().
		AssertJSONCount("data", 20).
		AssertJSONPath("per_page", 20).
		AssertJSONPath("total", 25)

	client.ActingAs(&first).
		GetJSON("/api/conversations/"+formatID(conversation.ID)+"/messages?page=2").
		AssertOK().
		AssertJSONCount("data", 5)
}

func TestMessageRejectsEmptyContent(t *testing.T) {
	client := tests.New(t)
	first := client.Create(factories.User)
	second := client.Create(factories.User)
	conversation := createConversationForTest(t, client, first, second)

	client.ActingAs(&first).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages", map[string]any{"content": "   "}).
		AssertStatus(http.StatusUnprocessableEntity).
		AssertJSONPath("errors.content", []any{"The content field is required."})
}

func TestOnlyConversationParticipantsCanSendOrReadMessages(t *testing.T) {
	client := tests.New(t)
	first := client.Create(factories.User)
	second := client.Create(factories.User)
	outside := client.Create(factories.User)
	conversation := createConversationForTest(t, client, first, second)

	client.ActingAs(&outside).
		GetJSON("/api/conversations/" + formatID(conversation.ID) + "/messages").
		AssertStatus(http.StatusNotFound)

	client.ActingAs(&outside).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages", map[string]any{"content": "Forbidden"}).
		AssertStatus(http.StatusNotFound)
}

func TestMessageAPIsRejectUnauthenticatedRequests(t *testing.T) {
	client := tests.New(t)
	first := client.Create(factories.User)
	second := client.Create(factories.User)
	conversation := createConversationForTest(t, client, first, second)

	client.GetJSON("/api/conversations/" + formatID(conversation.ID) + "/messages").AssertUnauthorized()
	client.PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages", map[string]any{"content": "Hello"}).AssertUnauthorized()
}

func TestParticipantCanReplyToIncomingAndOutgoingMessages(t *testing.T) {
	client := tests.New(t)
	broadcasts := broadcasttest.New(client)
	first := client.Create(factories.User)
	second := client.Create(factories.User)
	conversation := createConversationForTest(t, client, first, second)
	original := createMessageForTest(t, client, conversation, first, "Original question")

	client.ActingAs(&second).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages", map[string]any{
			"content":             "Reply to incoming",
			"reply_to_message_id": original.ID,
		}).
		AssertStatus(http.StatusCreated).
		AssertJSONPath("content", "Reply to incoming").
		AssertJSONPath("sender.id", second.ID).
		AssertJSONPath("reply_to_message_id", original.ID).
		AssertJSONPath("reply_to.id", original.ID).
		AssertJSONPath("reply_to.content", "Original question").
		AssertJSONPath("reply_to.sender.id", first.ID).
		AssertJSONPath("reply_to.sender.name", first.Name)

	client.ActingAs(&first).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages", map[string]any{
			"content":             "Follow up to own message",
			"reply_to_message_id": original.ID,
		}).
		AssertStatus(http.StatusCreated).
		AssertJSONPath("sender.id", first.ID).
		AssertJSONPath("reply_to_message_id", original.ID).
		AssertJSONPath("reply_to.sender.id", first.ID)

	broadcasts.AssertBroadcastedTimes[events.MessageCreated](2)
	broadcasts.AssertBroadcasted(func(event events.MessageCreated, b broadcasttest.Broadcast) bool {
		return event.ConversationID == conversation.ID &&
			event.Content == "Reply to incoming" &&
			event.ReplyToMessageID != nil &&
			*event.ReplyToMessageID == original.ID &&
			event.ReplyTo != nil &&
			event.ReplyTo.ID == original.ID &&
			event.ReplyTo.Content == "Original question" &&
			event.ReplyTo.Sender.ID == first.ID
	})

	client.ActingAs(&first).
		GetJSON("/api/conversations/"+formatID(conversation.ID)+"/messages").
		AssertOK().
		AssertJSONPath("data.0.id", original.ID).
		AssertJSONPath("data.0.reply_to_message_id", nil).
		AssertJSONPath("data.0.reply_to", nil).
		AssertJSONPath("data.1.reply_to_message_id", original.ID).
		AssertJSONPath("data.1.reply_to.id", original.ID).
		AssertJSONPath("data.1.reply_to.content", "Original question").
		AssertJSONPath("data.1.reply_to.sender.id", first.ID).
		AssertJSONPath("data.2.reply_to_message_id", original.ID).
		AssertJSONPath("data.2.reply_to.id", original.ID)
}

func TestMessageAcceptsNullReplyToMessageID(t *testing.T) {
	client := tests.New(t)
	first := client.Create(factories.User)
	second := client.Create(factories.User)
	conversation := createConversationForTest(t, client, first, second)

	client.ActingAs(&first).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages", map[string]any{
			"content":             "Standalone message",
			"reply_to_message_id": nil,
		}).
		AssertStatus(http.StatusCreated).
		AssertJSONPath("content", "Standalone message").
		AssertJSONPath("reply_to_message_id", nil).
		AssertJSONPath("reply_to", nil)
}

func TestReplyToMessageRejectsMissingAndCrossConversationTargets(t *testing.T) {
	client := tests.New(t)
	first := client.Create(factories.User)
	second := client.Create(factories.User)
	third := client.Create(factories.User)
	outside := client.Create(factories.User)
	conversation := createConversationForTest(t, client, first, second)
	otherConversation := createConversationForTest(t, client, first, third)
	conversationMessage := createMessageForTest(t, client, conversation, first, "In this chat")
	otherMessage := createMessageForTest(t, client, otherConversation, third, "Secret in other chat")

	client.ActingAs(&first).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages", map[string]any{
			"content":             "Missing target",
			"reply_to_message_id": 999999,
		}).
		AssertStatus(http.StatusUnprocessableEntity).
		AssertJSONPath("errors.reply_to_message_id", []any{"The selected reply to message id is invalid."})

	client.ActingAs(&first).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages", map[string]any{
			"content":             "Zero target",
			"reply_to_message_id": 0,
		}).
		AssertStatus(http.StatusUnprocessableEntity).
		AssertJSONPath("errors.reply_to_message_id", []any{"The selected reply to message id is invalid."})

	client.ActingAs(&first).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages", map[string]any{
			"content":             "Cross conversation reply",
			"reply_to_message_id": otherMessage.ID,
		}).
		AssertStatus(http.StatusUnprocessableEntity).
		AssertJSONPath("errors.reply_to_message_id", []any{"The selected reply to message id is invalid."})

	client.ActingAs(&outside).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages", map[string]any{
			"content":             "Unauthorized reply",
			"reply_to_message_id": conversationMessage.ID,
		}).
		AssertStatus(http.StatusNotFound)
}

func TestReplyRemainsReadableWhenOriginalMessageIsDeleted(t *testing.T) {
	client := tests.New(t)
	first := client.Create(factories.User)
	second := client.Create(factories.User)
	conversation := createConversationForTest(t, client, first, second)
	original := createMessageForTest(t, client, conversation, first, "Temporary original")

	reply := models.Message{
		ConversationID:   conversation.ID,
		SenderID:         second.ID,
		ReplyToMessageID: &original.ID,
		Content:          "Reply survives deletion",
	}
	if err := model.Create(client.Context(), &reply); err != nil {
		t.Fatal(err)
	}

	if err := model.Delete(client.Context(), &original); err != nil {
		t.Fatal(err)
	}

	client.ActingAs(&second).
		GetJSON("/api/conversations/"+formatID(conversation.ID)+"/messages").
		AssertOK().
		AssertJSONPath("total", 1).
		AssertJSONPath("data.0.id", reply.ID).
		AssertJSONPath("data.0.content", "Reply survives deletion").
		AssertJSONPath("data.0.reply_to_message_id", nil).
		AssertJSONPath("data.0.reply_to", nil)
}

func TestSenderCanEditOwnMessagePreservingReplyAndTimestamps(t *testing.T) {
	client := tests.New(t)
	broadcasts := broadcasttest.New(client)
	first := client.Create(factories.User)
	second := client.Create(factories.User)
	conversation := createConversationForTest(t, client, first, second)

	original := createMessageForTest(t, client, conversation, first, "Original prompt")
	reply := models.Message{
		ConversationID:   conversation.ID,
		SenderID:         second.ID,
		ReplyToMessageID: &original.ID,
		Content:          "Initial reply",
	}
	if err := model.Create(client.Context(), &reply); err != nil {
		t.Fatal(err)
	}

	client.Travel(5 * time.Minute)

	client.ActingAs(&second).
		PatchJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(reply.ID), map[string]any{
			"content": "  Edited reply  ",
		}).
		AssertOK().
		AssertJSONPath("id", reply.ID).
		AssertJSONPath("content", "Edited reply").
		AssertJSONPath("reply_to_message_id", original.ID).
		AssertJSONPath("reply_to.id", original.ID).
		AssertJSONPath("reply_to.content", "Original prompt")

	updated, err := model.Find[models.Message](client.Context(), reply.ID)
	if err != nil {
		t.Fatal(err)
	}
	if updated.Content != "Edited reply" {
		t.Fatalf("expected updated content %q, got %q", "Edited reply", updated.Content)
	}
	if updated.EditedAt == nil {
		t.Fatal("expected edited_at to be populated")
	}
	if !updated.CreatedAt.Equal(reply.CreatedAt) {
		t.Fatalf("expected created_at to be preserved (%v vs %v)", reply.CreatedAt, updated.CreatedAt)
	}
	if updated.ReplyToMessageID == nil || *updated.ReplyToMessageID != original.ID {
		t.Fatalf("expected reply_to_message_id to remain %d", original.ID)
	}

	broadcasts.AssertBroadcastedTimes[events.MessageUpdated](1)
	broadcasts.AssertBroadcasted(func(event events.MessageUpdated, b broadcasttest.Broadcast) bool {
		return event.ID == reply.ID &&
			event.ConversationID == conversation.ID &&
			event.Content == "Edited reply" &&
			event.EditedAt != nil &&
			event.ReplyToMessageID != nil &&
			*event.ReplyToMessageID == original.ID &&
			event.ReplyTo != nil &&
			event.ReplyTo.ID == original.ID &&
			len(b.Channels) == 1 &&
			b.Channels[0] == broadcast.Private("conversations."+formatID(conversation.ID))
	})

	client.ActingAs(&first).
		GetJSON("/api/conversations/"+formatID(conversation.ID)+"/messages").
		AssertOK().
		AssertJSONPath("data.0.edited_at", nil).
		AssertJSONPath("data.1.content", "Edited reply").
		AssertJSONPath("data.1.reply_to_message_id", original.ID)
}

func TestOtherParticipantCannotEditAnotherUsersMessage(t *testing.T) {
	client := tests.New(t)
	broadcasts := broadcasttest.New(client)
	first := client.Create(factories.User)
	second := client.Create(factories.User)
	conversation := createConversationForTest(t, client, first, second)
	message := createMessageForTest(t, client, conversation, first, "Only mine")

	client.ActingAs(&second).
		PatchJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(message.ID), map[string]any{
			"content": "Tampered",
		}).
		AssertForbidden()

	reloaded, err := model.Find[models.Message](client.Context(), message.ID)
	if err != nil {
		t.Fatal(err)
	}
	if reloaded.Content != "Only mine" || reloaded.EditedAt != nil {
		t.Fatalf("expected message to remain unchanged, got %q (edited_at=%v)", reloaded.Content, reloaded.EditedAt)
	}
	broadcasts.AssertNotBroadcasted[events.MessageUpdated]()
}

func TestMessageEditRejectsNonParticipantsCrossConversationAndInvalidInput(t *testing.T) {
	client := tests.New(t)
	first := client.Create(factories.User)
	second := client.Create(factories.User)
	outside := client.Create(factories.User)
	conversation := createConversationForTest(t, client, first, second)
	otherConversation := createConversationForTest(t, client, first, outside)
	message := createMessageForTest(t, client, conversation, first, "Initial")
	otherMessage := createMessageForTest(t, client, otherConversation, first, "Other chat")

	client.PatchJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(message.ID), map[string]any{
		"content": "No auth",
	}).AssertUnauthorized()

	client.ActingAs(&outside).
		PatchJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(message.ID), map[string]any{
			"content": "Not a member",
		}).
		AssertStatus(http.StatusNotFound)

	client.ActingAs(&first).
		PatchJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(otherMessage.ID), map[string]any{
			"content": "Wrong conversation",
		}).
		AssertStatus(http.StatusNotFound)

	client.ActingAs(&first).
		PatchJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(message.ID), map[string]any{
			"content": "   ",
		}).
		AssertStatus(http.StatusUnprocessableEntity).
		AssertJSONPath("errors.content", []any{"The content field is required."})
}

func TestSenderCanDeleteOwnMessageForEveryone(t *testing.T) {
	client := tests.New(t)
	broadcasts := broadcasttest.New(client)
	first := client.Create(factories.User)
	second := client.Create(factories.User)
	conversation := createConversationForTest(t, client, first, second)

	original := createMessageForTest(t, client, conversation, first, "Delete me")
	reply := models.Message{
		ConversationID:   conversation.ID,
		SenderID:         second.ID,
		ReplyToMessageID: &original.ID,
		Content:          "Reply to deleted message",
	}
	if err := model.Create(client.Context(), &reply); err != nil {
		t.Fatal(err)
	}

	client.ActingAs(&first).
		DeleteJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(original.ID)).
		AssertOK().
		AssertJSONPath("id", original.ID).
		AssertJSONPath("content", "")

	// Duplicate delete-for-everyone request is safe and idempotent.
	client.ActingAs(&first).
		DeleteJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(original.ID)).
		AssertOK().
		AssertJSONPath("id", original.ID).
		AssertJSONPath("content", "")

	reloaded, err := model.Find[models.Message](client.Context(), original.ID)
	if err != nil {
		t.Fatal(err)
	}
	if reloaded.DeletedAt == nil || reloaded.Content != "" {
		t.Fatalf("expected original message to be marked deleted with scrubbed content, got %+v", reloaded)
	}

	broadcasts.AssertBroadcastedTimes[events.MessageDeleted](1)
	broadcasts.AssertBroadcasted(func(event events.MessageDeleted, b broadcasttest.Broadcast) bool {
		return event.ID == original.ID &&
			event.ConversationID == conversation.ID &&
			event.Content == "" &&
			event.DeletedAt != nil &&
			len(b.Channels) == 1 &&
			b.Channels[0] == broadcast.Private("conversations."+formatID(conversation.ID))
	})

	client.ActingAs(&second).
		GetJSON("/api/conversations/"+formatID(conversation.ID)+"/messages").
		AssertOK().
		AssertJSONPath("total", 2).
		AssertJSONPath("data.0.id", original.ID).
		AssertJSONPath("data.0.content", "").
		AssertJSONPath("data.1.id", reply.ID).
		AssertJSONPath("data.1.reply_to_message_id", original.ID).
		AssertJSONPath("data.1.reply_to.id", original.ID).
		AssertJSONPath("data.1.reply_to.content", "")

	// Deleted messages cannot be edited or newly replied to.
	client.ActingAs(&first).
		PatchJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(original.ID), map[string]any{
			"content": "Cannot edit deleted",
		}).
		AssertStatus(http.StatusUnprocessableEntity)

	client.ActingAs(&second).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages", map[string]any{
			"content":             "Cannot reply to deleted",
			"reply_to_message_id": original.ID,
		}).
		AssertStatus(http.StatusUnprocessableEntity).
		AssertJSONPath("errors.reply_to_message_id", []any{"The selected reply to message id is invalid."})
}

func TestParticipantCanDeleteMessageForMeOnly(t *testing.T) {
	client := tests.New(t)
	broadcasts := broadcasttest.New(client)
	first := client.Create(factories.User)
	second := client.Create(factories.User)
	conversation := createConversationForTest(t, client, first, second)

	original := createMessageForTest(t, client, conversation, first, "Visible to sender only")
	reply := models.Message{
		ConversationID:   conversation.ID,
		SenderID:         second.ID,
		ReplyToMessageID: &original.ID,
		Content:          "Reply stays visible",
	}
	if err := model.Create(client.Context(), &reply); err != nil {
		t.Fatal(err)
	}

	// Recipient can delete incoming message for themselves.
	client.ActingAs(&second).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(original.ID)+"/deletions", nil).
		AssertStatus(http.StatusNoContent)

	// Duplicate delete-for-me request succeeds idempotently.
	client.ActingAs(&second).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(original.ID)+"/deletions", nil).
		AssertStatus(http.StatusNoContent)

	broadcasts.AssertNotBroadcasted[events.MessageDeleted]()

	// Current user no longer sees the deleted message or its content in reply previews.
	client.ActingAs(&second).
		GetJSON("/api/conversations/"+formatID(conversation.ID)+"/messages").
		AssertOK().
		AssertJSONPath("total", 1).
		AssertJSONPath("data.0.id", reply.ID).
		AssertJSONPath("data.0.reply_to_message_id", original.ID).
		AssertJSONPath("data.0.reply_to", nil)

	// Other participant still sees the original message and reply preview.
	client.ActingAs(&first).
		GetJSON("/api/conversations/"+formatID(conversation.ID)+"/messages").
		AssertOK().
		AssertJSONPath("total", 2).
		AssertJSONPath("data.0.id", original.ID).
		AssertJSONPath("data.0.content", "Visible to sender only").
		AssertJSONPath("data.1.id", reply.ID).
		AssertJSONPath("data.1.reply_to.id", original.ID).
		AssertJSONPath("data.1.reply_to.content", "Visible to sender only")
}

func TestDeletingUnreadMessageUpdatesRecipientUnreadCount(t *testing.T) {
	client := tests.New(t)
	broadcasts := broadcasttest.New(client)
	first := client.Create(factories.User)
	second := client.Create(factories.User)
	conversation := createConversationForTest(t, client, first, second)

	firstMsg := createMessageForTest(t, client, conversation, first, "First unread")
	secondMsg := createMessageForTest(t, client, conversation, first, "Second unread")
	thirdMsg := createMessageForTest(t, client, conversation, first, "Third unread")

	// Delete for everyone decrements recipient unread count once.
	client.ActingAs(&first).
		DeleteJSON("/api/conversations/" + formatID(conversation.ID) + "/messages/" + formatID(firstMsg.ID)).
		AssertOK()

	// Duplicate delete for everyone must not double-decrement.
	client.ActingAs(&first).
		DeleteJSON("/api/conversations/" + formatID(conversation.ID) + "/messages/" + formatID(firstMsg.ID)).
		AssertOK()

	client.AssertDatabaseHas("conversation_unread_counts", map[string]any{
		"conversation_id": conversation.ID,
		"user_id":         second.ID,
		"unread_count":    2,
	})
	broadcasts.AssertBroadcasted(func(event events.UnreadCountUpdated, b broadcasttest.Broadcast) bool {
		return event.UserID == second.ID &&
			event.ConversationID == conversation.ID &&
			event.UnreadCount == 2 &&
			len(b.Channels) == 1 &&
			b.Channels[0] == broadcast.Private("users."+formatID(second.ID))
	})

	// Delete for me on an unread incoming message decrements current user's unread count once.
	client.ActingAs(&second).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(secondMsg.ID)+"/deletions", nil).
		AssertStatus(http.StatusNoContent)

	client.ActingAs(&second).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(secondMsg.ID)+"/deletions", nil).
		AssertStatus(http.StatusNoContent)

	client.AssertDatabaseHas("conversation_unread_counts", map[string]any{
		"conversation_id": conversation.ID,
		"user_id":         second.ID,
		"unread_count":    1,
	})

	// Reading conversation marks thirdMsg seen; deleting thirdMsg afterwards keeps unread_count at 0.
	client.ActingAs(&second).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/read", nil).
		AssertOK()

	client.ActingAs(&first).
		DeleteJSON("/api/conversations/" + formatID(conversation.ID) + "/messages/" + formatID(thirdMsg.ID)).
		AssertOK()

	client.AssertDatabaseHas("conversation_unread_counts", map[string]any{
		"conversation_id": conversation.ID,
		"user_id":         second.ID,
		"unread_count":    0,
	})
}

func TestOtherParticipantCannotDeleteAnotherUsersMessageForEveryone(t *testing.T) {
	client := tests.New(t)
	broadcasts := broadcasttest.New(client)
	first := client.Create(factories.User)
	second := client.Create(factories.User)
	conversation := createConversationForTest(t, client, first, second)
	message := createMessageForTest(t, client, conversation, first, "Keep this")

	client.ActingAs(&second).
		DeleteJSON("/api/conversations/" + formatID(conversation.ID) + "/messages/" + formatID(message.ID)).
		AssertForbidden()

	reloaded, err := model.Find[models.Message](client.Context(), message.ID)
	if err != nil {
		t.Fatal(err)
	}
	if reloaded.DeletedAt != nil || reloaded.Content != "Keep this" {
		t.Fatalf("expected message to remain intact, got %+v", reloaded)
	}
	broadcasts.AssertNotBroadcasted[events.MessageDeleted]()
}

func TestMessageDeleteRejectsUnauthenticatedNonParticipantAndCrossConversation(t *testing.T) {
	client := tests.New(t)
	first := client.Create(factories.User)
	second := client.Create(factories.User)
	outside := client.Create(factories.User)
	conversation := createConversationForTest(t, client, first, second)
	otherConversation := createConversationForTest(t, client, first, outside)
	message := createMessageForTest(t, client, conversation, first, "In chat")
	otherMessage := createMessageForTest(t, client, otherConversation, first, "Other chat")

	client.DeleteJSON("/api/conversations/" + formatID(conversation.ID) + "/messages/" + formatID(message.ID)).
		AssertUnauthorized()
	client.PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(message.ID)+"/deletions", nil).
		AssertUnauthorized()

	client.ActingAs(&outside).
		DeleteJSON("/api/conversations/" + formatID(conversation.ID) + "/messages/" + formatID(message.ID)).
		AssertStatus(http.StatusNotFound)
	client.ActingAs(&outside).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(message.ID)+"/deletions", nil).
		AssertStatus(http.StatusNotFound)

	client.ActingAs(&first).
		DeleteJSON("/api/conversations/" + formatID(conversation.ID) + "/messages/" + formatID(otherMessage.ID)).
		AssertStatus(http.StatusNotFound)
	client.ActingAs(&first).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(otherMessage.ID)+"/deletions", nil).
		AssertStatus(http.StatusNotFound)
}

func TestParticipantsCanReactToggleReplaceAndRemoveReactions(t *testing.T) {
	client := tests.New(t)
	broadcasts := broadcasttest.New(client)
	first := client.Create(factories.User)
	second := client.Create(factories.User)
	conversation := createConversationForTest(t, client, first, second)
	message := createMessageForTest(t, client, conversation, first, "Great news!")

	// First user adds 👍.
	client.ActingAs(&first).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(message.ID)+"/reactions", map[string]any{
			"emoji": "👍",
		}).
		AssertOK().
		AssertJSONPath("message_id", message.ID).
		AssertJSONCount("reactions", 1).
		AssertJSONPath("reactions.0.emoji", "👍").
		AssertJSONPath("reactions.0.count", 1).
		AssertJSONPath("reactions.0.user_ids.0", first.ID)

	// Second user also reacts with 👍 -> count becomes 2.
	client.ActingAs(&second).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(message.ID)+"/reactions", map[string]any{
			"emoji": "👍",
		}).
		AssertOK().
		AssertJSONCount("reactions", 1).
		AssertJSONPath("reactions.0.emoji", "👍").
		AssertJSONPath("reactions.0.count", 2)

	// Second user switches reaction to 😂 -> replaces their 👍.
	client.ActingAs(&second).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(message.ID)+"/reactions", map[string]any{
			"emoji": "😂",
		}).
		AssertOK().
		AssertJSONCount("reactions", 2).
		AssertJSONPath("reactions.0.emoji", "👍").
		AssertJSONPath("reactions.0.count", 1).
		AssertJSONPath("reactions.1.emoji", "😂").
		AssertJSONPath("reactions.1.count", 1)

	// MessageIndex returns aggregated reactions.
	client.ActingAs(&first).
		GetJSON("/api/conversations/"+formatID(conversation.ID)+"/messages").
		AssertOK().
		AssertJSONCount("data.0.reactions", 2).
		AssertJSONPath("data.0.reactions.0.emoji", "👍").
		AssertJSONPath("data.0.reactions.1.emoji", "😂")

	// Second user clicking 😂 again toggles it off.
	client.ActingAs(&second).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(message.ID)+"/reactions", map[string]any{
			"emoji": "😂",
		}).
		AssertOK().
		AssertJSONCount("reactions", 1).
		AssertJSONPath("reactions.0.emoji", "👍")

	// First user deletes reaction explicitly.
	client.ActingAs(&first).
		DeleteJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(message.ID)+"/reactions").
		AssertOK().
		AssertJSONCount("reactions", 0)

	// Duplicate DELETE is safe and does not broadcast again.
	client.ActingAs(&first).
		DeleteJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(message.ID)+"/reactions").
		AssertOK().
		AssertJSONCount("reactions", 0)

	broadcasts.AssertBroadcastedTimes[events.MessageReactionsUpdated](5)
	broadcasts.AssertBroadcasted(func(event events.MessageReactionsUpdated, b broadcasttest.Broadcast) bool {
		return event.MessageID == message.ID &&
			event.ConversationID == conversation.ID &&
			len(b.Channels) == 1 &&
			b.Channels[0] == broadcast.Private("conversations."+formatID(conversation.ID))
	})
}

func TestMessageReactionsValidationAndAuthorization(t *testing.T) {
	client := tests.New(t)
	first := client.Create(factories.User)
	second := client.Create(factories.User)
	outside := client.Create(factories.User)
	conversation := createConversationForTest(t, client, first, second)
	otherConversation := createConversationForTest(t, client, first, outside)
	message := createMessageForTest(t, client, conversation, first, "React target")
	otherMessage := createMessageForTest(t, client, otherConversation, first, "Other chat")

	// Unauthenticated requests are rejected.
	client.PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(message.ID)+"/reactions", map[string]any{
		"emoji": "👍",
	}).AssertUnauthorized()
	client.DeleteJSON("/api/conversations/" + formatID(conversation.ID) + "/messages/" + formatID(message.ID) + "/reactions").
		AssertUnauthorized()

	// Non-participant and cross-conversation targets return 404.
	client.ActingAs(&outside).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(message.ID)+"/reactions", map[string]any{
			"emoji": "👍",
		}).
		AssertStatus(http.StatusNotFound)
	client.ActingAs(&first).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(otherMessage.ID)+"/reactions", map[string]any{
			"emoji": "👍",
		}).
		AssertStatus(http.StatusNotFound)

	// Empty or unsupported emoji fails validation.
	client.ActingAs(&first).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(message.ID)+"/reactions", map[string]any{
			"emoji": "   ",
		}).
		AssertStatus(http.StatusUnprocessableEntity).
		AssertJSONPath("errors.emoji", []any{"The emoji field is required."})

	client.ActingAs(&first).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(message.ID)+"/reactions", map[string]any{
			"emoji": "invalid",
		}).
		AssertStatus(http.StatusUnprocessableEntity)

	// Hidden (deleted-for-me) message cannot be reacted to by that user.
	client.ActingAs(&second).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(message.ID)+"/deletions", nil).
		AssertStatus(http.StatusNoContent)

	client.ActingAs(&second).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(message.ID)+"/reactions", map[string]any{
			"emoji": "👍",
		}).
		AssertStatus(http.StatusNotFound)

	// Deleted-for-everyone message cannot be reacted to and clears existing reactions.
	client.ActingAs(&first).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(message.ID)+"/reactions", map[string]any{
			"emoji": "👍",
		}).
		AssertOK()

	client.ActingAs(&first).
		DeleteJSON("/api/conversations/" + formatID(conversation.ID) + "/messages/" + formatID(message.ID)).
		AssertOK()

	client.ActingAs(&first).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(message.ID)+"/reactions", map[string]any{
			"emoji": "👍",
		}).
		AssertStatus(http.StatusUnprocessableEntity)

	client.AssertDatabaseCount("message_reactions", 0)
}

func createConversationForTest(t *testing.T, client *laraveltest.Client, first, second models.User) models.Conversation {
	conversation := models.Conversation{
		ParticipantOneID: first.ID,
		ParticipantTwoID: second.ID,
	}
	if err := model.Create(client.Context(), &conversation); err != nil {
		t.Fatal(err)
	}
	return conversation
}

func createMessageForTest(t *testing.T, client *laraveltest.Client, conversation models.Conversation, sender models.User, content string) models.Message {
	message := models.Message{
		ConversationID: conversation.ID,
		SenderID:       sender.ID,
		Content:        content,
	}
	if err := model.Create(client.Context(), &message); err != nil {
		t.Fatal(err)
	}
	return message
}
