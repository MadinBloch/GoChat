package conversations

import (
	"errors"
	"sort"
	"time"

	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/actions"
	"app/models"
)

type NewConversation struct {
	UserID int64 `json:"user_id"`
}

func (f *NewConversation) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.UserID, rule.Required, model.Exists[models.User]()),
	)
}

type ParticipantResponse struct {
	ID         int64      `json:"id"`
	Name       string     `json:"name"`
	Email      string     `json:"email"`
	IsOnline   bool       `json:"is_online"`
	LastSeenAt *time.Time `json:"last_seen_at"`
}

type LastMessageResponse struct {
	ID        int64      `json:"id"`
	SenderID  int64      `json:"sender_id"`
	Content   string     `json:"content"`
	DeletedAt *time.Time `json:"deleted_at"`
	CreatedAt time.Time  `json:"created_at"`
}

type ConversationResponse struct {
	ID             int64                `json:"id"`
	ParticipantOne ParticipantResponse  `json:"participant_one"`
	ParticipantTwo ParticipantResponse  `json:"participant_two"`
	UnreadCount    int64                `json:"unread_count"`
	LastMessage    *LastMessageResponse `json:"last_message"`
	CreatedAt      time.Time            `json:"created_at"`
	UpdatedAt      time.Time            `json:"updated_at"`
}

func Index(r *web.Request) *web.Response {
	current := models.CurrentUser(r)

	conversations, err := model.Query[models.Conversation]().
		WhereGroup(func(q *model.Builder[models.Conversation]) *model.Builder[models.Conversation] {
			return q.WhereEq("participant_one_id", current.ID).OrWhereEq("participant_two_id", current.ID)
		}).
		With("participant_one", "participant_two").
		Latest("updated_at").
		Get(r)
	if err != nil {
		return web.Fail(err)
	}

	conversationIDs := make([]int64, len(conversations))
	participantIDs := make([]int64, 0, len(conversations)*2)
	for i := range conversations {
		conversationIDs[i] = conversations[i].ID
		participantIDs = append(participantIDs, conversations[i].ParticipantOneID, conversations[i].ParticipantTwoID)
	}

	counts, err := actions.UnreadCountsForUser(r, current.ID, conversationIDs)
	if err != nil {
		return web.Fail(err)
	}

	presences, err := actions.PresenceStatesForUsers(r, participantIDs)
	if err != nil {
		return web.Fail(err)
	}

	lastMessages, err := actions.LastMessagesForUser(r, current.ID, conversationIDs)
	if err != nil {
		return web.Fail(err)
	}

	response := make([]ConversationResponse, 0, len(conversations))
	for i := range conversations {
		item := conversationResponseWithPresence(&conversations[i], presences)
		item.UnreadCount = counts[conversations[i].ID]
		if lastMessage, ok := lastMessages[conversations[i].ID]; ok {
			item.LastMessage = lastMessageResponse(&lastMessage)
		}
		response = append(response, item)
	}

	sort.SliceStable(response, func(i, j int) bool {
		ti := response[i].UpdatedAt
		if response[i].LastMessage != nil {
			ti = response[i].LastMessage.CreatedAt
		}
		tj := response[j].UpdatedAt
		if response[j].LastMessage != nil {
			tj = response[j].LastMessage.CreatedAt
		}
		if !ti.Equal(tj) {
			return ti.After(tj)
		}
		return response[i].ID > response[j].ID
	})

	return web.JSON(response)
}

