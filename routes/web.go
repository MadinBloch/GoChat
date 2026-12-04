package routes

import (
	"net/http"

	"go.laravel.com/auth"
	"go.laravel.com/config"
	"go.laravel.com/routing"
	"go.laravel.com/web"

	"app/handlers/conversationdeliveries"
	"app/handlers/conversationreads"
	"app/handlers/conversations"
	"app/handlers/conversationtyping"
	"app/handlers/dashboard"
	"app/handlers/deliveries"
	"app/handlers/messagedeletions"
	"app/handlers/messagereactions"
	"app/handlers/presences"
	"app/handlers/registrations"
	"app/handlers/sessions"
	"app/handlers/users"
	"app/handlers/welcome"
)

func Web(route *routing.Router, cfg *config.Config) {
	route.Get("/", welcome.Show)

	route.Middleware(auth.RedirectIfAuthenticated{}).Group(func(route *routing.Router) {
		route.Get("/register", registrations.Create).Name("register")
		route.Post("/register", registrations.Store)
		route.Get("/login", sessions.Create).Name("login")
		route.Post("/login", sessions.Store)
	})

	route.Middleware(auth.Authenticate{}).Group(func(route *routing.Router) {
		route.Get("/dashboard", dashboard.Show).Name("dashboard")
		route.Post("/logout", sessions.Destroy).Name("logout")

		route.Prefix("/api/conversations").JSON().Group(func(route *routing.Router) {
			route.Get("", conversations.Index).Name("conversations.index")
			route.Post("", conversations.Store).Name("conversations.store")
			route.Post("/delivered", deliveries.Store).Name("conversations.delivered")
			route.Get("/{conversation}", conversations.Show).Name("conversations.show")
			route.Post("/{conversation}/delivered", conversationdeliveries.Store).Name("conversation-deliveries.store")
			route.Post("/{conversation}/read", conversationreads.Store).Name("conversation-reads.store")
			route.Post("/{conversation}/typing", conversationtyping.Store).Name("conversation-typing.store")
			route.Post("/{conversation}/messages", conversations.MessageStore).Name("conversation-messages.store")
			route.Get("/{conversation}/messages", conversations.MessageIndex).Name("conversation-messages.index")
			route.Patch("/{conversation}/messages/{message}", conversations.MessageUpdate).Name("conversation-messages.update")
			route.Delete("/{conversation}/messages/{message}", conversations.MessageDestroy).Name("conversation-messages.destroy")
			route.Post("/{conversation}/messages/{message}/deletions", messagedeletions.Store).Name("conversation-message-deletions.store")
			route.Post("/{conversation}/messages/{message}/reactions", messagereactions.Store).Name("conversation-message-reactions.store")
			route.Delete("/{conversation}/messages/{message}/reactions", messagereactions.Destroy).Name("conversation-message-reactions.destroy")
		})

		route.Prefix("/api/presence").JSON().Group(func(route *routing.Router) {
			route.Post("/heartbeat", presences.Store).Name("presence.heartbeat")
			route.Post("/offline", presences.Destroy).Name("presence.offline")
		})

		route.Get("/api/users", users.Index).Name("users.index")
	})

	route.Fallback(func(*web.Request) *web.Response {
		return web.Abort(http.StatusNotFound)
	})
}
