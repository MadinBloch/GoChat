import { useConnectionStatus, useEcho, useEchoPresence, useSocketId } from '@laravel/echo-react';
import { router } from '@inertiajs/react';
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
    BroadcastChatMessage,
    ChatMessage,
    ChatParticipant,
    MessageReplyQuote,
    ReplyComposerBar,
    buildMessagePayload,
    normalizeBroadcastMessage,
} from '@/components/MessageReply';

interface Props {
    user: { id: number; name: string; email: string };
}

type Participant = ChatParticipant;
type Message = ChatMessage;
type BroadcastMessage = BroadcastChatMessage;

interface Conversation {
    id: number;
    participant_one: Participant;
    participant_two: Participant;
    unread_count: number;
    updated_at: string;
}

interface MessagePage {
    data: Message[];
    per_page: number;
    total: number;
}

interface BroadcastUnreadCount {
    user_id: number;
    conversation_id: number;
    unread_count: number;
}

interface BroadcastMessagesDelivered {
    conversation_id: number;
    message_ids: number[];
    delivered_at: string;
}

interface BroadcastMessagesSeen {
    conversation_id: number;
    message_ids: number[];
    seen_at: string;
}

interface BroadcastUserPresence {
    user_id: number;
    is_online: boolean;
    last_seen_at: string | null;
}

interface BroadcastTypingStatus {
    conversation_id: number;
    user_id: number;
    name: string;
    is_typing: boolean;
}

interface PresenceMember {
    id: number;
}

interface PresenceInfo {
    is_online: boolean;
    last_seen_at: string | null;
}

interface DiscoverUser {
    id: number;
    name: string;
    email: string;
    is_online: boolean;
    last_seen_at: string | null;
}

const HEARTBEAT_INTERVAL_MS = 25_000;
const TYPING_INACTIVITY_MS = 2_000;
const TYPING_THROTTLE_MS = 1_500;
const TYPING_SAFETY_EXPIRE_MS = 2_500;

function getXsrfToken() {
    const cookie = document.cookie.split('; ').find((item) => item.startsWith('XSRF-TOKEN='));
    return cookie ? decodeURIComponent(cookie.split('=')[1]) : '';
}

function getTabClientId(): string {
    if (typeof window === 'undefined') return '';
    const storageKey = 'chatgo.presence.client_id';
    const existing = window.sessionStorage.getItem(storageKey);
    if (existing) return existing;
    const generated =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    window.sessionStorage.setItem(storageKey, generated);
    return generated;
}

function initials(name: string) {
    return name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? '')
        .join('');
}

function otherParticipant(conversation: Conversation, userId: number) {
    return conversation.participant_one.id === userId ? conversation.participant_two : conversation.participant_one;
}

function timestamp(value: string) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date);
}

function formatLastSeen(value: string | null) {
    if (!value) return 'Offline';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'Offline';
    const formatted = new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
    }).format(date);
    return `Last seen ${formatted}`;
}

function formatSeenTime(value: string) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'Seen';
    const now = new Date();
    const sameDay =
        date.getFullYear() === now.getFullYear() &&
        date.getMonth() === now.getMonth() &&
        date.getDate() === now.getDate();
    const timeText = new Intl.DateTimeFormat(undefined, {
        hour: 'numeric',
        minute: '2-digit',
    }).format(date);
    if (sameDay) {
        return `Seen ${timeText}`;
    }
    const dateText = new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
    }).format(date);
    return `Seen ${dateText}, ${timeText}`;
}

function PresenceDot({ online }: { online: boolean }) {
    return (
        <span
            aria-label={online ? 'Online' : 'Offline'}
            title={online ? 'Online' : 'Offline'}
            className={`absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-white ${online ? 'bg-emerald-500' : 'bg-slate-400'}`}
        />
    );
}

function ReceiptStatus({ message }: { message: Message }) {
    if (message.seen_at !== null) {
        const seenLabel = formatSeenTime(message.seen_at);
        return (
            <span className="inline-flex items-center text-sky-500" aria-label={seenLabel} title={seenLabel}>
                <svg viewBox="0 0 20 16" fill="none" className="h-3.5 w-4 shrink-0" aria-hidden="true">
                    <path
                        d="M1.5 8.5L5 12L11.5 4.5"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                    <path
                        d="M7.5 10.5L9.5 12L16.5 4.5"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                </svg>
            </span>
        );
    }

    if (message.delivered_at !== null) {
        return (
            <span className="inline-flex items-center text-slate-500" aria-label="Delivered" title="Delivered">
                <svg viewBox="0 0 20 16" fill="none" className="h-3.5 w-4 shrink-0" aria-hidden="true">
                    <path
                        d="M1.5 8.5L5 12L11.5 4.5"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                    <path
                        d="M7.5 10.5L9.5 12L16.5 4.5"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                </svg>
            </span>
        );
    }

    return (
        <span className="inline-flex items-center text-slate-500" aria-label="Sent" title="Sent">
            <svg viewBox="0 0 16 16" fill="none" className="size-3.5 shrink-0" aria-hidden="true">
                <path
                    d="M3 8.5L6.5 12L13 4.5"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
            </svg>
        </span>
    );
}

