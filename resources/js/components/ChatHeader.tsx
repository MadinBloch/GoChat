import { useEffect, useRef, useState } from 'react';
import { ChatAvatar } from '@/components/ChatAvatar';
import { type ChatPresenceInfo, formatLastSeen } from '@/lib/chatFormat';
import type { ChatParticipant } from '@/types/chat';

interface ChatHeaderProps {
    participant: ChatParticipant;
    presence: ChatPresenceInfo;
    isTyping: boolean;
    isMuted?: boolean;
    searchOpen?: boolean;
    searchQuery?: string;
    matchCount?: number;
    activeMatchIndex?: number;
    sidebarCollapsed?: boolean;
    onBackMobile: () => void;
    onToggleSidebar?: () => void;
    onToggleSearch?: () => void;
    onSearchQueryChange?: (value: string) => void;
    onPrevMatch?: () => void;
    onNextMatch?: () => void;
    onCloseSearch?: () => void;
    onToggleMute?: () => void;
    onScrollToLatest?: () => void;
}

export function ChatHeader({
    participant,
    presence,
    isTyping,
    isMuted = false,
    searchOpen = false,
    searchQuery = '',
    matchCount = 0,
    activeMatchIndex = 0,
    sidebarCollapsed = false,
    onBackMobile,
    onToggleSidebar,
    onToggleSearch,
    onSearchQueryChange,
    onPrevMatch,
    onNextMatch,
    onCloseSearch,
    onToggleMute,
    onScrollToLatest,
}: ChatHeaderProps) {
    const [settingsOpen, setSettingsOpen] = useState(false);
    const settingsRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        if (!settingsOpen || typeof document === 'undefined') {
            return;
        }
        function handlePointerDown(event: PointerEvent) {
            if (settingsRef.current && !settingsRef.current.contains(event.target as Node)) {
                setSettingsOpen(false);
            }
        }
        function handleKeyDown(event: KeyboardEvent) {
            if (event.key === 'Escape') {
                setSettingsOpen(false);
            }
        }
        document.addEventListener('pointerdown', handlePointerDown);
        window.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('pointerdown', handlePointerDown);
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [settingsOpen]);

    return (
        <header className="shrink-0 border-b border-slate-200 bg-white">
            <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6">
                <div className="flex min-w-0 items-center gap-3">
                    <button
                        type="button"
                        onClick={onBackMobile}
                        aria-label="Back to conversations"
                        className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 md:hidden"
                    >
                        <svg
                            className="size-4"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={2}
                            aria-hidden="true"
                        >
                            <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" />
                        </svg>
                    </button>

                    {onToggleSidebar && (
                        <button
                            type="button"
                            onClick={onToggleSidebar}
                            aria-label={sidebarCollapsed ? 'Show sidebar' : 'Hide sidebar'}
                            title={sidebarCollapsed ? 'Show sidebar' : 'Hide sidebar'}
                            className="hidden size-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 md:inline-flex"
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
                                {sidebarCollapsed ? (
                                    <path strokeLinecap="round" strokeLinejoin="round" d="m14 9 3 3-3 3" />
                                ) : (
                                    <path strokeLinecap="round" strokeLinejoin="round" d="m16 15-3-3 3-3" />
                                )}
                            </svg>
                        </button>
                    )}

                    <ChatAvatar id={participant.id} name={participant.name} online={presence.is_online} size="md" />

                    <div className="min-w-0">
                        <div className="flex items-center gap-2">
                            <h2 className="truncate text-sm font-semibold text-slate-900 sm:text-base">
                                {participant.name}
                            </h2>
                            {isMuted && (
                                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                                    Muted
                                </span>
                            )}
                        </div>
                        {isTyping ? (
                            <p className="flex items-center gap-1.5 text-xs font-medium text-blue-600">
                                <span>typing</span>
                                <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                                    <span className="size-1 animate-bounce rounded-full bg-blue-600 [animation-delay:-0.2s]" />
                                    <span className="size-1 animate-bounce rounded-full bg-blue-600 [animation-delay:-0.1s]" />
                                    <span className="size-1 animate-bounce rounded-full bg-blue-600" />
                                </span>
                            </p>
                        ) : (
                            <p
                                className={`truncate text-xs ${
                                    presence.is_online ? 'font-medium text-emerald-600' : 'text-slate-500'
                                }`}
                            >
                                {presence.is_online ? 'Online' : formatLastSeen(presence.last_seen_at)}
                            </p>
                        )}
                    </div>
                </div>

                {/* Header Actions: Online Badge, Search Messages, Conversation Settings */}
                <div className="flex items-center gap-1.5">
                    <span
                        className={`mr-1 hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium sm:inline-flex ${
                            presence.is_online
                                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80'
                                : 'bg-slate-100 text-slate-600'
                        }`}
                    >
                        <span
                            className={`size-1.5 rounded-full ${
                                presence.is_online ? 'bg-emerald-500' : 'bg-slate-400'
                            }`}
                        />
                        {presence.is_online ? 'Online' : 'Offline'}
                    </span>

                    <button
                        type="button"
                        onClick={onToggleSearch}
                        aria-label="Search messages"
                        aria-pressed={searchOpen}
                        title="Search in conversation"
                        className={`inline-flex size-9 items-center justify-center rounded-xl border transition ${
                            searchOpen
                                ? 'border-blue-300 bg-blue-50 text-blue-600'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                        }`}
                    >
                        <svg className="size-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                            <path
                                fillRule="evenodd"
                                d="M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11ZM2 9a7 7 0 1 1 12.452 4.391l3.328 3.329a.75.75 0 1 1-1.06 1.06l-3.329-3.328A7 7 0 0 1 2 9Z"
                                clipRule="evenodd"
                            />
                        </svg>
                    </button>

                    <div ref={settingsRef} className="relative">
                        <button
                            type="button"
                            onClick={() => setSettingsOpen((open) => !open)}
                            aria-label="Conversation settings"
                            aria-haspopup="menu"
                            aria-expanded={settingsOpen}
                            title="Conversation settings"
                            className={`inline-flex size-9 items-center justify-center rounded-xl border transition ${
                                settingsOpen
                                    ? 'border-blue-300 bg-blue-50 text-blue-600'
                                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                            }`}
                        >
                            <svg
                                className="size-4"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth={1.8}
                                aria-hidden="true"
                            >
                                <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    d="M12 6.75a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5ZM12 12.75a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5ZM12 18.75a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5Z"
                                />
                            </svg>
                        </button>

                        {settingsOpen && (
                            <div
                                role="menu"
                                aria-label="Conversation settings menu"
                                className="absolute right-0 z-40 mt-2 w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl"
                            >
                                <div className="border-b border-slate-100 px-3 py-2.5">
                                    <p className="truncate text-sm font-semibold text-slate-900">{participant.name}</p>
                                    <p className="truncate text-xs text-slate-500">{participant.email}</p>
                                    <p
                                        className={`mt-1 text-[11px] font-medium ${
                                            presence.is_online ? 'text-emerald-600' : 'text-slate-500'
                                        }`}
                                    >
                                        {presence.is_online
                                            ? 'Currently online'
                                            : formatLastSeen(presence.last_seen_at)}
                                    </p>
                                </div>

                                <div className="mt-1 space-y-0.5">
                                    {onToggleMute && (
                                        <button
                                            type="button"
                                            role="menuitem"
                                            onClick={() => {
                                                onToggleMute();
                                                setSettingsOpen(false);
                                            }}
                                            className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                                        >
                                            <span>{isMuted ? 'Unmute notifications' : 'Mute notifications'}</span>
                                            <span className="text-[11px] text-slate-400">
                                                {isMuted ? 'Muted' : 'Active'}
                                            </span>
                                        </button>
                                    )}
                                    {onToggleSearch && (
                                        <button
                                            type="button"
                                            role="menuitem"
                                            onClick={() => {
                                                setSettingsOpen(false);
                                                onToggleSearch();
                                            }}
                                            className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                                        >
                                            <span>Search messages</span>
                                        </button>
                                    )}
                                    {onScrollToLatest && (
                                        <button
                                            type="button"
                                            role="menuitem"
                                            onClick={() => {
                                                setSettingsOpen(false);
                                                onScrollToLatest();
                                            }}
                                            className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                                        >
                                            <span>Jump to latest message</span>
                                        </button>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* In-conversation Search Bar */}
            {searchOpen && (
                <div className="flex items-center gap-2 border-t border-slate-100 bg-slate-50/80 px-4 py-2 sm:px-6">
                    <div className="relative min-w-0 flex-1">
                        <input
                            type="search"
                            value={searchQuery}
                            onChange={(e) => onSearchQueryChange?.(e.target.value)}
                            placeholder="Search loaded messages..."
                            autoFocus
                            aria-label="Search loaded messages"
                            className="h-8 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 focus:outline-none"
                        />
                    </div>
                    <span className="shrink-0 text-xs text-slate-500">
                        {searchQuery.trim()
                            ? matchCount > 0
                                ? `${activeMatchIndex + 1} of ${matchCount}`
                                : '0 matches'
                            : 'Type to search'}
                    </span>
                    <div className="flex items-center gap-1">
                        <button
                            type="button"
                            disabled={matchCount === 0}
                            onClick={onPrevMatch}
                            aria-label="Previous match"
                            className="inline-flex size-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                        >
                            <svg className="size-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                                <path
                                    fillRule="evenodd"
                                    d="M9.47 6.47a.75.75 0 0 1 1.06 0l4.25 4.25a.75.75 0 1 1-1.06 1.06L10 8.06l-3.72 3.72a.75.75 0 0 1-1.06-1.06l4.25-4.25Z"
                                    clipRule="evenodd"
                                />
                            </svg>
                        </button>
                        <button
                            type="button"
                            disabled={matchCount === 0}
                            onClick={onNextMatch}
                            aria-label="Next match"
                            className="inline-flex size-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                        >
                            <svg className="size-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                                <path
                                    fillRule="evenodd"
                                    d="M5.22 8.22a.75.75 0 0 1 1.06 0L10 11.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 9.28a.75.75 0 0 1 0-1.06Z"
                                    clipRule="evenodd"
                                />
                            </svg>
                        </button>
                        <button
                            type="button"
                            onClick={onCloseSearch}
                            aria-label="Close message search"
                            className="inline-flex size-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-800"
                        >
                            <svg className="size-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                                <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
                            </svg>
                        </button>
                    </div>
                </div>
            )}
        </header>
    );
}
