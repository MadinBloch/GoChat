import { useConnectionStatus, useEcho, useEchoPresence, useSocketId } from '@laravel/echo-react';
import { router } from '@inertiajs/react';
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { DeleteMessageModal, MessageActionsMenu, MessageInlineEditor } from '@/components/MessageActions';
import { MessageReactionsBar, QUICK_REACTION_EMOJIS, ReactionPickerPopover } from '@/components/MessageReactions';
import {
    BroadcastChatMessage,
    ChatMessage,
    ChatParticipant,
    MessageReplyQuote,
    ReactionSummary,
    ReplyComposerBar,
    applyDeletedForEveryoneMessage,
    applyMessageReactions,
    applyUpdatedMessage,
    buildMessagePayload,
    isMessageDeleted,
    isMessageEdited,
    myReactionForMessage,
    normalizeBroadcastMessage,
    removeDeletedMessage,
} from '@/components/MessageReply';

interface Props {
    user: { id: number; name: string; email: string };
}

type Participant = ChatParticipant;
type Message = ChatMessage;
type BroadcastMessage = BroadcastChatMessage;

interface LastMessage {
    id: number;
    sender_id: number;
    content: string;
    deleted_at: string | null;
    created_at: string;
}

interface Conversation {
    id: number;
    participant_one: Participant;
    participant_two: Participant;
    unread_count: number;
    last_message?: LastMessage | null;
    updated_at: string;
}

interface BroadcastReactionsUpdated {
    message_id: number;
    conversation_id: number;
    reactions: ReactionSummary[];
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

function dateDayKey(value: string) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function formatDateDivider(value: string) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const diffDays = Math.round((today.getTime() - target.getTime()) / 86_400_000);
    if (diffDays === 0) return 'Today';
    if (diffDays === 1) return 'Yesterday';
    return new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
        ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
    }).format(date);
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

async function extractErrorMessage(response: Response, fallback: string) {
    try {
        const body = (await response.json()) as {
            message?: string;
            errors?: Record<string, string[]>;
        };
        const firstFieldError = body.errors ? Object.values(body.errors)[0]?.[0] : undefined;
        return firstFieldError || body.message || fallback;
    } catch {
        return fallback;
    }
}

function BrandMark({ size = 'md' }: { size?: 'sm' | 'md' }) {
    const boxClass = size === 'sm' ? 'size-8 rounded-xl' : 'size-11 rounded-2xl';
    const iconClass = size === 'sm' ? 'size-4' : 'size-6';
    return (
        <span
            className={`flex shrink-0 items-center justify-center bg-blue-600 text-white shadow-sm shadow-blue-600/20 ${boxClass}`}
        >
            <svg viewBox="0 0 24 24" fill="none" className={iconClass} aria-hidden="true">
                <path
                    d="M5 6.75A2.75 2.75 0 0 1 7.75 4h8.5A2.75 2.75 0 0 1 19 6.75v5.5A2.75 2.75 0 0 1 16.25 15H11l-4.5 4v-4.3A2.75 2.75 0 0 1 5 12.5v-5.75Z"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinejoin="round"
                />
                <path d="M9 8.5h6M9 11.5h3.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
        </span>
    );
}

function PresenceDot({ online }: { online: boolean }) {
    return (
        <span
            aria-label={online ? 'Online' : 'Offline'}
            title={online ? 'Online' : 'Offline'}
            className={`absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-white ${
                online ? 'bg-emerald-500' : 'bg-slate-300'
            }`}
        />
    );
}

