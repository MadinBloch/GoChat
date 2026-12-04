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
