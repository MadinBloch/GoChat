import { BrandMark, ChatAvatar } from '@/components/ChatAvatar';
import { type ChatPresenceInfo, formatLastSeen, formatSidebarTime } from '@/lib/chatFormat';
import type { ChatParticipant, Conversation, User } from '@/types/chat';

export type SidebarFilter = 'all' | 'unread';

interface ConversationSidebarProps {
    user: User;
    conversations: Conversation[];
    filteredConversations: Conversation[];
    activeConversationId: number | null;
    mutedConversationIds?: number[];
    loading: boolean;
    error: string | null;
    searchQuery: string;
    filter: SidebarFilter;
    totalUnreadCount: number;
    reverbConnected: boolean;
    loggingOut: boolean;
    hiddenOnMobile: boolean;
    resolvePresence: (participant: ChatParticipant) => ChatPresenceInfo;
    otherParticipant: (conversation: Conversation) => ChatParticipant;
    onSearchChange: (value: string) => void;
    onFilterChange: (filter: SidebarFilter) => void;
    onSelectConversation: (conversationId: number) => void;
    onRetryLoad: () => void;
    onOpenNewChat: () => void;
    onLogout: () => void;
    onCollapseSidebar?: () => void;
}

function conversationPreview(
    conversation: Conversation,
    currentUserId: number,
    presence: ChatPresenceInfo,
): { text: string; muted: boolean } {
    const last = conversation.last_message;
    if (last) {
        if (last.deleted_at) {
            const prefix = last.sender_id === currentUserId ? 'You: ' : '';
            return { text: `${prefix}This message was deleted`, muted: true };
        }
        const prefix = last.sender_id === currentUserId ? 'You: ' : '';
        return { text: `${prefix}${last.content}`, muted: false };
    }
    return {
        text: presence.is_online ? 'Online' : formatLastSeen(presence.last_seen_at),
        muted: true,
    };
}

