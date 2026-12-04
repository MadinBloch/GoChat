import { ChatAvatar } from '@/components/ChatAvatar';
import { type ChatPresenceInfo, formatLastSeen } from '@/lib/chatFormat';
import type { DiscoverUser } from '@/types/chat';

interface NewChatModalProps {
    open: boolean;
    query: string;
    users: DiscoverUser[];
    loading: boolean;
    error: string | null;
    startingUserId: number | null;
    resolvePresence: (user: DiscoverUser) => ChatPresenceInfo;
    onQueryChange: (value: string) => void;
    onSelectUser: (userId: number) => void;
    onRetry: () => void;
    onClose: () => void;
}

export function NewChatModal({
    open,
    query,
    users,
    loading,
    error,
    startingUserId,
    resolvePresence,
    onQueryChange,
    onSelectUser,
    onRetry,
    onClose,
}: NewChatModalProps) {
    if (!open) {
        return null;
    }

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-chat-title"
            onClick={(e) => {
                if (e.target === e.currentTarget) {
                    onClose();
                }
            }}
        >
            <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
                <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                    <div>
                        <h3 id="new-chat-title" className="text-base font-semibold text-slate-900">
                            New conversation
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500">Choose a person to start messaging.</p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close new conversation dialog"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                    >
                        <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                            <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
                        </svg>
                    </button>
                </div>

                <div className="border-b border-slate-100 px-5 py-3">
                    <div className="relative">
                        <svg
                            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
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
                            onChange={(e) => onQueryChange(e.target.value)}
                            placeholder="Search by name or email..."
                            autoFocus
                            aria-label="Search users"
                            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-800 placeholder:text-slate-400 transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15 focus:outline-none"
                        />
                    </div>
                </div>

                <div className="max-h-80 overflow-y-auto p-2">
                    {loading ? (
                        <div className="space-y-1.5 p-2" aria-label="Loading users">
                            {[0, 1, 2].map((idx) => (
                                <div key={idx} className="flex items-center gap-3 rounded-xl px-3 py-2.5">
                                    <div className="h-10 w-10 animate-pulse rounded-full bg-slate-200" />
                                    <div className="flex-1 space-y-1.5">
                                        <div className="h-3.5 w-32 animate-pulse rounded bg-slate-200" />
                                        <div className="h-3 w-44 animate-pulse rounded bg-slate-100" />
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
                                className="mt-2.5 rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-red-700 ring-1 ring-red-200 transition hover:bg-red-50"
                            >
                                Retry
                            </button>
                        </div>
                    ) : users.length === 0 ? (
                        <div className="px-6 py-10 text-center">
                            <p className="text-sm font-medium text-slate-700">No users found</p>
                            <p className="mt-1 text-xs text-slate-500">
                                {query.trim()
                                    ? 'Try searching for another name or email.'
                                    : 'No other registered users are available yet.'}
                            </p>
                        </div>
                    ) : (
                        <ul className="space-y-1">
                            {users.map((candidate) => {
                                const presence = resolvePresence(candidate);
                                const isStarting = startingUserId === candidate.id;
                                return (
                                    <li key={candidate.id}>
                                        <button
                                            type="button"
                                            disabled={startingUserId !== null}
                                            onClick={() => onSelectUser(candidate.id)}
                                            className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-blue-50/70 disabled:opacity-60"
                                        >
                                            <div className="flex min-w-0 items-center gap-3">
                                                <ChatAvatar
                                                    id={candidate.id}
                                                    name={candidate.name}
                                                    online={presence.is_online}
                                                    size="sm"
                                                />
                                                <div className="min-w-0">
                                                    <p className="truncate text-sm font-medium text-slate-900">
                                                        {candidate.name}
                                                    </p>
                                                    <p className="truncate text-xs text-slate-500">{candidate.email}</p>
                                                </div>
                                            </div>
                                            <span
                                                className={`shrink-0 text-xs font-medium ${
                                                    isStarting
                                                        ? 'text-blue-600'
                                                        : presence.is_online
                                                          ? 'text-emerald-600'
                                                          : 'text-slate-400'
                                                }`}
                                            >
                                                {isStarting
                                                    ? 'Opening...'
                                                    : presence.is_online
                                                      ? 'Online'
                                                      : formatLastSeen(presence.last_seen_at)}
                                            </span>
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>
            </div>
        </div>
    );
}
