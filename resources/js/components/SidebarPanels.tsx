import { useMemo, useState } from 'react';
import { ChatAvatar } from '@/components/ChatAvatar';
import { type ChatPresenceInfo, formatLastSeen, formatSidebarTime } from '@/lib/chatFormat';
import type { ChatPreferences, DiscoverUser, SavedMessageItem, User } from '@/types/chat';

function CollapseSidebarButton({ onClick }: { onClick?: () => void }) {
    if (!onClick) return null;
    return (
        <button
            type="button"
            onClick={onClick}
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
    );
}

interface ContactsPanelProps {
    users: DiscoverUser[];
    loading: boolean;
    error: string | null;
    searchQuery: string;
    startingUserId: number | null;
    resolvePresence: (user: DiscoverUser) => ChatPresenceInfo;
    onSearchChange: (value: string) => void;
    onRetry: () => void;
    onStartChat: (userId: number) => void;
    onCollapseSidebar?: () => void;
}

export function ContactsPanel({
    users,
    loading,
    error,
    searchQuery,
    startingUserId,
    resolvePresence,
    onSearchChange,
    onRetry,
    onStartChat,
    onCollapseSidebar,
}: ContactsPanelProps) {
    return (
        <section aria-label="Contacts directory" className="flex h-full w-full flex-col bg-white pb-16 md:pb-0">
            <div className="border-b border-slate-200 px-4 py-3.5">
                <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <h2 className="text-base font-semibold tracking-tight text-slate-900">Contacts</h2>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                            {users.length}
                        </span>
                    </div>
                    <CollapseSidebarButton onClick={onCollapseSidebar} />
                </div>
                <div className="relative mt-3">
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
                        placeholder="Search people..."
                        aria-label="Search contacts"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-800 placeholder:text-slate-400 transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15 focus:outline-none"
                    />
                </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2">
                {loading ? (
                    <div className="space-y-2 p-2">
                        {[0, 1, 2, 3].map((idx) => (
                            <div key={idx} className="flex items-center gap-3 rounded-xl px-3 py-2.5">
                                <div className="size-10 animate-pulse rounded-full bg-slate-200" />
                                <div className="flex-1 space-y-1.5">
                                    <div className="h-3.5 w-28 animate-pulse rounded bg-slate-200" />
                                    <div className="h-3 w-36 animate-pulse rounded bg-slate-100" />
                                </div>
                            </div>
                        ))}
                    </div>
                ) : error ? (
                    <div className="m-2 rounded-xl border border-red-200 bg-red-50 p-4 text-center">
                        <p className="text-sm font-medium text-red-700">{error}</p>
                        <button
                            type="button"
                            onClick={onRetry}
                            className="mt-2.5 rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-red-700 ring-1 ring-red-200 hover:bg-red-50"
                        >
                            Retry
                        </button>
                    </div>
                ) : users.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center px-6 py-12 text-center">
                        <p className="text-sm font-medium text-slate-800">No contacts found</p>
                        <p className="mt-1 text-xs text-slate-500">
                            {searchQuery.trim()
                                ? 'Try searching another name or email.'
                                : 'Other registered users will appear here.'}
                        </p>
                    </div>
                ) : (
                    <ul className="space-y-1">
                        {users.map((contact) => {
                            const presence = resolvePresence(contact);
                            const opening = startingUserId === contact.id;
                            return (
                                <li key={contact.id}>
                                    <button
                                        type="button"
                                        disabled={startingUserId !== null}
                                        onClick={() => onStartChat(contact.id)}
                                        className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-slate-50 disabled:opacity-60"
                                    >
                                        <div className="flex min-w-0 items-center gap-3">
                                            <ChatAvatar
                                                id={contact.id}
                                                name={contact.name}
                                                online={presence.is_online}
                                                size="sm"
                                            />
                                            <div className="min-w-0">
                                                <p className="truncate text-sm font-medium text-slate-900">
                                                    {contact.name}
                                                </p>
                                                <p
                                                    className={`truncate text-xs ${
                                                        presence.is_online
                                                            ? 'font-medium text-emerald-600'
                                                            : 'text-slate-500'
                                                    }`}
                                                >
                                                    {presence.is_online
                                                        ? 'Online'
                                                        : formatLastSeen(presence.last_seen_at)}
                                                </p>
                                            </div>
                                        </div>
                                        <span className="shrink-0 rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">
                                            {opening ? 'Opening...' : 'Message'}
                                        </span>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>
        </section>
    );
}

interface CallsPanelProps {
    onGoToChats: () => void;
    onOpenNewChat: () => void;
    onCollapseSidebar?: () => void;
}

export function CallsPanel({ onGoToChats, onOpenNewChat, onCollapseSidebar }: CallsPanelProps) {
    return (
        <section aria-label="Calls" className="flex h-full w-full flex-col bg-white pb-16 md:pb-0">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5">
                <div>
                    <h2 className="text-base font-semibold tracking-tight text-slate-900">Calls</h2>
                    <p className="mt-0.5 text-xs text-slate-500">One-to-one voice and video status</p>
                </div>
                <CollapseSidebarButton onClick={onCollapseSidebar} />
            </div>

            <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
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
                            d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 0 0 2.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 0 1-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 0 0-1.091-.852H4.5A2.25 2.25 0 0 0 2.25 4.5v2.25Z"
                        />
                    </svg>
                </div>
                <p className="mt-3 text-sm font-semibold text-slate-900">No recent calls</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                    Call logs will appear here once calling is enabled. Use Chats to reach anyone immediately in real
                    time.
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    <button
                        type="button"
                        onClick={onGoToChats}
                        className="rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-medium text-white shadow-2xs transition hover:bg-blue-700"
                    >
                        Open Chats
                    </button>
                    <button
                        type="button"
                        onClick={onOpenNewChat}
                        className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                    >
                        New Chat
                    </button>
                </div>
            </div>
        </section>
    );
}

interface SavedPanelProps {
    savedMessages: SavedMessageItem[];
    onOpenSavedMessage: (item: SavedMessageItem) => void;
    onRemoveSavedMessage: (messageId: number) => void;
    onCollapseSidebar?: () => void;
}

export function SavedPanel({
    savedMessages,
    onOpenSavedMessage,
    onRemoveSavedMessage,
    onCollapseSidebar,
}: SavedPanelProps) {
    const [query, setQuery] = useState('');

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return savedMessages;
        return savedMessages.filter(
            (item) =>
                item.content.toLowerCase().includes(q) ||
                item.contact_name.toLowerCase().includes(q) ||
                item.sender_name.toLowerCase().includes(q),
        );
    }, [query, savedMessages]);

    return (
        <section aria-label="Saved messages" className="flex h-full w-full flex-col bg-white pb-16 md:pb-0">
            <div className="border-b border-slate-200 px-4 py-3.5">
                <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <h2 className="text-base font-semibold tracking-tight text-slate-900">Saved</h2>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                            {savedMessages.length}
                        </span>
                    </div>
                    <CollapseSidebarButton onClick={onCollapseSidebar} />
                </div>
                <div className="relative mt-3">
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
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Search saved messages..."
                        aria-label="Search saved messages"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-800 placeholder:text-slate-400 transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15 focus:outline-none"
                    />
                </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2">
                {filtered.length === 0 ? (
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
                                    d="M17.593 3.322c1.1.128 1.907 1.077 1.907 2.185V21L12 17.25 4.5 21V5.507c0-1.108.806-2.057 1.907-2.185a48.507 48.507 0 0 1 11.186 0Z"
                                />
                            </svg>
                        </div>
                        <p className="mt-3 text-sm font-semibold text-slate-900">
                            {savedMessages.length === 0 ? 'No saved messages' : 'No matching saved messages'}
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-slate-500">
                            {savedMessages.length === 0
                                ? 'Open any message menu and click Save to bookmark important notes here.'
                                : 'Try another search term.'}
                        </p>
                    </div>
                ) : (
                    <ul className="space-y-2 p-1">
                        {filtered.map((item) => (
                            <li
                                key={item.id}
                                className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 transition hover:border-blue-200 hover:bg-blue-50/30"
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <span className="truncate text-xs font-semibold text-slate-800">
                                        {item.contact_name}
                                    </span>
                                    <span className="shrink-0 text-[11px] text-slate-400">
                                        {formatSidebarTime(item.created_at)}
                                    </span>
                                </div>
                                <p className="mt-0.5 text-[11px] text-slate-500">From {item.sender_name}</p>
                                <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-slate-700">
                                    {item.content}
                                </p>
                                <div className="mt-2.5 flex items-center justify-end gap-2">
                                    <button
                                        type="button"
                                        onClick={() => onRemoveSavedMessage(item.id)}
                                        className="rounded-lg px-2 py-1 text-[11px] font-medium text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-800"
                                    >
                                        Remove
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => onOpenSavedMessage(item)}
                                        className="rounded-lg bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700 transition hover:bg-blue-100"
                                    >
                                        View in chat
                                    </button>
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </section>
    );
}

interface SettingsPanelProps {
    user: User;
    reverbConnected: boolean;
    preferences: ChatPreferences;
    mutedCount: number;
    loggingOut: boolean;
    onUpdatePreferences: (patch: Partial<ChatPreferences>) => void;
    onClearMuted: () => void;
    onLogout: () => void;
    onCollapseSidebar?: () => void;
}

export function SettingsPanel({
    user,
    reverbConnected,
    preferences,
    mutedCount,
    loggingOut,
    onUpdatePreferences,
    onClearMuted,
    onLogout,
    onCollapseSidebar,
}: SettingsPanelProps) {
    return (
        <section aria-label="Settings" className="flex h-full w-full flex-col bg-white pb-16 md:pb-0">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5">
                <div>
                    <h2 className="text-base font-semibold tracking-tight text-slate-900">Settings</h2>
                    <p className="mt-0.5 text-xs text-slate-500">Account &amp; messaging preferences</p>
                </div>
                <CollapseSidebarButton onClick={onCollapseSidebar} />
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-4">
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                    <div className="flex items-center gap-3">
                        <ChatAvatar id={user.id} name={user.name} online={true} size="md" />
                        <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-900">{user.name}</p>
                            <p className="truncate text-xs text-slate-500">{user.email}</p>
                            <p className="mt-0.5 flex items-center gap-1.5 text-[11px] font-medium text-emerald-600">
                                <span className="size-1.5 rounded-full bg-emerald-500" />
                                {reverbConnected ? 'Online & synced' : 'Online (reconnecting)'}
                            </p>
                        </div>
                    </div>
                </div>

                <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">Composer</h3>

                    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white px-3.5 py-3">
                        <div>
                            <p className="text-sm font-medium text-slate-800">Enter sends message</p>
                            <p className="text-xs text-slate-500">Use Shift+Enter for a new line</p>
                        </div>
                        <input
                            type="checkbox"
                            checked={preferences.enterToSend}
                            onChange={(e) => onUpdatePreferences({ enterToSend: e.target.checked })}
                            className="size-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                    </label>

                    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white px-3.5 py-3">
                        <div>
                            <p className="text-sm font-medium text-slate-800">Compact message spacing</p>
                            <p className="text-xs text-slate-500">Tighter vertical gap between bubbles</p>
                        </div>
                        <input
                            type="checkbox"
                            checked={preferences.compactDensity}
                            onChange={(e) => onUpdatePreferences({ compactDensity: e.target.checked })}
                            className="size-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                    </label>
                </div>

                <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">Notifications</h3>
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white px-3.5 py-3">
                        <div>
                            <p className="text-sm font-medium text-slate-800">Muted conversations</p>
                            <p className="text-xs text-slate-500">
                                {mutedCount === 0 ? 'All chats active' : `${mutedCount} conversation(s) muted`}
                            </p>
                        </div>
                        {mutedCount > 0 && (
                            <button
                                type="button"
                                onClick={onClearMuted}
                                className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200"
                            >
                                Unmute all
                            </button>
                        )}
                    </div>
                </div>

                <div className="pt-2">
                    <button
                        type="button"
                        onClick={onLogout}
                        disabled={loggingOut}
                        className="w-full rounded-xl border border-red-200 bg-red-50/70 px-4 py-2.5 text-sm font-medium text-red-700 transition hover:bg-red-100/80 disabled:opacity-50"
                    >
                        {loggingOut ? 'Logging out...' : 'Log out'}
                    </button>
                </div>
            </div>
        </section>
    );
}