export function ConversationSidebar({
    user,
    conversations,
    filteredConversations,
    activeConversationId,
    mutedConversationIds = [],
    loading,
    error,
    searchQuery,
    filter,
    totalUnreadCount,
    reverbConnected,
    loggingOut,
    hiddenOnMobile,
    resolvePresence,
    otherParticipant,
    onSearchChange,
    onFilterChange,
    onSelectConversation,
    onRetryLoad,
    onOpenNewChat,
    onLogout,
    onCollapseSidebar,
}: ConversationSidebarProps) {
    const mutedSet = new Set(mutedConversationIds);

    return (
        <aside
            aria-label="Conversations sidebar"
            className={`${hiddenOnMobile ? 'hidden md:flex' : 'flex'} h-full w-full flex-col bg-white pb-16 md:pb-0`}
        >
            {/* Mobile Compact Brand Row */}
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5 md:hidden">
                <div className="flex items-center gap-2">
                    <BrandMark size="sm" />
                    <span className="text-sm font-bold text-slate-900">ChatGo</span>
                    <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                            reverbConnected ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                        }`}
                    >
                        <span
                            className={`size-1.5 rounded-full ${reverbConnected ? 'bg-emerald-500' : 'bg-amber-500'}`}
                        />
                        {reverbConnected ? 'Online' : 'Reconnecting'}
                    </span>
                </div>
                <button
                    type="button"
                    onClick={onLogout}
                    disabled={loggingOut}
                    aria-label="Log out"
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                    Log out
                </button>
            </div>

            {/* Section Header, New Chat, Search & Filter Tabs */}
            <div className="border-b border-slate-200 px-4 py-3.5">
                <div className="flex items-center justify-between gap-2">
                    <div>
                        <h1 className="text-base font-semibold tracking-tight text-slate-900">Chats</h1>
                        <p className="text-xs text-slate-500">
                            {conversations.length === 0
                                ? 'Private 1-to-1 messaging'
                                : `${conversations.length} conversation${conversations.length === 1 ? '' : 's'}`}
                        </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                        <button
                            type="button"
                            onClick={onOpenNewChat}
                            aria-label="New chat"
                            className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-blue-600 px-3 text-xs font-medium text-white shadow-2xs transition hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                        >
                            <svg className="size-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                                <path d="M10.75 4.75a.75.75 0 0 0-1.5 0v4.5h-4.5a.75.75 0 0 0 0 1.5h4.5v4.5a.75.75 0 0 0 1.5 0v-4.5h4.5a.75.75 0 0 0 0-1.5h-4.5v-4.5Z" />
                            </svg>
                            <span>New Chat</span>
                        </button>
                        {onCollapseSidebar && (
                            <button
                                type="button"
                                onClick={onCollapseSidebar}
                                aria-label="Hide sidebar"
                                title="Hide sidebar"
                                className="hidden size-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 hover:text-slate-800 md:inline-flex"
                            >
                                <svg
                                    className="size-4"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth={1.8}
                                    aria-hidden="true"
                                >
                                    <rect width="18" height="18" x="3" y="3" rx="2" />
                                    <path d="M9 3v18" />
                                    <path strokeLinecap="round" strokeLinejoin="round" d="m16 15-3-3 3-3" />
                                </svg>
                            </button>
                        )}
                    </div>
                </div>

                <div className="mt-3 space-y-2">
                    <div className="relative">
                        <svg
                            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
                            viewBox="0 0 20 20"
                            fill="currentColor"
                            aria-hidden="true"
                        >
                            <path
                                fillRule="evenodd"
                                d="M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11ZM2 9a7 7 0 1 1 12.452 4.391l3.328 3.329a.75.75 0 1 1-1.06 1.06l-3.329-3.328A7 7 0 0 1 2 9Z"
                                clipRule="evenodd"
                            />
                        </svg>
                        <input
                            type="search"
                            value={searchQuery}
                            onChange={(e) => onSearchChange(e.target.value)}
                            placeholder="Search conversations..."
                            aria-label="Search conversations"
                            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-8 pl-9 text-sm text-slate-800 placeholder:text-slate-400 transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15 focus:outline-none"
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={() => onSearchChange('')}
                                aria-label="Clear search"
                                className="absolute top-1/2 right-2 flex size-5 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200/70 hover:text-slate-600"
                            >
                                <svg className="size-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                                    <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
                                </svg>
                            </button>
                        )}
                    </div>

                    <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
                        <button
                            type="button"
                            onClick={() => onFilterChange('all')}
                            className={`flex-1 rounded-lg px-3 py-1 text-xs font-medium transition ${
                                filter === 'all'
                                    ? 'bg-white text-slate-900 shadow-2xs'
                                    : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            All
                        </button>
                        <button
                            type="button"
                            onClick={() => onFilterChange('unread')}
                            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition ${
                                filter === 'unread'
                                    ? 'bg-white text-slate-900 shadow-2xs'
                                    : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            <span>Unread</span>
                            {totalUnreadCount > 0 && (
                                <span
                                    className={`inline-flex min-w-4 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                                        filter === 'unread' ? 'bg-blue-600 text-white' : 'bg-blue-100 text-blue-700'
                                    }`}
                                >
                                    {totalUnreadCount > 99 ? '99+' : totalUnreadCount}
                                </span>
                            )}
                        </button>
                    </div>
                </div>
            </div>

            {/* Conversation List */}
            <div className="flex-1 overflow-y-auto px-2 py-2">
                {loading ? (
                    <div className="space-y-1.5 px-1" aria-label="Loading conversations">
                        {[0, 1, 2, 3, 4].map((idx) => (
                            <div key={idx} className="flex items-center gap-3 rounded-xl px-3 py-2.5">
                                <div className="size-11 shrink-0 animate-pulse rounded-full bg-slate-200/80" />
                                <div className="min-w-0 flex-1 space-y-2">
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="h-3.5 w-28 animate-pulse rounded bg-slate-200/80" />
                                        <div className="h-3 w-10 animate-pulse rounded bg-slate-100" />
                                    </div>
                                    <div className="h-3 w-40 animate-pulse rounded bg-slate-100" />
                                </div>
                            </div>
                        ))}
                    </div>
                ) : error ? (
                    <div className="mx-2 mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-center">
                        <p className="text-sm font-medium text-red-800">{error}</p>
                        <button
                            type="button"
                            onClick={onRetryLoad}
                            className="mt-2.5 rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-red-700 shadow-2xs ring-1 ring-red-200 transition hover:bg-red-50"
                        >
                            Try again
                        </button>
                    </div>
                ) : filteredConversations.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center px-6 py-12 text-center">
                        <div className="flex size-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
                            <svg
                                className="size-6"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth={1.7}
                                aria-hidden="true"
                            >
                                <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    d="M8.625 12a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0H8.25m4.125 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0H12m4.125 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 0 1-2.555-.337A5.972 5.972 0 0 1 5.41 20.97a5.969 5.969 0 0 1-.474-.065 4.48 4.48 0 0 0 .978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25Z"
                                />
                            </svg>
                        </div>
                        <p className="mt-3 text-sm font-medium text-slate-800">
                            {conversations.length === 0
                                ? 'No conversations yet'
                                : filter === 'unread' && !searchQuery.trim()
                                  ? 'No unread conversations'
                                  : 'No matching conversations'}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                            {conversations.length === 0
                                ? 'Start a new chat to message someone.'
                                : filter === 'unread' && !searchQuery.trim()
                                  ? "You're all caught up on messages."
                                  : 'Try a different name or clear the search.'}
                        </p>
                        {conversations.length === 0 && (
                            <button
                                type="button"
                                onClick={onOpenNewChat}
                                className="mt-4 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-medium text-white shadow-2xs transition hover:bg-blue-700"
                            >
                                Start a chat
                            </button>
                        )}
                    </div>
                ) : (
                    <ul className="space-y-1">
                        {filteredConversations.map((conversation) => {
                            const contact = otherParticipant(conversation);
                            const presence = resolvePresence(contact);
                            const isActive = conversation.id === activeConversationId;
                            const hasUnread = conversation.unread_count > 0;
                            const isMuted = mutedSet.has(conversation.id);
                            const preview = conversationPreview(conversation, user.id, presence);
                            const timeLabel = formatSidebarTime(
                                conversation.last_message?.created_at ?? conversation.updated_at,
                            );

                            return (
                                <li key={conversation.id}>
                                    <button
                                        type="button"
                                        onClick={() => onSelectConversation(conversation.id)}
                                        className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                                            isActive ? 'bg-blue-50/90 ring-1 ring-blue-300/70' : 'hover:bg-slate-50'
                                        }`}
                                    >
                                        <ChatAvatar
                                            id={contact.id}
                                            name={contact.name}
                                            online={presence.is_online}
                                            active={isActive}
                                            size="md"
                                        />
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center justify-between gap-2">
                                                <span
                                                    className={`flex min-w-0 items-center gap-1.5 text-sm ${
                                                        hasUnread || isActive
                                                            ? 'font-semibold text-slate-900'
                                                            : 'font-medium text-slate-800'
                                                    }`}
                                                >
                                                    <span className="truncate">{contact.name}</span>
                                                    {isMuted && (
                                                        <svg
                                                            className="size-3.5 shrink-0 text-slate-400"
                                                            viewBox="0 0 20 20"
                                                            fill="currentColor"
                                                            aria-label="Muted"
                                                        >
                                                            <path d="M9.547 3.062A.75.75 0 0 1 10 3.75v12.5a.75.75 0 0 1-1.264.546L4.703 13H3.167a.75.75 0 0 1-.7-.48A6.985 6.985 0 0 1 2 10c0-.887.165-1.737.468-2.52a.75.75 0 0 1 .7-.48h1.535l4.033-3.796a.75.75 0 0 1 .811-.142ZM13.28 7.22a.75.75 0 1 0-1.06 1.06L13.94 10l-1.72 1.72a.75.75 0 1 0 1.06 1.06L15 11.06l1.72 1.72a.75.75 0 1 0 1.06-1.06L16.06 10l1.72-1.72a.75.75 0 0 0-1.06-1.06L15 8.94l-1.72-1.72Z" />
                                                        </svg>
                                                    )}
                                                </span>
                                                <span
                                                    className={`shrink-0 text-[11px] ${
                                                        hasUnread ? 'font-semibold text-blue-600' : 'text-slate-400'
                                                    }`}
                                                >
                                                    {timeLabel}
                                                </span>
                                            </div>
                                            <div className="mt-0.5 flex items-center justify-between gap-2">
                                                <span
                                                    className={`truncate text-xs ${
                                                        hasUnread
                                                            ? 'font-medium text-slate-800'
                                                            : preview.muted
                                                              ? 'text-slate-400 italic'
                                                              : 'text-slate-500'
                                                    }`}
                                                >
                                                    {preview.text}
                                                </span>
                                                {hasUnread && (
                                                    <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-blue-600 px-1.5 text-[11px] font-semibold text-white">
                                                        {conversation.unread_count > 99
                                                            ? '99+'
                                                            : conversation.unread_count}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>
        </aside>
    );
}
