package feature_test

import (
	"fmt"
	"net/http"
	"testing"

	"go.laravel.com/model"

	"app/database/factories"
	"app/models"
	"app/tests"
)

func TestAuthenticatedUserCanListOwnConversations(t *testing.T) {
	client := tests.New(t)
	first := client.Create(factories.User)
	second := client.Create(factories.User)
	outside := client.Create(factories.User)

	own := models.Conversation{ParticipantOneID: first.ID, ParticipantTwoID: second.ID}
	if err := model.Create(client.Context(), &own); err != nil {
		t.Fatal(err)
	}

	other := models.Conversation{ParticipantOneID: outside.ID, ParticipantTwoID: second.ID}
	if err := model.Create(client.Context(), &other); err != nil {
		t.Fatal(err)
	}

	client.ActingAs(&first).
		GetJSON("/api/conversations").
		AssertOK().
		AssertJSONCount("", 1).
		AssertJSONPath("0.id", own.ID)
}

func TestAuthenticatedUserCanStartPrivateConversation(t *testing.T) {
	client := tests.New(t)
	first := client.Create(factories.User)
	second := client.Create(factories.User)

	client.ActingAs(&first).
		PostJSON("/api/conversations", map[string]any{"user_id": second.ID}).
		AssertStatus(http.StatusCreated).
		AssertJSONPath("participant_one.id", first.ID).
		AssertJSONPath("participant_two.id", second.ID)

	client.AssertDatabaseCount("conversations", 1)
}

func TestStartingExistingConversationReturnsExistingConversation(t *testing.T) {
	client := tests.New(t)
	first := client.Create(factories.User)
	second := client.Create(factories.User)

	conversation := models.Conversation{ParticipantOneID: first.ID, ParticipantTwoID: second.ID}
	if err := model.Create(client.Context(), &conversation); err != nil {
		t.Fatal(err)
	}

	client.ActingAs(&first).
		PostJSON("/api/conversations", map[string]any{"user_id": second.ID}).
		AssertOK().
		AssertJSONPath("id", conversation.ID)

	client.AssertDatabaseCount("conversations", 1)
}

func TestStartingConversationWithSelfReturnsValidationError(t *testing.T) {
	client := tests.New(t)
	first := client.Create(factories.User)

	client.ActingAs(&first).
		PostJSON("/api/conversations", map[string]any{"user_id": first.ID}).
		AssertStatus(http.StatusUnprocessableEntity).
		AssertJSONPath("errors.user_id", []any{"You cannot start a conversation with yourself."})
}

func TestUserCanShowOwnConversation(t *testing.T) {
	client := tests.New(t)
	first := client.Create(factories.User)
	second := client.Create(factories.User)

	conversation := models.Conversation{ParticipantOneID: first.ID, ParticipantTwoID: second.ID}
	if err := model.Create(client.Context(), &conversation); err != nil {
		t.Fatal(err)
	}

	client.ActingAs(&second).
		GetJSON("/api/conversations/"+formatID(conversation.ID)).
		AssertOK().
		AssertJSONPath("id", conversation.ID)
}

func TestNonParticipantCannotShowConversation(t *testing.T) {
	client := tests.New(t)
	first := client.Create(factories.User)
	second := client.Create(factories.User)
	outside := client.Create(factories.User)

	conversation := models.Conversation{ParticipantOneID: first.ID, ParticipantTwoID: second.ID}
	if err := model.Create(client.Context(), &conversation); err != nil {
		t.Fatal(err)
	}

	client.ActingAs(&outside).
		GetJSON("/api/conversations/" + formatID(conversation.ID)).
		AssertStatus(http.StatusNotFound)
}

func TestConversationAPIsRejectUnauthenticatedRequests(t *testing.T) {
	client := tests.New(t)

	client.GetJSON("/api/conversations").AssertUnauthorized()
	client.PostJSON("/api/conversations", map[string]any{"user_id": 999999}).AssertUnauthorized()
}

func TestConversationIndexIncludesLastMessageRespectingDeletions(t *testing.T) {
	client := tests.New(t)
	first := client.Create(factories.User)
	second := client.Create(factories.User)
	conversation := models.Conversation{ParticipantOneID: first.ID, ParticipantTwoID: second.ID}
	if err := model.Create(client.Context(), &conversation); err != nil {
		t.Fatal(err)
	}

	firstMsg := createMessageForTest(t, client, conversation, first, "First message")
	secondMsg := createMessageForTest(t, client, conversation, second, "Latest message")

	// Both users see secondMsg as last_message initially.
	client.ActingAs(&first).
		GetJSON("/api/conversations").
		AssertOK().
		AssertJSONPath("0.last_message.id", secondMsg.ID).
		AssertJSONPath("0.last_message.content", "Latest message")

	// First user deletes secondMsg for themselves -> falls back to firstMsg for first user only.
	client.ActingAs(&first).
		PostJSON("/api/conversations/"+formatID(conversation.ID)+"/messages/"+formatID(secondMsg.ID)+"/deletions", nil).
		AssertStatus(http.StatusNoContent)

	client.ActingAs(&first).
		GetJSON("/api/conversations").
		AssertOK().
		AssertJSONPath("0.last_message.id", firstMsg.ID).
		AssertJSONPath("0.last_message.content", "First message")

	// Second user still sees secondMsg; deleting it for everyone scrubs last_message content.
	client.ActingAs(&second).
		DeleteJSON("/api/conversations/" + formatID(conversation.ID) + "/messages/" + formatID(secondMsg.ID)).
		AssertOK()

	client.ActingAs(&second).
		GetJSON("/api/conversations").
		AssertOK().
		AssertJSONPath("0.last_message.id", secondMsg.ID).
		AssertJSONPath("0.last_message.content", "")
}

func formatID(id int64) string {
	return fmt.Sprintf("%d", id)
}