function ReceiptStatus({ message }: { message: Message }) {
    if (message.seen_at !== null) {
        const seenLabel = formatSeenTime(message.seen_at);
        return (
            <span className="inline-flex items-center text-cyan-200" aria-label={seenLabel} title={seenLabel}>
                <svg viewBox="0 0 20 16" fill="none" className="h-3.5 w-4 shrink-0" aria-hidden="true">
                    <path
                        d="M1.5 8.5L5 12L11.5 4.5"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                    <path
                        d="M7.5 10.5L9.5 12L16.5 4.5"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                </svg>
            </span>
        );
    }

    if (message.delivered_at !== null) {
        return (
            <span className="inline-flex items-center text-blue-100" aria-label="Delivered" title="Delivered">
                <svg viewBox="0 0 20 16" fill="none" className="h-3.5 w-4 shrink-0" aria-hidden="true">
                    <path
                        d="M1.5 8.5L5 12L11.5 4.5"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                    <path
                        d="M7.5 10.5L9.5 12L16.5 4.5"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                </svg>
            </span>
        );
    }

    return (
        <span className="inline-flex items-center text-blue-200/80" aria-label="Sent" title="Sent">
            <svg viewBox="0 0 16 16" fill="none" className="size-3.5 shrink-0" aria-hidden="true">
                <path
                    d="M3 8.5L6.5 12L13 4.5"
                    stroke="currentColor"
                    strokeWidth="1.7"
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
    onSyncConversation: (conversationId: number, lastMessage: LastMessage | null, reload?: boolean) => void;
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
    onSyncConversation,
}: ConversationPanelProps) {
    const [messages, setMessages] = useState<Message[]>([]);
    const [loadingMessages, setLoadingMessages] = useState(true);
    const [messagesError, setMessagesError] = useState<string | null>(null);
    const [draft, setDraft] = useState('');
    const [sending, setSending] = useState(false);
    const [sendError, setSendError] = useState<string | null>(null);
    const [typingName, setTypingName] = useState<string | null>(null);
    const [replyingTo, setReplyingTo] = useState<Message | null>(null);
    const [selectedMessageId, setSelectedMessageId] = useState<number | null>(null);
    const [menuOpenMessageId, setMenuOpenMessageId] = useState<number | null>(null);
    const [reactionPickerMessageId, setReactionPickerMessageId] = useState<number | null>(null);
    const [showComposerEmojis, setShowComposerEmojis] = useState(false);
    const [showScrollToBottom, setShowScrollToBottom] = useState(false);
    const [highlightedMessageId, setHighlightedMessageId] = useState<number | null>(null);
    const [unavailableNotice, setUnavailableNotice] = useState<string | null>(null);

    const [editingMessageId, setEditingMessageId] = useState<number | null>(null);
    const [editingDraft, setEditingDraft] = useState('');
    const [savingEdit, setSavingEdit] = useState(false);
    const [editError, setEditError] = useState<string | null>(null);

    const [deletingState, setDeletingState] = useState<{ message: Message; mode: 'me' | 'everyone' } | null>(null);
    const [deletingMode, setDeletingMode] = useState<'me' | 'everyone' | null>(null);
    const [deleteError, setDeleteError] = useState<string | null>(null);

    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const endRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const messageRefs = useRef<Map<number, HTMLDivElement>>(new Map());
    const highlightTimerRef = useRef<number | null>(null);
    const unavailableTimerRef = useRef<number | null>(null);
    const messagesRef = useRef<Message[]>([]);
    const prevMessageCountRef = useRef(0);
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

    const showUnavailableNotice = useCallback((notice: string) => {
        setUnavailableNotice(notice);
        if (unavailableTimerRef.current !== null) {
            window.clearTimeout(unavailableTimerRef.current);
        }
        unavailableTimerRef.current = window.setTimeout(() => {
            unavailableTimerRef.current = null;
            setUnavailableNotice(null);
        }, 3000);
    }, []);

    const loadMessages = useCallback(
        async (showLoading: boolean) => {
            if (showLoading) {
                setLoadingMessages(true);
                setMessagesError(null);
            }
            try {
                const response = await fetch(`/api/conversations/${conversation.id}/messages?page=1`, {
                    headers: { Accept: 'application/json' },
                    credentials: 'same-origin',
                });
                if (!response.ok) throw new Error('Unable to load messages');
                const page = (await response.json()) as MessagePage;
                setMessages(page.data ?? []);
                setMessagesError(null);
            } catch {
                if (showLoading) {
                    setMessages([]);
                    setMessagesError('Unable to load messages. Please try again.');
                }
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
            onSyncConversation(conversation.id, {
                id: incoming.id,
                sender_id: incoming.sender.id,
                content: incoming.content,
                deleted_at: incoming.deleted_at ?? null,
                created_at: incoming.created_at,
            });
        },
        [conversation.id, onSyncConversation, user.id],
    );

    useEcho<BroadcastMessage>(
        `conversations.${conversation.id}`,
        '.message.updated',
        (incoming) => {
            if (incoming.conversation_id !== conversation.id) return;
            const normalized = normalizeBroadcastMessage(incoming);
            setMessages((current) => applyUpdatedMessage(current, normalized));
            onSyncConversation(conversation.id, {
                id: incoming.id,
                sender_id: incoming.sender.id,
                content: incoming.content,
                deleted_at: incoming.deleted_at ?? null,
                created_at: incoming.created_at,
            });
        },
        [conversation.id, onSyncConversation],
    );

    useEcho<BroadcastMessage>(
        `conversations.${conversation.id}`,
        '.message.deleted',
        (incoming) => {
            if (incoming.conversation_id !== conversation.id) return;
            const deletedMessage = normalizeBroadcastMessage(incoming);
            setMessages((current) => applyDeletedForEveryoneMessage(current, deletedMessage));
            onSyncConversation(conversation.id, {
                id: incoming.id,
                sender_id: incoming.sender.id,
                content: '',
                deleted_at: deletedMessage.deleted_at ?? new Date().toISOString(),
                created_at: incoming.created_at,
            });
            setReplyingTo((current) => {
                if (current?.id === incoming.id) {
                    showUnavailableNotice('The message you were replying to was deleted.');
                    return null;
                }
                return current;
            });
            setEditingMessageId((current) => {
                if (current === incoming.id) {
                    showUnavailableNotice('This message was deleted.');
                    return null;
                }
                return current;
            });
            setSelectedMessageId((current) => (current === incoming.id ? null : current));
            setMenuOpenMessageId((current) => (current === incoming.id ? null : current));
            setReactionPickerMessageId((current) => (current === incoming.id ? null : current));
            setDeletingState((current) =>
                current?.message.id === incoming.id
                    ? {
                          message: { ...current.message, content: '', deleted_at: deletedMessage.deleted_at },
                          mode: 'me',
                      }
                    : current,
            );
        },
        [conversation.id, onSyncConversation, showUnavailableNotice],
    );

    useEcho<BroadcastReactionsUpdated>(
        `conversations.${conversation.id}`,
        '.message.reactions.updated',
        (incoming) => {
            if (incoming.conversation_id !== conversation.id) return;
            setMessages((current) => applyMessageReactions(current, incoming.message_id, incoming.reactions ?? []));
        },
        [conversation.id],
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
        const grew = messages.length > prevMessageCountRef.current;
        prevMessageCountRef.current = messages.length;
        if (grew || typingName) {
            endRef.current?.scrollIntoView({ behavior: 'smooth' });
        }
    }, [messages.length, typingName]);

    function handleDraftChange(value: string) {
        setDraft(value);
        if (sendError) setSendError(null);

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
        setMenuOpenMessageId(null);
        setReactionPickerMessageId(null);
        inputRef.current?.focus();
    }

    function startEdit(message: Message) {
        if (message.sender.id !== user.id || isMessageDeleted(message)) return;
        setEditingMessageId(message.id);
        setEditingDraft(message.content);
        setEditError(null);
        setSelectedMessageId(null);
        setMenuOpenMessageId(null);
        setReactionPickerMessageId(null);
    }

    function cancelEdit() {
        setEditingMessageId(null);
        setEditingDraft('');
        setEditError(null);
    }

    function startDelete(message: Message, mode: 'me' | 'everyone') {
        setDeletingState({ message, mode });
        setDeleteError(null);
        setSelectedMessageId(null);
        setMenuOpenMessageId(null);
        setReactionPickerMessageId(null);
    }

    function cancelDelete() {
        if (deletingMode !== null) return;
        setDeletingState(null);
        setDeleteError(null);
    }

    async function toggleReaction(messageId: number, emoji: string) {
        setReactionPickerMessageId(null);
        setMenuOpenMessageId(null);
        setSelectedMessageId(null);

        try {
            const response = await fetch(`/api/conversations/${conversation.id}/messages/${messageId}/reactions`, {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    'X-XSRF-TOKEN': getXsrfToken(),
                    ...(socketId ? { 'X-Socket-ID': socketId } : {}),
                },
                body: JSON.stringify({ emoji }),
            });
            if (!response.ok) {
                showUnavailableNotice(await extractErrorMessage(response, 'Unable to update reaction.'));
                return;
            }
            const data = (await response.json()) as { message_id: number; reactions: ReactionSummary[] };
            setMessages((current) => applyMessageReactions(current, data.message_id, data.reactions ?? []));
        } catch {
            showUnavailableNotice('Network error while updating reaction.');
        }
    }

    async function confirmDeleteForMe() {
        if (!deletingState || deletingMode !== null) return;

        const targetId = deletingState.message.id;
        setDeletingMode('me');
        setDeleteError(null);
        try {
            const response = await fetch(`/api/conversations/${conversation.id}/messages/${targetId}/deletions`, {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    Accept: 'application/json',
                    'X-XSRF-TOKEN': getXsrfToken(),
                    ...(socketId ? { 'X-Socket-ID': socketId } : {}),
                },
            });

            if (!response.ok) {
                setDeleteError(await extractErrorMessage(response, 'Unable to delete message.'));
                return;
            }

            setMessages((current) => removeDeletedMessage(current, targetId));
            setReplyingTo((current) => (current?.id === targetId ? null : current));
            setEditingMessageId((current) => (current === targetId ? null : current));
            setDeletingState(null);
            onSyncConversation(conversation.id, null, true);
        } catch {
            setDeleteError('Network error while deleting message. Please try again.');
        } finally {
            setDeletingMode(null);
        }
    }

    async function confirmDeleteForEveryone() {
        if (!deletingState || deletingMode !== null || deletingState.message.sender.id !== user.id) return;

        const targetId = deletingState.message.id;
        setDeletingMode('everyone');
        setDeleteError(null);
        try {
            const response = await fetch(`/api/conversations/${conversation.id}/messages/${targetId}`, {
                method: 'DELETE',
                credentials: 'same-origin',
                headers: {
                    Accept: 'application/json',
                    'X-XSRF-TOKEN': getXsrfToken(),
                    ...(socketId ? { 'X-Socket-ID': socketId } : {}),
                },
            });

            if (!response.ok) {
                setDeleteError(await extractErrorMessage(response, 'Unable to delete message for everyone.'));
                return;
            }

            const updated = (await response.json()) as Message;
            setMessages((current) => applyDeletedForEveryoneMessage(current, updated));
            onSyncConversation(conversation.id, {
                id: updated.id,
                sender_id: updated.sender.id,
                content: '',
                deleted_at: updated.deleted_at ?? new Date().toISOString(),
                created_at: updated.created_at,
            });
            setReplyingTo((current) => (current?.id === targetId ? null : current));
            setEditingMessageId((current) => (current === targetId ? null : current));
            setDeletingState(null);
        } catch {
            setDeleteError('Network error while deleting message. Please try again.');
        } finally {
            setDeletingMode(null);
        }
    }

    async function saveEdit() {
        if (editingMessageId === null || !editingDraft.trim() || savingEdit) return;

        setSavingEdit(true);
        setEditError(null);
        try {
            const response = await fetch(`/api/conversations/${conversation.id}/messages/${editingMessageId}`, {
                method: 'PATCH',
                credentials: 'same-origin',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    'X-XSRF-TOKEN': getXsrfToken(),
                    ...(socketId ? { 'X-Socket-ID': socketId } : {}),
                },
                body: JSON.stringify({ content: editingDraft }),
            });

            if (!response.ok) {
                const errorText = await extractErrorMessage(response, 'Unable to update message.');
                setEditError(errorText);
                return;
            }

            const updated = (await response.json()) as Message;
            setMessages((current) => applyUpdatedMessage(current, updated));
            onSyncConversation(conversation.id, {
                id: updated.id,
                sender_id: updated.sender.id,
                content: updated.content,
                deleted_at: updated.deleted_at ?? null,
                created_at: updated.created_at,
            });
            setEditingMessageId(null);
            setEditingDraft('');
        } catch {
            setEditError('Network error while saving changes. Please try again.');
        } finally {
            setSavingEdit(false);
        }
    }

    function toggleSelectedMessage(messageId: number) {
        if (editingMessageId === messageId) return;
        setReactionPickerMessageId(null);
        setSelectedMessageId((current) => (current === messageId ? null : messageId));
    }

    function handleMessagesScroll() {
        const container = scrollContainerRef.current;
        if (!container) return;
        const distanceFromBottom = container.scrollHeight - container.scrollTop - container.clientHeight;
        setShowScrollToBottom(distanceFromBottom > 180);
    }

    function scrollToBottom() {
        endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }

    function scrollToMessage(messageId: number) {
        const target = messageRefs.current.get(messageId);
        if (!target) {
            showUnavailableNotice('Original message is unavailable.');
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
        setSendError(null);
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
            if (!response.ok) {
                setSendError(await extractErrorMessage(response, 'Unable to send message. Please try again.'));
                return;
            }
            const message = (await response.json()) as Message;
            setMessages((current) =>
                current.some((existing) => existing.id === message.id) ? current : [...current, message],
            );
            onSyncConversation(conversation.id, {
                id: message.id,
                sender_id: message.sender.id,
                content: message.content,
                deleted_at: message.deleted_at ?? null,
                created_at: message.created_at,
            });
            setDraft('');
            setReplyingTo(null);
            setSelectedMessageId(null);
            setShowComposerEmojis(false);
        } catch {
            setSendError('Network error while sending message. Please try again.');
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
            <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-slate-200/80 bg-white px-3 sm:px-5">
                <div className="flex min-w-0 items-center gap-3">
                    <button
                        type="button"
                        onClick={onBack}
                        className="flex size-9 shrink-0 items-center justify-center rounded-full text-slate-600 transition hover:bg-blue-50 hover:text-blue-700 md:hidden"
                        aria-label="Back to conversations"
                    >
                        <svg viewBox="0 0 20 20" fill="none" className="size-5" aria-hidden="true">
                            <path
                                d="M12.5 5L7.5 10L12.5 15"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                        </svg>
                    </button>
                    <div className="relative flex size-10 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-bold text-blue-700 ring-1 ring-blue-200/60">
                        {initials(participant.name)}
                        <PresenceDot online={participantPresence.is_online} />
                    </div>
                    <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">{participant.name}</p>
                        <p className="truncate text-xs">
                            {typingName ? (
                                <span className="font-medium text-blue-600">{typingName} is typing...</span>
                            ) : participantPresence.is_online ? (
                                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-600">
                                    <span className="size-1.5 rounded-full bg-emerald-500" />
                                    Online
                                </span>
                            ) : (
                                <span className="text-slate-500">
                                    {formatLastSeen(participantPresence.last_seen_at)}
                                </span>
                            )}
                        </p>
                    </div>
                </div>
                <span className="hidden rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700 sm:inline-flex">
                    Private chat
                </span>
            </header>

            <div
                ref={scrollContainerRef}
                onScroll={handleMessagesScroll}
                onClick={() => {
                    if (reactionPickerMessageId !== null) setReactionPickerMessageId(null);
                    if (menuOpenMessageId !== null) setMenuOpenMessageId(null);
                    if (showComposerEmojis) setShowComposerEmojis(false);
                }}
                className="relative flex-1 overflow-y-auto bg-slate-50 px-3 py-4 sm:px-6"
            >
                {loadingMessages ? (
                    <div className="mx-auto flex max-w-3xl flex-col gap-3 py-4" aria-label="Loading messages">
                        <div className="h-12 w-56 self-start rounded-2xl rounded-tl-sm bg-white shadow-xs" />
                        <div className="h-12 w-64 self-end rounded-2xl rounded-tr-sm bg-blue-100/80" />
                        <div className="h-16 w-72 self-start rounded-2xl rounded-tl-sm bg-white shadow-xs" />
                    </div>
                ) : messagesError ? (
                    <div className="flex h-full items-center justify-center p-4">
                        <div className="max-w-sm rounded-2xl border border-red-200 bg-white p-5 text-center shadow-sm">
                            <p className="text-sm font-semibold text-slate-900">Unable to load messages</p>
                            <p className="mt-1 text-xs text-slate-500">{messagesError}</p>
                            <button
                                type="button"
                                onClick={() => void loadMessages(true)}
                                className="mt-3 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700"
                            >
                                Retry
                            </button>
                        </div>
                    </div>
                ) : messages.length === 0 && !typingName ? (
                    <div className="flex h-full items-center justify-center p-4">
                        <div className="rounded-2xl border border-blue-100 bg-white px-5 py-4 text-center shadow-xs">
                            <p className="text-sm font-medium text-slate-800">No messages yet</p>
                            <p className="mt-1 text-xs text-slate-500">
                                Send a message below to start chatting with {participant.name}.
                            </p>
                        </div>
                    </div>
                ) : (
                    <div className="mx-auto flex max-w-3xl flex-col">
                        {messages.map((message, index) => {
                            const own = message.sender.id === user.id;
                            const showSeenTime = own && message.id === lastSeenOwnMessageId && message.seen_at !== null;
                            const isHighlighted = highlightedMessageId === message.id;
                            const isSelected = selectedMessageId === message.id;
                            const isMenuOpen = menuOpenMessageId === message.id;
                            const deleted = isMessageDeleted(message);
                            const isEditing = !deleted && editingMessageId === message.id;
                            const edited = isMessageEdited(message);
                            const previous = index > 0 ? messages[index - 1] : null;
                            const showDateDivider =
                                !previous || dateDayKey(previous.created_at) !== dateDayKey(message.created_at);
                            const sameSenderAsPrev =
                                previous !== null && !showDateDivider && previous.sender.id === message.sender.id;
                            const reactions = message.reactions ?? [];
                            const activeReaction = myReactionForMessage(message, user.id);
                            const showPicker = !deleted && reactionPickerMessageId === message.id;

                            return (
                                <div key={message.id} className={index === 0 ? '' : sameSenderAsPrev ? 'mt-1' : 'mt-3'}>
                                    {showDateDivider && (
                                        <div className="my-3 flex justify-center">
                                            <span className="rounded-full border border-slate-200/80 bg-white px-3 py-0.5 text-[11px] font-medium text-slate-500 shadow-2xs">
                                                {formatDateDivider(message.created_at)}
                                            </span>
                                        </div>
                                    )}
                                    <div
                                        ref={(node) => {
                                            if (node) {
                                                messageRefs.current.set(message.id, node);
                                            } else {
                                                messageRefs.current.delete(message.id);
                                            }
                                        }}
                                        className={`group relative flex flex-col ${own ? 'items-end' : 'items-start'}`}
                                    >
                                        <div
                                            className={`relative flex max-w-[85%] items-center gap-1.5 sm:max-w-[70%] ${
                                                own ? 'flex-row-reverse' : 'flex-row'
                                            }`}
                                        >
                                            {showPicker && (
                                                <ReactionPickerPopover
                                                    activeEmoji={activeReaction}
                                                    own={own}
                                                    onSelect={(emoji) => void toggleReaction(message.id, emoji)}
                                                    onClose={() => setReactionPickerMessageId(null)}
                                                />
                                            )}
                                            <div
                                                onClick={() => toggleSelectedMessage(message.id)}
                                                className={`min-w-0 rounded-2xl px-3.5 py-2 transition-colors ${
                                                    isEditing ? '' : 'cursor-pointer'
                                                } ${
                                                    own
                                                        ? 'rounded-tr-sm bg-blue-600 text-white shadow-xs'
                                                        : 'rounded-tl-sm border border-slate-200/90 bg-white text-slate-900 shadow-2xs'
                                                } ${
                                                    isHighlighted
                                                        ? 'ring-2 ring-blue-500 ring-offset-2 ring-offset-slate-50'
                                                        : isSelected
                                                          ? 'ring-2 ring-blue-400/70'
                                                          : ''
                                                }`}
                                            >
                                                {!deleted && (
                                                    <MessageReplyQuote
                                                        message={message}
                                                        currentUserId={user.id}
                                                        own={own}
                                                        onJump={scrollToMessage}
                                                    />
                                                )}
                                                {deleted ? (
                                                    <p
                                                        className={`flex items-center gap-1.5 text-[13px] italic ${
                                                            own ? 'text-blue-100/90' : 'text-slate-500'
                                                        }`}
                                                    >
                                                        <svg
                                                            viewBox="0 0 20 20"
                                                            fill="none"
                                                            className="size-3.5 shrink-0"
                                                            aria-hidden="true"
                                                        >
                                                            <circle
                                                                cx="10"
                                                                cy="10"
                                                                r="7"
                                                                stroke="currentColor"
                                                                strokeWidth="1.6"
                                                            />
                                                            <path
                                                                d="M5.5 14.5L14.5 5.5"
                                                                stroke="currentColor"
                                                                strokeWidth="1.6"
                                                                strokeLinecap="round"
                                                            />
                                                        </svg>
                                                        <span>This message was deleted</span>
                                                    </p>
                                                ) : isEditing ? (
                                                    <MessageInlineEditor
                                                        draft={editingDraft}
                                                        saving={savingEdit}
                                                        error={editError}
                                                        onChange={setEditingDraft}
                                                        onSave={() => void saveEdit()}
                                                        onCancel={cancelEdit}
                                                    />
                                                ) : (
                                                    <p className="whitespace-pre-wrap break-words text-[14px] leading-relaxed">
                                                        {message.content}
                                                    </p>
                                                )}
                                                <div
                                                    className={`mt-1 flex items-center justify-end gap-1.5 text-[10px] ${
                                                        own ? 'text-blue-100/90' : 'text-slate-400'
                                                    }`}
                                                >
                                                    {edited && (
                                                        <span
                                                            title={
                                                                message.edited_at
                                                                    ? `Edited ${timestamp(message.edited_at)}`
                                                                    : 'Edited'
                                                            }
                                                            className="font-medium italic"
                                                        >
                                                            Edited
                                                        </span>
                                                    )}
                                                    <span>{timestamp(message.created_at)}</span>
                                                    {own && <ReceiptStatus message={message} />}
                                                </div>
                                            </div>
                                            {!isEditing && (
                                                <MessageActionsMenu
                                                    own={own}
                                                    deleted={deleted}
                                                    visible={isSelected || showPicker}
                                                    open={isMenuOpen}
                                                    onToggleOpen={() => {
                                                        setReactionPickerMessageId(null);
                                                        setMenuOpenMessageId((current) =>
                                                            current === message.id ? null : message.id,
                                                        );
                                                    }}
                                                    onClose={() => setMenuOpenMessageId(null)}
                                                    onReact={
                                                        !deleted
                                                            ? () =>
                                                                  setReactionPickerMessageId((current) =>
                                                                      current === message.id ? null : message.id,
                                                                  )
                                                            : undefined
                                                    }
                                                    onReply={() => startReply(message)}
                                                    onEdit={own && !deleted ? () => startEdit(message) : undefined}
                                                    onDeleteForMe={() => startDelete(message, 'me')}
                                                    onDeleteForEveryone={
                                                        own && !deleted
                                                            ? () => startDelete(message, 'everyone')
                                                            : undefined
                                                    }
                                                />
                                            )}
                                        </div>
                                        {!deleted && (
                                            <MessageReactionsBar
                                                reactions={reactions}
                                                currentUserId={user.id}
                                                own={own}
                                                onToggle={(emoji) => void toggleReaction(message.id, emoji)}
                                            />
                                        )}
                                        {showSeenTime && message.seen_at && (
                                            <span className="mt-0.5 px-1 text-[11px] font-medium text-blue-600">
                                                {formatSeenTime(message.seen_at)}
                                            </span>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                        {typingName && (
                            <div className="flex justify-start">
                                <div className="inline-flex items-center gap-2 rounded-2xl rounded-tl-sm border border-blue-100 bg-white px-3.5 py-2 text-xs font-medium text-blue-700 shadow-xs">
                                    <span>{typingName} is typing...</span>
                                    <span className="inline-flex gap-1" aria-hidden="true">
                                        <span className="size-1.5 rounded-full bg-blue-500/80" />
                                        <span className="size-1.5 rounded-full bg-blue-500/60" />
                                        <span className="size-1.5 rounded-full bg-blue-500/40" />
                                    </span>
                                </div>
                            </div>
                        )}
                        <div ref={endRef} />
                    </div>
                )}
                {showScrollToBottom && (
                    <div className="sticky bottom-2 flex justify-end pr-1">
                        <button
                            type="button"
                            onClick={scrollToBottom}
                            aria-label="Scroll to latest messages"
                            title="Jump to latest"
                            className="flex size-9 items-center justify-center rounded-full border border-blue-200 bg-white text-blue-600 shadow-md transition hover:bg-blue-50"
                        >
                            <svg viewBox="0 0 20 20" fill="none" className="size-4" aria-hidden="true">
                                <path
                                    d="M10 4v12m-5-5 5 5 5-5"
                                    stroke="currentColor"
                                    strokeWidth="1.8"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                />
                            </svg>
                        </button>
                    </div>
                )}
            </div>

            <div className="relative shrink-0 border-t border-slate-200/80 bg-white">
                {showComposerEmojis && (
                    <div
                        role="listbox"
                        aria-label="Insert emoji"
                        className="flex flex-wrap items-center gap-1 border-b border-slate-100 bg-slate-50/90 px-4 py-2"
                    >
                        {QUICK_REACTION_EMOJIS.map((emoji) => (
                            <button
                                key={emoji}
                                type="button"
                                onClick={() => {
                                    handleDraftChange(`${draft}${emoji}`);
                                    inputRef.current?.focus();
                                }}
                                aria-label={`Insert ${emoji}`}
                                className="flex size-8 items-center justify-center rounded-lg text-base transition hover:bg-blue-100/70"
                            >
                                {emoji}
                            </button>
                        ))}
                    </div>
                )}
                {unavailableNotice && (
                    <div
                        role="status"
                        className="border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-xs font-medium text-amber-800"
                    >
                        {unavailableNotice}
                    </div>
                )}
                {sendError && (
                    <div
                        role="alert"
                        className="flex items-center justify-between gap-2 border-b border-red-200 bg-red-50 px-4 py-1.5 text-xs font-medium text-red-700"
                    >
                        <span>{sendError}</span>
                        <button
                            type="button"
                            onClick={() => setSendError(null)}
                            aria-label="Dismiss error"
                            className="rounded px-1.5 py-0.5 text-red-700 hover:bg-red-100"
                        >
                            ×
                        </button>
                    </div>
                )}
                {replyingTo && (
                    <ReplyComposerBar
                        replyingTo={replyingTo}
                        currentUserId={user.id}
                        onCancel={() => setReplyingTo(null)}
                    />
                )}
                <form onSubmit={sendMessage} className="flex items-center gap-2 p-3 sm:px-4">
                    <button
                        type="button"
                        onClick={() => setShowComposerEmojis((current) => !current)}
                        aria-label="Toggle emoji picker"
                        aria-expanded={showComposerEmojis}
                        title="Insert emoji"
                        className={`flex size-10 shrink-0 items-center justify-center rounded-xl border transition ${
                            showComposerEmojis
                                ? 'border-blue-300 bg-blue-50 text-blue-600'
                                : 'border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100 hover:text-slate-700'
                        }`}
                    >
                        <svg viewBox="0 0 20 20" fill="none" className="size-5" aria-hidden="true">
                            <circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.6" />
                            <circle cx="7.75" cy="8.75" r="0.85" fill="currentColor" />
                            <circle cx="12.25" cy="8.75" r="0.85" fill="currentColor" />
                            <path
                                d="M7.25 11.75C7.9 13 8.85 13.5 10 13.5C11.15 13.5 12.1 13 12.75 11.75"
                                stroke="currentColor"
                                strokeWidth="1.5"
                                strokeLinecap="round"
                            />
                        </svg>
                    </button>
                    <input
                        ref={inputRef}
                        value={draft}
                        onChange={(event) => handleDraftChange(event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key === 'Escape') {
                                if (replyingTo) setReplyingTo(null);
                                if (selectedMessageId !== null) setSelectedMessageId(null);
                                if (menuOpenMessageId !== null) setMenuOpenMessageId(null);
                                if (reactionPickerMessageId !== null) setReactionPickerMessageId(null);
                                if (showComposerEmojis) setShowComposerEmojis(false);
                            }
                        }}
                        placeholder={replyingTo ? 'Type a reply...' : 'Write a message...'}
                        aria-label="Message input"
                        className="h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15"
                    />
                    <button
                        type="submit"
                        disabled={sending || !draft.trim()}
                        className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-45"
                    >
                        <span>{sending ? 'Sending...' : 'Send'}</span>
                        <svg viewBox="0 0 20 20" fill="none" className="size-4" aria-hidden="true">
                            <path
                                d="M4 10h12m-5-5 5 5-5 5"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                        </svg>
                    </button>
                </form>
            </div>
            {deletingState && (
                <DeleteMessageModal
                    mode={deletingState.mode}
                    own={deletingState.message.sender.id === user.id}
                    alreadyDeletedForEveryone={isMessageDeleted(deletingState.message)}
                    messageContent={deletingState.message.content}
                    deletingMode={deletingMode}
                    error={deleteError}
                    onDeleteForMe={() => void confirmDeleteForMe()}
                    onDeleteForEveryone={
                        deletingState.message.sender.id === user.id && !isMessageDeleted(deletingState.message)
                            ? () => void confirmDeleteForEveryone()
                            : undefined
                    }
                    onCancel={cancelDelete}
                />
            )}
        </>
    );
}

export default function Dashboard({ user }: Props) {
    const [conversations, setConversations] = useState<Conversation[]>([]);
    const [selectedId, setSelectedId] = useState<number | null>(null);
    const [search, setSearch] = useState('');
    const [loadingConversations, setLoadingConversations] = useState(true);
    const [conversationsError, setConversationsError] = useState<string | null>(null);
    const [showNewChat, setShowNewChat] = useState(false);
    const [userSearch, setUserSearch] = useState('');
    const [discoverUsers, setDiscoverUsers] = useState<DiscoverUser[]>([]);
    const [loadingUsers, setLoadingUsers] = useState(false);
    const [usersError, setUsersError] = useState<string | null>(null);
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
        setConversationsError(null);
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
            setConversationsError('Unable to load conversations.');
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
                void loadConversations();
                return;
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

    const syncConversationLastMessage = useCallback(
        (conversationId: number, lastMessage: LastMessage | null, reload = false) => {
            if (reload) {
                void loadConversations();
                return;
            }
            if (!lastMessage) return;

            setConversations((current) => {
                const updated = current.map((conversation) => {
                    if (conversation.id !== conversationId) return conversation;
                    if (conversation.last_message && conversation.last_message.id > lastMessage.id) {
                        return conversation;
                    }
                    return {
                        ...conversation,
                        last_message: lastMessage,
                        updated_at: lastMessage.created_at,
                    };
                });

                return [...updated].sort((a, b) => {
                    const ta = new Date(a.last_message?.created_at ?? a.updated_at).getTime();
                    const tb = new Date(b.last_message?.created_at ?? b.updated_at).getTime();
                    if (ta !== tb) return tb - ta;
                    return b.id - a.id;
                });
            });
        },
        [loadConversations],
    );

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

    async function fetchDiscoverUsers(query: string) {
        setLoadingUsers(true);
        setUsersError(null);
        try {
            const url = query ? `/api/users?q=${encodeURIComponent(query)}` : '/api/users';
            const response = await fetch(url, {
                headers: { Accept: 'application/json' },
                credentials: 'same-origin',
            });
            if (!response.ok) throw new Error('Unable to load users');
            const items = (await response.json()) as DiscoverUser[];
            setDiscoverUsers(items);
            mergePresenceFromUsers(items);
        } catch {
            setDiscoverUsers([]);
            setUsersError('Unable to load users. Please try again.');
        } finally {
            setLoadingUsers(false);
        }
    }

    async function searchUsers(query: string) {
        setUserSearch(query);
        if (!showNewChat) return;
        await fetchDiscoverUsers(query);
    }

    async function startConversation(userId: number) {
        setUsersError(null);
        try {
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
            if (!response.ok) {
                setUsersError(await extractErrorMessage(response, 'Unable to start conversation.'));
                return;
            }

            const conversation = (await response.json()) as Conversation;
            mergePresenceFromUsers([conversation.participant_one, conversation.participant_two]);
            setConversations((current) =>
                current.some((existing) => existing.id === conversation.id) ? current : [conversation, ...current],
            );
            setSelectedId(conversation.id);
            setShowNewChat(false);
            setUserSearch('');
            setDiscoverUsers([]);
        } catch {
            setUsersError('Network error while starting conversation.');
        }
    }

    async function openNewChat() {
        setShowNewChat(true);
        setUserSearch('');
        await fetchDiscoverUsers('');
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
        const query = search.trim().toLowerCase();
        if (!query) return true;
        return participant.name.toLowerCase().includes(query) || participant.email.toLowerCase().includes(query);
    });

    const selected = conversations.find((conversation) => conversation.id === selectedId) ?? null;
    const selectedParticipant = selected ? otherParticipant(selected, user.id) : null;
    const isReconnecting = connectionStatus === 'reconnecting' || connectionStatus === 'failed';

    return (
        <main className="h-dvh overflow-hidden bg-slate-100 text-slate-900 md:p-3 lg:p-4">
            <div className="mx-auto flex h-full max-w-[1440px] overflow-hidden bg-white md:rounded-2xl md:border md:border-slate-200/80 md:shadow-xl md:shadow-blue-950/5">
                <aside
                    className={`${
                        selectedId === null ? 'flex' : 'hidden'
                    } h-full w-full shrink-0 border-r border-slate-200/80 bg-white md:flex md:w-[340px] lg:w-[380px]`}
                >
                    <div className="flex h-full w-full flex-col">
                        <header className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 px-4">
                            <div className="flex min-w-0 items-center gap-3">
                                <div className="relative flex size-10 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-bold text-white shadow-xs">
                                    {initials(user.name)}
                                    <PresenceDot online={connectionStatus === 'connected'} />
                                </div>
                                <div className="min-w-0">
                                    <p className="truncate text-sm font-semibold text-slate-900">{user.name}</p>
                                    <p className="truncate text-xs text-slate-500">{user.email}</p>
                                </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                    type="button"
                                    onClick={openNewChat}
                                    className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700"
                                >
                                    <span aria-hidden="true">+</span>
                                    <span>New chat</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={handleLogout}
                                    className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                                >
                                    Logout
                                </button>
                            </div>
                        </header>

                        {isReconnecting && (
                            <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-800">
                                Connection lost. Reconnecting...
                            </div>
                        )}

                        <div className="border-b border-slate-100 p-3">
                            <div className="relative">
                                <svg
                                    viewBox="0 0 20 20"
                                    fill="none"
                                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
                                    aria-hidden="true"
                                >
                                    <circle cx="9" cy="9" r="5.5" stroke="currentColor" strokeWidth="1.6" />
                                    <path
                                        d="M13.5 13.5L17 17"
                                        stroke="currentColor"
                                        strokeWidth="1.6"
                                        strokeLinecap="round"
                                    />
                                </svg>
                                <input
                                    value={search}
                                    onChange={(event) => setSearch(event.target.value)}
                                    placeholder="Search conversations"
                                    aria-label="Search conversations"
                                    className="h-10 w-full rounded-xl border border-transparent bg-slate-100 pr-8 pl-9 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15"
                                />
                                {search && (
                                    <button
                                        type="button"
                                        onClick={() => setSearch('')}
                                        aria-label="Clear search"
                                        className="absolute top-1/2 right-2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200 hover:text-slate-600"
                                    >
                                        ×
                                    </button>
                                )}
                            </div>
                        </div>

                        <div className="flex-1 overflow-y-auto">
                            {loadingConversations ? (
                                <div className="space-y-1 p-3" aria-label="Loading conversations">
                                    {[0, 1, 2, 3].map((row) => (
                                        <div key={row} className="flex items-center gap-3 rounded-xl px-2 py-2.5">
                                            <div className="size-11 shrink-0 rounded-full bg-slate-100" />
                                            <div className="min-w-0 flex-1 space-y-2">
                                                <div className="h-3.5 w-28 rounded bg-slate-100" />
                                                <div className="h-3 w-40 rounded bg-slate-100" />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ) : conversationsError ? (
                                <div className="m-3 rounded-xl border border-red-200 bg-red-50 p-4 text-center">
                                    <p className="text-xs font-medium text-red-700">{conversationsError}</p>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setLoadingConversations(true);
                                            void loadConversations();
                                        }}
                                        className="mt-2 rounded-lg bg-white px-3 py-1 text-xs font-semibold text-red-700 shadow-xs hover:bg-red-100"
                                    >
                                        Retry
                                    </button>
                                </div>
                            ) : filtered.length === 0 ? (
                                <div className="px-6 py-12 text-center">
                                    <p className="text-sm font-semibold text-slate-800">
                                        {search.trim() ? 'No matching conversations' : 'No conversations yet'}
                                    </p>
                                    <p className="mt-1 text-xs text-slate-500">
                                        {search.trim()
                                            ? 'Try searching for a different name or email.'
                                            : 'Your private chats will appear here.'}
                                    </p>
                                    {search.trim() ? (
                                        <button
                                            type="button"
                                            onClick={() => setSearch('')}
                                            className="mt-3 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                                        >
                                            Clear search
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={openNewChat}
                                            className="mt-3 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                                        >
                                            Start a chat
                                        </button>
                                    )}
                                </div>
                            ) : (
                                filtered.map((conversation) => {
                                    const participant = otherParticipant(conversation, user.id);
                                    const presence = presenceFor(participant);
                                    const unreadCount = conversation.unread_count ?? 0;
                                    const isActive = selectedId === conversation.id;
                                    const lastMessage = conversation.last_message ?? null;
                                    const lastMessageDeleted =
                                        lastMessage !== null &&
                                        lastMessage.deleted_at !== null &&
                                        lastMessage.deleted_at !== undefined;
                                    const lastMessagePrefix =
                                        lastMessage && lastMessage.sender_id === user.id ? 'You: ' : '';
                                    const lastMessagePreview = lastMessage
                                        ? lastMessageDeleted
                                            ? 'This message was deleted'
                                            : `${lastMessagePrefix}${lastMessage.content}`
                                        : presence.is_online
                                          ? 'Online'
                                          : formatLastSeen(presence.last_seen_at);

                                    return (
                                        <button
                                            type="button"
                                            key={conversation.id}
                                            onClick={() => openConversation(conversation.id)}
                                            className={`flex w-full items-center gap-3 border-b border-slate-100 border-l-4 px-3.5 py-3 text-left transition ${
                                                isActive
                                                    ? 'border-l-blue-600 bg-blue-50/90'
                                                    : 'border-l-transparent hover:bg-slate-50'
                                            }`}
                                        >
                                            <div
                                                className={`relative flex size-11 shrink-0 items-center justify-center rounded-full text-sm font-bold ring-1 ${
                                                    isActive
                                                        ? 'bg-blue-600 text-white ring-blue-600'
                                                        : 'bg-blue-100/80 text-blue-700 ring-blue-200/70'
                                                }`}
                                            >
                                                {initials(participant.name)}
                                                <PresenceDot online={presence.is_online} />
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center justify-between gap-2">
                                                    <p className="truncate text-sm font-semibold text-slate-900">
                                                        {participant.name}
                                                    </p>
                                                    {lastMessage && (
                                                        <span className="shrink-0 text-[11px] text-slate-400">
                                                            {timestamp(lastMessage.created_at)}
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="mt-0.5 flex items-center justify-between gap-2">
                                                    <p
                                                        className={`truncate text-xs ${
                                                            lastMessageDeleted
                                                                ? 'italic text-slate-400'
                                                                : !lastMessage && presence.is_online
                                                                  ? 'font-medium text-emerald-600'
                                                                  : unreadCount > 0
                                                                    ? 'font-medium text-slate-700'
                                                                    : 'text-slate-500'
                                                        }`}
                                                    >
                                                        {lastMessagePreview}
                                                    </p>
                                                    {unreadCount > 0 && (
                                                        <span
                                                            aria-label={`${unreadCount} unread messages`}
                                                            className="inline-flex min-w-5 shrink-0 items-center justify-center rounded-full bg-blue-600 px-1.5 py-0.5 text-[11px] font-semibold text-white"
                                                        >
                                                            {unreadCount}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        </button>
                                    );
                                })
                            )}
                        </div>
                    </div>
                </aside>

                <section
                    className={`${selectedId === null ? 'hidden' : 'flex'} min-w-0 flex-1 flex-col bg-slate-50 md:flex`}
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
                            onSyncConversation={syncConversationLastMessage}
                        />
                    ) : (
                        <div className="hidden h-full items-center justify-center bg-slate-50 p-8 md:flex">
                            <div className="max-w-sm rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
                                <div className="mx-auto flex justify-center">
                                    <BrandMark />
                                </div>
                                <h2 className="mt-4 text-xl font-bold tracking-tight text-slate-900">
                                    ChatGo<span className="text-blue-600">.</span>
                                </h2>
                                <p className="mt-2 text-sm text-slate-500">
                                    Select a conversation from the sidebar or start a new chat to begin messaging.
                                </p>
                                <button
                                    type="button"
                                    onClick={openNewChat}
                                    className="mt-5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700"
                                >
                                    New chat
                                </button>
                            </div>
                        </div>
                    )}
                </section>

                {showNewChat && (
                    <aside className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
                        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
                            <header className="flex items-center justify-between">
                                <div>
                                    <h2 className="text-lg font-bold text-slate-900">New Chat</h2>
                                    <p className="text-xs text-slate-500">Choose someone to start a private chat</p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setShowNewChat(false)}
                                    className="flex size-8 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                                    aria-label="Close"
                                >
                                    ×
                                </button>
                            </header>

                            <div className="mt-4">
                                <input
                                    value={userSearch}
                                    onChange={(event) => void searchUsers(event.target.value)}
                                    placeholder="Search users by name or email"
                                    aria-label="Search users"
                                    className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15"
                                />
                            </div>

                            <div className="mt-3 max-h-[380px] overflow-y-auto">
                                {loadingUsers ? (
                                    <p className="px-4 py-8 text-center text-sm text-slate-500">Loading users...</p>
                                ) : usersError ? (
                                    <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-center">
                                        <p className="text-xs font-medium text-red-700">{usersError}</p>
                                        <button
                                            type="button"
                                            onClick={() => void fetchDiscoverUsers(userSearch)}
                                            className="mt-2 rounded-lg bg-white px-3 py-1 text-xs font-semibold text-red-700 shadow-xs hover:bg-red-100"
                                        >
                                            Retry
                                        </button>
                                    </div>
                                ) : discoverUsers.length === 0 ? (
                                    <p className="px-4 py-8 text-center text-sm text-slate-500">No users found</p>
                                ) : (
                                    discoverUsers.map((discoverUser) => {
                                        const presence = presenceFor(discoverUser);
                                        return (
                                            <button
                                                type="button"
                                                key={discoverUser.id}
                                                onClick={() => void startConversation(discoverUser.id)}
                                                className="flex w-full items-center gap-3 rounded-xl p-3 text-left transition hover:bg-blue-50/70"
                                            >
                                                <div className="relative flex size-10 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-bold text-blue-700">
                                                    {initials(discoverUser.name)}
                                                    <PresenceDot online={presence.is_online} />
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <p className="truncate text-sm font-semibold text-slate-900">
                                                            {discoverUser.name}
                                                        </p>
                                                        <span
                                                            className={`shrink-0 text-[11px] ${
                                                                presence.is_online
                                                                    ? 'font-medium text-emerald-600'
                                                                    : 'text-slate-400'
                                                            }`}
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