interface ConversationPanelProps {
    user: Props['user'];
    conversation: Conversation;
    participant: Participant;
    participantPresence: PresenceInfo;
    connectionStatus: string;
    socketId: string | undefined;
    onBack: () => void;
    onMarkRead: (conversationId: number) => Promise<void>;
}

function ConversationPanel({
    user,
    conversation,
    participant,
    participantPresence,
    connectionStatus,
    socketId,
    onBack,
    onMarkRead,
}: ConversationPanelProps) {
    const [messages, setMessages] = useState<Message[]>([]);
    const [loadingMessages, setLoadingMessages] = useState(true);
    const [draft, setDraft] = useState('');
    const [sending, setSending] = useState(false);
    const [typingName, setTypingName] = useState<string | null>(null);
    const [replyingTo, setReplyingTo] = useState<Message | null>(null);
    const [selectedMessageId, setSelectedMessageId] = useState<number | null>(null);
    const [highlightedMessageId, setHighlightedMessageId] = useState<number | null>(null);
    const [unavailableNotice, setUnavailableNotice] = useState<string | null>(null);

    const endRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const messageRefs = useRef<Map<number, HTMLDivElement>>(new Map());
    const highlightTimerRef = useRef<number | null>(null);
    const unavailableTimerRef = useRef<number | null>(null);
    const messagesRef = useRef<Message[]>([]);
    const socketIdRef = useRef<string | undefined>(socketId);
    const isTypingRef = useRef(false);
    const lastTypingSentAtRef = useRef(0);
    const typingIdleTimerRef = useRef<number | null>(null);
    const receiverTypingTimerRef = useRef<number | null>(null);
    const prevConnectionStatusRef = useRef(connectionStatus);

    useEffect(() => {
        messagesRef.current = messages;
    }, [messages]);

    useEffect(() => {
        socketIdRef.current = socketId;
    }, [socketId]);

    const sendTypingStatus = useCallback(
        async (isTyping: boolean, keepalive = false) => {
            try {
                await fetch(`/api/conversations/${conversation.id}/typing`, {
                    method: 'POST',
                    credentials: 'same-origin',
                    keepalive,
                    headers: {
                        Accept: 'application/json',
                        'Content-Type': 'application/json',
                        'X-XSRF-TOKEN': getXsrfToken(),
                        ...(socketIdRef.current ? { 'X-Socket-ID': socketIdRef.current } : {}),
                    },
                    body: JSON.stringify({ is_typing: isTyping }),
                });
            } catch {
                // Ignore transient network failures when updating typing state.
            }
        },
        [conversation.id],
    );

    const stopTyping = useCallback(
        (keepalive = false) => {
            if (typingIdleTimerRef.current !== null) {
                window.clearTimeout(typingIdleTimerRef.current);
                typingIdleTimerRef.current = null;
            }
            if (isTypingRef.current) {
                isTypingRef.current = false;
                lastTypingSentAtRef.current = 0;
                void sendTypingStatus(false, keepalive);
            }
        },
        [sendTypingStatus],
    );

    const loadMessages = useCallback(
        async (showLoading: boolean) => {
            if (showLoading) setLoadingMessages(true);
            try {
                const response = await fetch(`/api/conversations/${conversation.id}/messages?page=1`, {
                    headers: { Accept: 'application/json' },
                    credentials: 'same-origin',
                });
                if (!response.ok) throw new Error('Unable to load messages');
                const page = (await response.json()) as MessagePage;
                setMessages(page.data ?? []);
            } catch {
                if (showLoading) setMessages([]);
            } finally {
                if (showLoading) setLoadingMessages(false);
            }
        },
        [conversation.id],
    );

    useEcho<BroadcastMessage>(
        `conversations.${conversation.id}`,
        '.message.created',
        (incoming) => {
            if (incoming.conversation_id !== conversation.id) return;
            if (incoming.sender.id !== user.id) {
                if (receiverTypingTimerRef.current !== null) {
                    window.clearTimeout(receiverTypingTimerRef.current);
                    receiverTypingTimerRef.current = null;
                }
                setTypingName(null);
            }
            setMessages((current) =>
                current.some((message) => message.id === incoming.id)
                    ? current
                    : [...current, normalizeBroadcastMessage(incoming)],
            );
        },
        [conversation.id, user.id],
    );

    useEcho<BroadcastMessagesDelivered>(
        `conversations.${conversation.id}`,
        '.messages.delivered',
        (incoming) => {
            if (incoming.conversation_id !== conversation.id) return;
            const idSet = new Set(incoming.message_ids);
            setMessages((current) =>
                current.map((message) =>
                    idSet.has(message.id) && message.delivered_at === null
                        ? { ...message, delivered_at: incoming.delivered_at }
                        : message,
                ),
            );
        },
        [conversation.id],
    );

    useEcho<BroadcastMessagesSeen>(
        `conversations.${conversation.id}`,
        '.messages.seen',
        (incoming) => {
            if (incoming.conversation_id !== conversation.id) return;
            const idSet = new Set(incoming.message_ids);
            setMessages((current) =>
                current.map((message) =>
                    idSet.has(message.id)
                        ? {
                              ...message,
                              delivered_at: message.delivered_at ?? incoming.seen_at,
                              seen_at: message.seen_at ?? incoming.seen_at,
                          }
                        : message,
                ),
            );
        },
        [conversation.id],
    );

    useEcho<BroadcastTypingStatus>(
        `conversations.${conversation.id}`,
        '.typing.updated',
        (incoming) => {
            if (incoming.conversation_id !== conversation.id || incoming.user_id === user.id) return;
            if (receiverTypingTimerRef.current !== null) {
                window.clearTimeout(receiverTypingTimerRef.current);
                receiverTypingTimerRef.current = null;
            }
            if (incoming.is_typing) {
                setTypingName(incoming.name);
                receiverTypingTimerRef.current = window.setTimeout(() => {
                    receiverTypingTimerRef.current = null;
                    setTypingName(null);
                }, TYPING_SAFETY_EXPIRE_MS);
            } else {
                setTypingName(null);
            }
        },
        [conversation.id, user.id],
    );

    useEffect(() => {
        void onMarkRead(conversation.id);
        void loadMessages(true);
    }, [conversation.id, loadMessages, onMarkRead]);

    useEffect(() => {
        const previous = prevConnectionStatusRef.current;
        prevConnectionStatusRef.current = connectionStatus;
        if (connectionStatus === 'connected' && previous !== 'connected') {
            void onMarkRead(conversation.id);
            void loadMessages(false);
        }
    }, [connectionStatus, conversation.id, loadMessages, onMarkRead]);

    useEffect(() => {
        function handleVisibilityChange() {
            if (document.visibilityState !== 'visible') return;
            const hasUnseen = messagesRef.current.some(
                (message) => message.sender.id !== user.id && message.seen_at === null,
            );
            if (hasUnseen) {
                void onMarkRead(conversation.id);
            }
        }

        document.addEventListener('visibilitychange', handleVisibilityChange);
        return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
    }, [conversation.id, onMarkRead, user.id]);

    useEffect(() => {
        function handlePageHide() {
            stopTyping(true);
        }

        window.addEventListener('pagehide', handlePageHide);
        return () => {
            window.removeEventListener('pagehide', handlePageHide);
            if (receiverTypingTimerRef.current !== null) {
                window.clearTimeout(receiverTypingTimerRef.current);
                receiverTypingTimerRef.current = null;
            }
            if (highlightTimerRef.current !== null) {
                window.clearTimeout(highlightTimerRef.current);
                highlightTimerRef.current = null;
            }
            if (unavailableTimerRef.current !== null) {
                window.clearTimeout(unavailableTimerRef.current);
                unavailableTimerRef.current = null;
            }
            stopTyping(true);
        };
    }, [stopTyping]);

    useEffect(() => {
        endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, typingName]);

    function handleDraftChange(value: string) {
        setDraft(value);

        if (value.trim() === '') {
            stopTyping();
            return;
        }

        if (typingIdleTimerRef.current !== null) {
            window.clearTimeout(typingIdleTimerRef.current);
        }
        typingIdleTimerRef.current = window.setTimeout(() => {
            typingIdleTimerRef.current = null;
            stopTyping();
        }, TYPING_INACTIVITY_MS);

        const now = Date.now();
        if (!isTypingRef.current || now - lastTypingSentAtRef.current >= TYPING_THROTTLE_MS) {
            isTypingRef.current = true;
            lastTypingSentAtRef.current = now;
            void sendTypingStatus(true);
        }
    }

    function startReply(message: Message) {
        setReplyingTo(message);
        setSelectedMessageId(null);
        inputRef.current?.focus();
    }

    function toggleSelectedMessage(messageId: number) {
        setSelectedMessageId((current) => (current === messageId ? null : messageId));
    }

    function scrollToMessage(messageId: number) {
        const target = messageRefs.current.get(messageId);
        if (!target) {
            setUnavailableNotice('Original message is unavailable.');
            if (unavailableTimerRef.current !== null) {
                window.clearTimeout(unavailableTimerRef.current);
            }
            unavailableTimerRef.current = window.setTimeout(() => {
                unavailableTimerRef.current = null;
                setUnavailableNotice(null);
            }, 3000);
            return;
        }

        setUnavailableNotice(null);
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setHighlightedMessageId(messageId);
        if (highlightTimerRef.current !== null) {
            window.clearTimeout(highlightTimerRef.current);
        }
        highlightTimerRef.current = window.setTimeout(() => {
            highlightTimerRef.current = null;
            setHighlightedMessageId(null);
        }, 1600);
    }

    async function sendMessage(event: FormEvent) {
        event.preventDefault();
        if (!draft.trim() || sending) return;

        stopTyping();
        setSending(true);
        try {
            const payload = buildMessagePayload(draft, replyingTo);

            const response = await fetch(`/api/conversations/${conversation.id}/messages`, {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    'X-XSRF-TOKEN': getXsrfToken(),
                    ...(socketId ? { 'X-Socket-ID': socketId } : {}),
                },
                body: JSON.stringify(payload),
            });
            if (!response.ok) throw new Error('Unable to send message');
            const message = (await response.json()) as Message;
            setMessages((current) =>
                current.some((existing) => existing.id === message.id) ? current : [...current, message],
            );
            setDraft('');
            setReplyingTo(null);
            setSelectedMessageId(null);
        } catch {
            // Preserve draft and reply target so the user can retry.
        } finally {
            setSending(false);
        }
    }

    let lastSeenOwnMessageId: number | null = null;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
        if (messages[i].sender.id === user.id && messages[i].seen_at !== null) {
            lastSeenOwnMessageId = messages[i].id;
            break;
        }
    }

    return (
        <>
            <header className="flex h-16 shrink-0 items-center gap-3 border-b border-slate-200 bg-white px-3">
                <button
                    type="button"
                    onClick={onBack}
                    className="size-9 rounded-full text-slate-600 hover:bg-slate-100 md:hidden"
                    aria-label="Back"
                >
                    ←
                </button>
                <div className="relative flex size-10 shrink-0 items-center justify-center rounded-full bg-slate-200 text-sm font-bold text-slate-700">
                    {initials(participant.name)}
                    <PresenceDot online={participantPresence.is_online} />
                </div>
                <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{participant.name}</p>
                    <p className="truncate text-xs">
                        {typingName ? (
                            <span className="font-medium text-emerald-600">{typingName} is typing...</span>
                        ) : participantPresence.is_online ? (
                            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-600">
                                <span className="size-1.5 rounded-full bg-emerald-500" />
                                Online
                            </span>
                        ) : (
                            <span className="text-slate-500">{formatLastSeen(participantPresence.last_seen_at)}</span>
                        )}
                    </p>
                </div>
            </header>

            <div className="flex-1 overflow-y-auto px-3 py-4 sm:px-6">
                {loadingMessages ? (
                    <p className="text-center text-sm text-slate-500">Loading messages...</p>
                ) : messages.length === 0 && !typingName ? (
                    <div className="flex h-full items-center justify-center">
                        <p className="rounded-lg bg-white px-4 py-2 text-xs text-slate-500 shadow-sm">
                            No messages yet. Start the conversation.
                        </p>
                    </div>
                ) : (
                    <div className="mx-auto flex max-w-3xl flex-col gap-1.5">
                        {messages.map((message) => {
                            const own = message.sender.id === user.id;
                            const showSeenTime = own && message.id === lastSeenOwnMessageId && message.seen_at !== null;
                            const isHighlighted = highlightedMessageId === message.id;
                            const isSelected = selectedMessageId === message.id;
                            return (
                                <div
                                    key={message.id}
                                    ref={(node) => {
                                        if (node) {
                                            messageRefs.current.set(message.id, node);
                                        } else {
                                            messageRefs.current.delete(message.id);
                                        }
                                    }}
                                    className={`group flex flex-col ${own ? 'items-end' : 'items-start'}`}
                                >
                                    <div
                                        className={`flex max-w-[88%] items-center gap-1.5 sm:max-w-[75%] ${own ? 'flex-row-reverse' : 'flex-row'}`}
                                    >
                                        <div
                                            onClick={() => toggleSelectedMessage(message.id)}
                                            className={`min-w-0 cursor-pointer rounded-lg px-3 py-2 shadow-sm transition duration-300 ${own ? 'rounded-tr-none bg-[#d9fdd3]' : 'rounded-tl-none bg-white'} ${isHighlighted ? 'ring-2 ring-emerald-500 ring-offset-2 ring-offset-[#efeae2]' : isSelected ? 'ring-1 ring-emerald-500/70' : ''}`}
                                        >
                                            <MessageReplyQuote
                                                message={message}
                                                currentUserId={user.id}
                                                own={own}
                                                onJump={scrollToMessage}
                                            />
                                            <p className="whitespace-pre-wrap break-words text-sm">{message.content}</p>
                                            <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-slate-500">
                                                <span>{timestamp(message.created_at)}</span>
                                                {own && <ReceiptStatus message={message} />}
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => startReply(message)}
                                            aria-label="Reply to message"
                                            title="Reply"
                                            className={`flex size-7 shrink-0 items-center justify-center rounded-full bg-white/90 text-slate-500 shadow-sm transition hover:bg-white hover:text-emerald-700 focus:opacity-100 ${
                                                isSelected
                                                    ? 'opacity-100'
                                                    : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
                                            }`}
                                        >
                                            <svg viewBox="0 0 20 20" fill="none" className="size-4" aria-hidden="true">
                                                <path
                                                    d="M8.5 5.5L4 10L8.5 14.5M4.5 10H12C14.7614 10 17 12.2386 17 15V15.5"
                                                    stroke="currentColor"
                                                    strokeWidth="1.6"
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                />
                                            </svg>
                                        </button>
                                    </div>
                                    {showSeenTime && message.seen_at && (
                                        <span className="mt-0.5 px-1 text-[11px] font-medium text-sky-600">
                                            {formatSeenTime(message.seen_at)}
                                        </span>
                                    )}
                                </div>
                            );
                        })}
                        {typingName && (
                            <div className="flex justify-start">
                                <div className="inline-flex items-center gap-2 rounded-lg rounded-tl-none bg-white px-3 py-2 text-xs font-medium text-emerald-700 shadow-sm">
                                    <span>{typingName} is typing...</span>
                                    <span className="inline-flex gap-1" aria-hidden="true">
                                        <span className="size-1.5 animate-bounce rounded-full bg-emerald-500 [animation-delay:-0.3s]" />
                                        <span className="size-1.5 animate-bounce rounded-full bg-emerald-500 [animation-delay:-0.15s]" />
                                        <span className="size-1.5 animate-bounce rounded-full bg-emerald-500" />
                                    </span>
                                </div>
                            </div>
                        )}
                        <div ref={endRef} />
                    </div>
                )}
            </div>

            <div className="shrink-0 border-t border-slate-200 bg-white">
                {unavailableNotice && (
                    <div
                        role="status"
                        className="border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-800"
                    >
                        {unavailableNotice}
                    </div>
                )}
                {replyingTo && (
                    <ReplyComposerBar
                        replyingTo={replyingTo}
                        currentUserId={user.id}
                        onCancel={() => setReplyingTo(null)}
                    />
                )}
                <form onSubmit={sendMessage} className="flex gap-2 p-3">
                    <input
                        ref={inputRef}
                        value={draft}
                        onChange={(event) => handleDraftChange(event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key === 'Escape') {
                                if (replyingTo) setReplyingTo(null);
                                if (selectedMessageId !== null) setSelectedMessageId(null);
                            }
                        }}
                        placeholder={replyingTo ? 'Type a reply' : 'Type a message'}
                        className="h-11 min-w-0 flex-1 rounded-full border border-slate-200 bg-slate-50 px-4 text-sm outline-none focus:border-emerald-500"
                    />
                    <button
                        type="submit"
                        disabled={sending || !draft.trim()}
                        className="h-11 rounded-full bg-emerald-600 px-5 text-sm font-semibold text-white disabled:opacity-50"
                    >
                        Send
                    </button>
                </form>
            </div>
        </>
    );
}