func Store(r *web.Request) *web.Response {
	form, err := r.Validate[NewConversation]()
	if err != nil {
		return web.Fail(err)
	}

	current := models.CurrentUser(r)
	if form.UserID == current.ID {
		return web.Invalid("user_id", "You cannot start a conversation with yourself.")
	}

	participantOneID, participantTwoID := orderedParticipants(current.ID, form.UserID)

	conversation, err := model.Query[models.Conversation]().
		WhereEq("participant_one_id", participantOneID).
		WhereEq("participant_two_id", participantTwoID).
		With("participant_one", "participant_two").
		First(r)
	if err == nil {
		return existingConversationResponse(r, &conversation, current.ID)
	}
	var notFound *db.NotFoundError
	if !errors.As(err, &notFound) {
		return web.Fail(err)
	}

	conversation = models.Conversation{
		ParticipantOneID: participantOneID,
		ParticipantTwoID: participantTwoID,
	}
	if err := model.Create(r, &conversation); err != nil {
		if db.IsUniqueViolation(err) {
			conversation, err = model.Query[models.Conversation]().
				WhereEq("participant_one_id", participantOneID).
				WhereEq("participant_two_id", participantTwoID).
				With("participant_one", "participant_two").
				First(r)
			if err != nil {
				return web.Fail(err)
			}
			return existingConversationResponse(r, &conversation, current.ID)
		}
		return web.Fail(err)
	}

	conversation, err = model.Query[models.Conversation]().
		With("participant_one", "participant_two").
		Find(r, conversation.ID)
	if err != nil {
		return web.Fail(err)
	}

	presences, err := actions.PresenceStatesForUsers(r, []int64{conversation.ParticipantOneID, conversation.ParticipantTwoID})
	if err != nil {
		return web.Fail(err)
	}

	return web.Created(conversationResponseWithPresence(&conversation, presences))
}

func Show(r *web.Request) *web.Response {
	current := models.CurrentUser(r)
	conversationID, err := r.PathInt("conversation")
	if err != nil {
		return web.Fail(err)
	}

	conversation, err := model.Query[models.Conversation]().
		WhereEq("id", conversationID).
		WhereGroup(func(q *model.Builder[models.Conversation]) *model.Builder[models.Conversation] {
			return q.WhereEq("participant_one_id", current.ID).OrWhereEq("participant_two_id", current.ID)
		}).
		With("participant_one", "participant_two").
		First(r)
	if err != nil {
		return web.Fail(err)
	}

	if err := actions.MarkConversationAsRead(r, conversation.ID, current.ID); err != nil {
		return web.Fail(err)
	}

	presences, err := actions.PresenceStatesForUsers(r, []int64{conversation.ParticipantOneID, conversation.ParticipantTwoID})
	if err != nil {
		return web.Fail(err)
	}

	response := conversationResponseWithPresence(&conversation, presences)
	response.UnreadCount = 0
	return web.JSON(response)
}

func existingConversationResponse(r *web.Request, conversation *models.Conversation, userID int64) *web.Response {
	unreadCount, err := actions.UnreadCountForUser(r, conversation.ID, userID)
	if err != nil {
		return web.Fail(err)
	}

	presences, err := actions.PresenceStatesForUsers(r, []int64{conversation.ParticipantOneID, conversation.ParticipantTwoID})
	if err != nil {
		return web.Fail(err)
	}

	response := conversationResponseWithPresence(conversation, presences)
	response.UnreadCount = unreadCount
	return web.JSON(response)
}

func orderedParticipants(first, second int64) (int64, int64) {
	if first <= second {
		return first, second
	}
	return second, first
}

func conversationResponseWithPresence(conversation *models.Conversation, presences map[int64]actions.PresenceState) ConversationResponse {
	return ConversationResponse{
		ID:             conversation.ID,
		ParticipantOne: participantResponseWithPresence(conversation.ParticipantOne, presences),
		ParticipantTwo: participantResponseWithPresence(conversation.ParticipantTwo, presences),
		CreatedAt:      conversation.CreatedAt,
		UpdatedAt:      conversation.UpdatedAt,
	}
}

func lastMessageResponse(message *models.Message) *LastMessageResponse {
	if message == nil {
		return nil
	}
	content := message.Content
	if message.DeletedAt != nil {
		content = ""
	}
	return &LastMessageResponse{
		ID:        message.ID,
		SenderID:  message.SenderID,
		Content:   content,
		DeletedAt: message.DeletedAt,
		CreatedAt: message.CreatedAt,
	}
}

func participantResponseWithPresence(user *models.User, presences map[int64]actions.PresenceState) ParticipantResponse {
	resp := participantResponse(user)
	if user == nil {
		return resp
	}
	if state, ok := presences[user.ID]; ok {
		resp.IsOnline = state.IsOnline
		resp.LastSeenAt = state.LastSeenAt
	} else {
		resp.LastSeenAt = user.LastSeenAt
	}
	return resp
}

func participantResponse(user *models.User) ParticipantResponse {
	if user == nil {
		return ParticipantResponse{}
	}
	return ParticipantResponse{
		ID:         user.ID,
		Name:       user.Name,
		Email:      user.Email,
		LastSeenAt: user.LastSeenAt,
	}
}
