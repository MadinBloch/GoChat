package feature_test

import (
	"testing"

	"go.laravel.com/db"
	"go.laravel.com/model"

	"app/database/factories"
	"app/models"
	"app/tests"
)

func TestConversationAndMessageModels(t *testing.T) {
	client := tests.New(t)
	first := client.Create(factories.User)
	second := client.Create(factories.User)

	conversation := models.Conversation{
		ParticipantOneID: second.ID,
		ParticipantTwoID: first.ID,
	}
	if err := model.Create(client.Context(), &conversation); err != nil {
		t.Fatal(err)
	}
	if conversation.ParticipantOneID != first.ID || conversation.ParticipantTwoID != second.ID {
		t.Errorf("participants were not normalized: got (%d, %d)", conversation.ParticipantOneID, conversation.ParticipantTwoID)
	}

	message := models.Message{
		ConversationID: conversation.ID,
		SenderID:       second.ID,
		Content:        "Hello",
	}
	if err := model.Create(client.Context(), &message); err != nil {
		t.Fatal(err)
	}

	loaded, err := model.Query[models.Conversation]().
		With("participant_one", "participant_two", "messages", "messages.sender").
		Find(client.Context(), conversation.ID)
	if err != nil {
		t.Fatal(err)
	}
	if loaded.ParticipantOne == nil || loaded.ParticipantTwo == nil {
		t.Fatal("expected both conversation participants to load")
	}
	if len(loaded.Messages) != 1 || loaded.Messages[0].Sender == nil {
		t.Fatal("expected the message and its sender to load")
	}
}

func TestMessageRejectsSenderOutsideConversation(t *testing.T) {
	client := tests.New(t)
	first := client.Create(factories.User)
	second := client.Create(factories.User)
	outside := client.Create(factories.User)

	conversation := models.Conversation{
		ParticipantOneID: first.ID,
		ParticipantTwoID: second.ID,
	}
	if err := model.Create(client.Context(), &conversation); err != nil {
		t.Fatal(err)
	}

	message := models.Message{
		ConversationID: conversation.ID,
		SenderID:       outside.ID,
		Content:        "Not allowed",
	}
	if err := model.Create(client.Context(), &message); err == nil {
		t.Fatal("expected an outside sender to be rejected")
	}
}

func TestMessageModelValidatesReplyTarget(t *testing.T) {
	client := tests.New(t)
	first := client.Create(factories.User)
	second := client.Create(factories.User)
	third := client.Create(factories.User)

	conversation := createConversationForTest(t, client, first, second)
	otherConversation := createConversationForTest(t, client, first, third)

	original := createMessageForTest(t, client, conversation, first, "Original")
	otherMessage := createMessageForTest(t, client, otherConversation, third, "Other")

	reply := models.Message{
		ConversationID:   conversation.ID,
		SenderID:         second.ID,
		ReplyToMessageID: &original.ID,
		Content:          "Valid reply",
	}
	if err := model.Create(client.Context(), &reply); err != nil {
		t.Fatal(err)
	}

	loaded, err := model.Query[models.Message]().
		With("sender", "reply_to", "reply_to.sender").
		Find(client.Context(), reply.ID)
	if err != nil {
		t.Fatal(err)
	}
	if loaded.ReplyTo == nil || loaded.ReplyTo.ID != original.ID || loaded.ReplyTo.Sender == nil || loaded.ReplyTo.Sender.ID != first.ID {
		t.Fatal("expected reply_to and reply_to.sender to load")
	}

	crossReply := models.Message{
		ConversationID:   conversation.ID,
		SenderID:         second.ID,
		ReplyToMessageID: &otherMessage.ID,
		Content:          "Cross-chat reply",
	}
	if err := model.Create(client.Context(), &crossReply); err == nil {
		t.Fatal("expected cross-conversation reply_to_message_id to be rejected")
	}

	if err := model.Update(client.Context(), &reply, db.Values{"reply_to_message_id": reply.ID}); err == nil {
		t.Fatal("expected self-reply on update to be rejected")
	}
}