export default function Dashboard({ user }: Props) {
    const [conversations, setConversations] = useState<Conversation[]>([]);
    const [selectedId, setSelectedId] = useState<number | null>(null);
    const [search, setSearch] = useState('');
    const [loadingConversations, setLoadingConversations] = useState(true);
    const [showNewChat, setShowNewChat] = useState(false);
    const [userSearch, setUserSearch] = useState('');
    const [discoverUsers, setDiscoverUsers] = useState<DiscoverUser[]>([]);
    const [presenceMap, setPresenceMap] = useState<Record<number, PresenceInfo>>({});

    const conversationsRef = useRef<Conversation[]>([]);
    const selectedIdRef = useRef<number | null>(null);
    const socketId = useSocketId();
    const socketIdRef = useRef<string | undefined>(socketId);
    const connectionStatus = useConnectionStatus();
    const initialDeliveredRef = useRef(false);
    const clientIdRef = useRef<string>('');
    const wentOfflineRef = useRef(false);
    const prevConnectionStatusRef = useRef(connectionStatus);

    if (!clientIdRef.current && typeof window !== 'undefined') {
        clientIdRef.current = getTabClientId();
    }

    useEffect(() => {
        conversationsRef.current = conversations;
    }, [conversations]);

    useEffect(() => {
        selectedIdRef.current = selectedId;
    }, [selectedId]);

    useEffect(() => {
        socketIdRef.current = socketId;
    }, [socketId]);

    const mergePresenceFromUsers = useCallback(
        (items: Array<{ id: number; is_online: boolean; last_seen_at: string | null }>) => {
            setPresenceMap((current) => {
                const next = { ...current };
                for (const item of items) {
                    if (!item.id) continue;
                    next[item.id] = {
                        is_online: item.is_online,
                        last_seen_at: item.last_seen_at,
                    };
                }
                return next;
            });
        },
        [],
    );

    const loadConversations = useCallback(async () => {
        try {
            const response = await fetch('/api/conversations', {
                headers: { Accept: 'application/json' },
                credentials: 'same-origin',
            });
            if (!response.ok) throw new Error('Unable to load conversations');
            const items = (await response.json()) as Conversation[];
            setConversations(items);
            mergePresenceFromUsers(
                items.flatMap((conversation) => [conversation.participant_one, conversation.participant_two]),
            );
        } catch {
            setConversations((current) => current);
        } finally {
            setLoadingConversations(false);
        }
    }, [mergePresenceFromUsers]);

    const sendHeartbeat = useCallback(async () => {
        const clientId = clientIdRef.current || getTabClientId();
        if (!clientId) return;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

        wentOfflineRef.current = false;
        try {
            await fetch('/api/presence/heartbeat', {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    'X-XSRF-TOKEN': getXsrfToken(),
                    ...(socketIdRef.current ? { 'X-Socket-ID': socketIdRef.current } : {}),
                },
                body: JSON.stringify({ client_id: clientId }),
            });
        } catch {
            // Keep UI responsive if the network temporarily drops.
        }
    }, []);

    const sendOffline = useCallback((keepalive = true) => {
        const clientId = clientIdRef.current;
        if (!clientId || wentOfflineRef.current) return;

        wentOfflineRef.current = true;
        try {
            void fetch('/api/presence/offline', {
                method: 'POST',
                credentials: 'same-origin',
                keepalive,
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    'X-XSRF-TOKEN': getXsrfToken(),
                    ...(socketIdRef.current ? { 'X-Socket-ID': socketIdRef.current } : {}),
                },
                body: JSON.stringify({ client_id: clientId }),
            });
        } catch {
            // Best-effort offline signal.
        }
    }, []);

    const markAllDelivered = useCallback(async () => {
        try {
            await fetch('/api/conversations/delivered', {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    Accept: 'application/json',
                    'X-XSRF-TOKEN': getXsrfToken(),
                    ...(socketIdRef.current ? { 'X-Socket-ID': socketIdRef.current } : {}),
                },
            });
        } catch {
            // Keep UI responsive if the network temporarily drops.
        }
    }, []);

    const markConversationDelivered = useCallback(async (conversationId: number) => {
        try {
            await fetch(`/api/conversations/${conversationId}/delivered`, {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    Accept: 'application/json',
                    'X-XSRF-TOKEN': getXsrfToken(),
                    ...(socketIdRef.current ? { 'X-Socket-ID': socketIdRef.current } : {}),
                },
            });
        } catch {
            // Keep UI responsive if the network temporarily drops.
        }
    }, []);

    const markConversationRead = useCallback(async (conversationId: number) => {
        setConversations((current) =>
            current.map((conversation) =>
                conversation.id === conversationId && conversation.unread_count !== 0
                    ? { ...conversation, unread_count: 0 }
                    : conversation,
            ),
        );

        try {
            await fetch(`/api/conversations/${conversationId}/read`, {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    Accept: 'application/json',
                    'X-XSRF-TOKEN': getXsrfToken(),
                    ...(socketIdRef.current ? { 'X-Socket-ID': socketIdRef.current } : {}),
                },
            });
        } catch {
            // Keep UI responsive if the network temporarily drops.
        }
    }, []);

    const { channel: onlineChannel } = useEchoPresence<PresenceMember>('online');

    useEffect(() => {
        const ch = onlineChannel();
        if (!ch) return;

        let active = true;
        ch.here((members: PresenceMember[]) => {
            if (!active) return;
            const onlineIds = new Set(members.map((member) => Number(member.id)));
            setPresenceMap((current) => {
                const next = { ...current };
                for (const key of Object.keys(next)) {
                    const id = Number(key);
                    if (!onlineIds.has(id) && next[id]?.is_online) {
                        next[id] = {
                            is_online: false,
                            last_seen_at: next[id].last_seen_at ?? new Date().toISOString(),
                        };
                    }
                }
                for (const id of onlineIds) {
                    next[id] = {
                        is_online: true,
                        last_seen_at: next[id]?.last_seen_at ?? new Date().toISOString(),
                    };
                }
                return next;
            });
        })
            .joining((member: PresenceMember) => {
                if (!active) return;
                const id = Number(member.id);
                setPresenceMap((current) => ({
                    ...current,
                    [id]: {
                        is_online: true,
                        last_seen_at: current[id]?.last_seen_at ?? new Date().toISOString(),
                    },
                }));
            })
            .leaving((member: PresenceMember) => {
                if (!active) return;
                const id = Number(member.id);
                setPresenceMap((current) => ({
                    ...current,
                    [id]: {
                        is_online: false,
                        last_seen_at: new Date().toISOString(),
                    },
                }));
            });

        return () => {
            active = false;
        };
    }, [onlineChannel]);

    useEcho<BroadcastUserPresence>(
        `users.${user.id}`,
        '.presence.updated',
        (incoming) => {
            setPresenceMap((current) => ({
                ...current,
                [incoming.user_id]: {
                    is_online: incoming.is_online,
                    last_seen_at: incoming.last_seen_at,
                },
            }));
        },
        [user.id],
    );

    useEcho<BroadcastUnreadCount>(
        `users.${user.id}`,
        '.unread.updated',
        (incoming) => {
            if (incoming.user_id !== user.id) return;

            const isViewingConversation =
                incoming.conversation_id === selectedIdRef.current &&
                (typeof document === 'undefined' || document.visibilityState === 'visible');

            if (isViewingConversation && incoming.unread_count > 0) {
                void markConversationRead(incoming.conversation_id);
                return;
            }

            if (incoming.unread_count > 0) {
                void markConversationDelivered(incoming.conversation_id);
            }

            const exists = conversationsRef.current.some(
                (conversation) => conversation.id === incoming.conversation_id,
            );
            if (!exists) {
                void loadConversations();
                return;
            }

            setConversations((current) =>
                current.map((conversation) =>
                    conversation.id === incoming.conversation_id
                        ? { ...conversation, unread_count: incoming.unread_count }
                        : conversation,
                ),
            );
        },
        [loadConversations, markConversationDelivered, markConversationRead, user.id],
    );

    useEffect(() => {
        void loadConversations();
        void sendHeartbeat();

        const interval = window.setInterval(() => {
            void sendHeartbeat();
        }, HEARTBEAT_INTERVAL_MS);

        function handleOnline() {
            void sendHeartbeat();
            void loadConversations();
        }

        function handlePageShow() {
            void sendHeartbeat();
        }

        function handlePageHide() {
            sendOffline(true);
        }

        function handleVisibility() {
            if (document.visibilityState === 'visible') {
                void sendHeartbeat();
            }
        }

        window.addEventListener('online', handleOnline);
        window.addEventListener('pageshow', handlePageShow);
        window.addEventListener('pagehide', handlePageHide);
        window.addEventListener('beforeunload', handlePageHide);
        document.addEventListener('visibilitychange', handleVisibility);

        return () => {
            window.clearInterval(interval);
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('pageshow', handlePageShow);
            window.removeEventListener('pagehide', handlePageHide);
            window.removeEventListener('beforeunload', handlePageHide);
            document.removeEventListener('visibilitychange', handleVisibility);
        };
    }, [loadConversations, sendHeartbeat, sendOffline]);

    useEffect(() => {
        if (!initialDeliveredRef.current || connectionStatus === 'connected') {
            initialDeliveredRef.current = true;
            void markAllDelivered();
        }

        const previous = prevConnectionStatusRef.current;
        prevConnectionStatusRef.current = connectionStatus;
        if (connectionStatus === 'connected' && previous !== 'connected') {
            void sendHeartbeat();
            void loadConversations();
        }
    }, [connectionStatus, loadConversations, markAllDelivered, sendHeartbeat]);

    function handleLogout() {
        wentOfflineRef.current = true;
        router.post('/logout', { client_id: clientIdRef.current });
    }

    function openConversation(conversationId: number) {
        if (conversationId === selectedId) {
            const active = conversationsRef.current.find((conversation) => conversation.id === conversationId);
            if (active && active.unread_count > 0) {
                void markConversationRead(conversationId);
            }
            return;
        }
        setSelectedId(conversationId);
    }

    async function searchUsers(query: string) {
        setUserSearch(query);
        if (!showNewChat) return;

        try {
            const response = await fetch(`/api/users?q=${encodeURIComponent(query)}`, {
                headers: { Accept: 'application/json' },
                credentials: 'same-origin',
            });
            if (!response.ok) throw new Error('Unable to search users');
            const items = (await response.json()) as DiscoverUser[];
            setDiscoverUsers(items);
            mergePresenceFromUsers(items);
        } catch {
            setDiscoverUsers([]);
        }
    }

    async function startConversation(userId: number) {
        const response = await fetch('/api/conversations', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                Accept: 'application/json',
                'Content-Type': 'application/json',
                'X-XSRF-TOKEN': getXsrfToken(),
            },
            body: JSON.stringify({ user_id: userId }),
        });
        if (!response.ok) return;

        const conversation = (await response.json()) as Conversation;
        mergePresenceFromUsers([conversation.participant_one, conversation.participant_two]);
        setConversations((current) =>
            current.some((existing) => existing.id === conversation.id) ? current : [conversation, ...current],
        );
        setSelectedId(conversation.id);
        setShowNewChat(false);
        setUserSearch('');
        setDiscoverUsers([]);
    }

    async function openNewChat() {
        setShowNewChat(true);
        setUserSearch('');
        try {
            const response = await fetch('/api/users', {
                headers: { Accept: 'application/json' },
                credentials: 'same-origin',
            });
            if (!response.ok) throw new Error('Unable to load users');
            const items = (await response.json()) as DiscoverUser[];
            setDiscoverUsers(items);
            mergePresenceFromUsers(items);
        } catch {
            setDiscoverUsers([]);
        }
    }

    function presenceFor(target: { id: number; is_online: boolean; last_seen_at: string | null }): PresenceInfo {
        return (
            presenceMap[target.id] ?? {
                is_online: target.is_online,
                last_seen_at: target.last_seen_at,
            }
        );
    }

    const filtered = conversations.filter((conversation) => {
        const participant = otherParticipant(conversation, user.id);
        const query = search.toLowerCase();
        return participant.name.toLowerCase().includes(query) || participant.email.toLowerCase().includes(query);
    });

    const selected = conversations.find((conversation) => conversation.id === selectedId) ?? null;
    const selectedParticipant = selected ? otherParticipant(selected, user.id) : null;
    const isReconnecting = connectionStatus === 'reconnecting' || connectionStatus === 'failed';

    return (
        <main className="h-dvh overflow-hidden bg-slate-100 text-slate-900">
            <div className="mx-auto flex h-full max-w-[1600px] bg-white md:p-4">
                <aside
                    className={`${selectedId === null ? 'flex' : 'hidden'} h-full w-full shrink-0 border-r border-slate-200 bg-white md:flex md:w-[350px] lg:w-[390px]`}
                >
                    <div className="flex h-full w-full flex-col">
                        <header className="flex h-16 items-center justify-between border-b border-slate-200 px-4">
                            <div className="flex min-w-0 items-center gap-3">
                                <div className="relative flex size-10 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-sm font-bold text-white">
                                    {initials(user.name)}
                                    <PresenceDot online={connectionStatus === 'connected'} />
                                </div>
                                <div className="min-w-0">
                                    <p className="truncate text-sm font-semibold">{user.name}</p>
                                    <p className="truncate text-xs text-slate-500">{user.email}</p>
                                </div>
                            </div>
                            <div className="flex items-center gap-1">
                                <button
                                    type="button"
                                    onClick={openNewChat}
                                    className="rounded px-2 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                                >
                                    New chat
                                </button>
                                <button
                                    type="button"
                                    onClick={handleLogout}
                                    className="rounded px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100"
                                >
                                    Logout
                                </button>
                            </div>
                        </header>

                        {isReconnecting && (
                            <div className="border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-xs font-medium text-amber-800">
                                Connection lost. Reconnecting...
                            </div>
                        )}

                        <div className="p-3">
                            <input
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                                placeholder="Search conversations"
                                className="h-10 w-full rounded-lg bg-slate-100 px-4 text-sm outline-none focus:ring-2 focus:ring-emerald-500/20"
                            />
                        </div>

                        <div className="flex-1 overflow-y-auto">
                            {loadingConversations ? (
                                <p className="px-4 py-6 text-sm text-slate-500">Loading conversations...</p>
                            ) : filtered.length === 0 ? (
                                <div className="px-6 py-10 text-center">
                                    <p className="text-sm font-medium">No conversations</p>
                                    <p className="mt-1 text-xs text-slate-500">Your private chats will appear here.</p>
                                </div>
                            ) : (
                                filtered.map((conversation) => {
                                    const participant = otherParticipant(conversation, user.id);
                                    const presence = presenceFor(participant);
                                    const unreadCount = conversation.unread_count ?? 0;
                                    return (
                                        <button
                                            type="button"
                                            key={conversation.id}
                                            onClick={() => openConversation(conversation.id)}
                                            className={`flex w-full items-center gap-3 border-b border-slate-100 px-4 py-3 text-left hover:bg-slate-50 ${selectedId === conversation.id ? 'bg-emerald-50' : ''}`}
                                        >
                                            <div className="relative flex size-11 shrink-0 items-center justify-center rounded-full bg-slate-200 text-sm font-bold text-slate-700">
                                                {initials(participant.name)}
                                                <PresenceDot online={presence.is_online} />
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <p className="truncate text-sm font-semibold">{participant.name}</p>
                                                <p
                                                    className={`truncate text-xs ${presence.is_online ? 'font-medium text-emerald-600' : 'text-slate-500'}`}
                                                >
                                                    {presence.is_online
                                                        ? 'Online'
                                                        : formatLastSeen(presence.last_seen_at)}
                                                </p>
                                            </div>
                                            {unreadCount > 0 && (
                                                <span
                                                    aria-label={`${unreadCount} unread messages`}
                                                    className="inline-flex min-w-6 shrink-0 items-center justify-center rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-semibold text-white"
                                                >
                                                    {unreadCount}
                                                </span>
                                            )}
                                        </button>
                                    );
                                })
                            )}
                        </div>
                    </div>
                </aside>

                <section
                    className={`${selectedId === null ? 'hidden' : 'flex'} min-w-0 flex-1 flex-col bg-[#efeae2] md:flex`}
                >
                    {selected && selectedParticipant ? (
                        <ConversationPanel
                            key={selected.id}
                            user={user}
                            conversation={selected}
                            participant={selectedParticipant}
                            participantPresence={presenceFor(selectedParticipant)}
                            connectionStatus={connectionStatus}
                            socketId={socketId}
                            onBack={() => setSelectedId(null)}
                            onMarkRead={markConversationRead}
                        />
                    ) : (
                        <div className="hidden h-full items-center justify-center p-8 md:flex">
                            <div className="max-w-sm text-center">
                                <h2 className="text-xl font-semibold">ChatGo</h2>
                                <p className="mt-2 text-sm text-slate-500">Select a conversation to start chatting.</p>
                            </div>
                        </div>
                    )}
                </section>

                {showNewChat && (
                    <aside className="fixed inset-0 z-50 flex items-center justify-center bg-black/30">
                        <div className="w-full max-w-md rounded-lg bg-white p-4 shadow-lg">
                            <header className="flex items-center justify-between">
                                <h2 className="text-lg font-semibold">New Chat</h2>
                                <button
                                    type="button"
                                    onClick={() => setShowNewChat(false)}
                                    className="rounded-full p-2 text-slate-600 hover:bg-slate-100"
                                    aria-label="Close"
                                >
                                    ×
                                </button>
                            </header>

                            <div className="mt-4">
                                <input
                                    value={userSearch}
                                    onChange={(event) => searchUsers(event.target.value)}
                                    placeholder="Search users"
                                    className="h-10 w-full rounded-lg bg-slate-100 px-4 text-sm outline-none focus:ring-2 focus:ring-emerald-500/20"
                                />
                            </div>

                            <div className="mt-2 max-h-[400px] overflow-y-auto">
                                {discoverUsers.length === 0 ? (
                                    <p className="px-4 py-6 text-center text-sm text-slate-500">No users found</p>
                                ) : (
                                    discoverUsers.map((discoverUser) => {
                                        const presence = presenceFor(discoverUser);
                                        return (
                                            <button
                                                type="button"
                                                key={discoverUser.id}
                                                onClick={() => startConversation(discoverUser.id)}
                                                className="flex w-full items-center gap-3 rounded-lg p-3 text-left hover:bg-slate-50"
                                            >
                                                <div className="relative flex size-10 shrink-0 items-center justify-center rounded-full bg-slate-200 text-sm font-bold text-slate-700">
                                                    {initials(discoverUser.name)}
                                                    <PresenceDot online={presence.is_online} />
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <p className="truncate text-sm font-semibold">
                                                            {discoverUser.name}
                                                        </p>
                                                        <span
                                                            className={`shrink-0 text-[11px] ${presence.is_online ? 'font-medium text-emerald-600' : 'text-slate-400'}`}
                                                        >
                                                            {presence.is_online
                                                                ? 'Online'
                                                                : formatLastSeen(presence.last_seen_at)}
                                                        </span>
                                                    </div>
                                                    <p className="truncate text-xs text-slate-500">
                                                        {discoverUser.email}
                                                    </p>
                                                </div>
                                            </button>
                                        );
                                    })
                                )}
                            </div>
                        </div>
                    </aside>
                )}
            </div>
        </main>
    );
}
