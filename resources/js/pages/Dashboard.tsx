import { Head, router } from '@inertiajs/react';
import { useConnectionStatus, useEcho, useEchoPresence, useSocketId } from '@laravel/echo-react';
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BrandMark } from '@/components/ChatAvatar';
import { ChatHeader } from '@/components/ChatHeader';
import { ConversationSidebar, type SidebarFilter } from '@/components/ConversationSidebar';
import { DeleteMessageModal } from '@/components/MessageActions';
import { MessageBubble } from '@/components/MessageBubble';
import { MessageComposer } from '@/components/MessageComposer';
import {
    applyDeletedForEveryoneMessage,
    applyMessageReactions,
    applyUpdatedMessage,
    buildMessagePayload,
    type ChatMessage,
    isMessageDeleted,
    normalizeBroadcastMessage,
    removeDeletedMessage,
} from '@/components/MessageReply';
import { NavigationSidebar } from '@/components/NavigationSidebar';
import { NewChatModal } from '@/components/NewChatModal';
import { CallsPanel, ContactsPanel, SavedPanel, SettingsPanel } from '@/components/SidebarPanels';
import {
    type ChatPresenceInfo,
    dateDayKey,
    extractErrorMessage,
    formatDateDivider,
    getTabClientId,
    getXsrfToken,
} from '@/lib/chatFormat';
import type {
    BroadcastChatMessage,
    BroadcastMessagesDelivered,
    BroadcastMessagesSeen,
    BroadcastReactionsUpdated,
    BroadcastTypingStatus,
    BroadcastUnreadCount,
    BroadcastUserPresence,
    ChatParticipant,
    ChatPreferences,
    Conversation,
    DashboardProps,
    DiscoverUser,
    LastMessage,
    MessagePage,
    NavSection,
    PendingAttachment,
    PresenceMember,
    SavedMessageItem,
    User,
} from '@/types/chat';

const HEARTBEAT_INTERVAL_MS = 25_000;
const TYPING_INACTIVITY_MS = 2_000;
const TYPING_THROTTLE_MS = 1_500;
const TYPING_SAFETY_EXPIRE_MS = 2_500;
const GROUP_WINDOW_MS = 3 * 60_000;
const DEFAULT_PANEL_WIDTH = 336;
const MIN_PANEL_WIDTH = 260;
const MAX_PANEL_WIDTH = 460;

type DeleteMode = 'me' | 'everyone';

const DEFAULT_PREFERENCES: ChatPreferences = {
    enterToSend: true,
    compactDensity: false,
    navCollapsed: false,
    panelCollapsed: false,
    panelWidth: DEFAULT_PANEL_WIDTH,
};

function readJsonStorage<T>(key: string, fallback: T): T {
    if (typeof window === 'undefined') return fallback;
    try {
        const raw = window.localStorage.getItem(key);
        return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
        return fallback;
    }
}

function writeJsonStorage<T>(key: string, value: T) {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // Ignore quota or storage errors in restricted environments.
    }
}

function toLastMessage(message: ChatMessage): LastMessage {
    return {
        id: message.id,
        sender_id: message.sender.id,
        content: message.content,
        deleted_at: message.deleted_at ?? null,
        created_at: message.created_at,
    };
}

function shouldGroupMessages(previous: ChatMessage | undefined, current: ChatMessage): boolean {
    if (!previous) return false;
    if (previous.sender.id !== current.sender.id) return false;
    if (dateDayKey(previous.created_at) !== dateDayKey(current.created_at)) return false;

    const prevTime = new Date(previous.created_at).getTime();
    const currTime = new Date(current.created_at).getTime();
    if (Number.isNaN(prevTime) || Number.isNaN(currTime)) return false;
    return currTime - prevTime <= GROUP_WINDOW_MS;
}

function formatAttachmentReference(attachment: PendingAttachment): string {
    const label = attachment.kind === 'image' ? 'Image' : 'Attachment';
    return `[${label}: ${attachment.name}]`;
}

interface ConversationPanelProps {
    conversation: Conversation;
    currentUser: User;
    otherUser: ChatParticipant;
    otherPresence: ChatPresenceInfo;
    socketId: string | undefined;
    preferences: ChatPreferences;
    isMuted: boolean;
    savedMessageIds: Set<number>;
    focusMessageId: number | null;
    sidebarCollapsed: boolean;
    onClearFocusMessage: () => void;
    onBackMobile: () => void;
    onToggleSidebar: () => void;
    onToggleMute: (conversationId: number) => void;
    onToggleSaveMessage: (item: SavedMessageItem) => void;
    onConversationActivity: (conversationId: number, updatedAt: string, lastMessage?: LastMessage | null) => void;
    onMarkConversationRead: (conversationId: number) => void;
}

function ConversationPanel({
    conversation,
    currentUser,
    otherUser,
    otherPresence,
    socketId,
    preferences,
    isMuted,
    savedMessageIds,
    focusMessageId,
    sidebarCollapsed,
    onClearFocusMessage,
    onBackMobile,
    onToggleSidebar,
    onToggleMute,
    onToggleSaveMessage,
    onConversationActivity,
    onMarkConversationRead,
}: ConversationPanelProps) {
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [page, setPage] = useState(1);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(true);
    const [loadingOlder, setLoadingOlder] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [draft, setDraft] = useState('');
    const [pendingAttachment, setPendingAttachment] = useState<PendingAttachment | null>(null);
    const [sending, setSending] = useState(false);
    const [otherIsTyping, setOtherIsTyping] = useState(false);
    const [showJumpToLatest, setShowJumpToLatest] = useState(false);

    // Header message search state
    const [searchOpen, setSearchOpen] = useState(false);
    const [messageSearchQuery, setMessageSearchQuery] = useState('');
    const [activeMatchIndex, setActiveMatchIndex] = useState(0);

    // Reply, selection, menu, edit, delete & reaction state
    const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
    const [selectedMessageId, setSelectedMessageId] = useState<number | null>(null);
    const [openMenuMessageId, setOpenMenuMessageId] = useState<number | null>(null);
    const [openReactionPickerId, setOpenReactionPickerId] = useState<number | null>(null);
    const [editingMessageId, setEditingMessageId] = useState<number | null>(null);
    const [editDraft, setEditDraft] = useState('');
    const [savingEdit, setSavingEdit] = useState(false);
    const [editError, setEditError] = useState<string | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<{ message: ChatMessage; mode: DeleteMode } | null>(null);
    const [deletingMode, setDeletingMode] = useState<DeleteMode | null>(null);
    const [deleteError, setDeleteError] = useState<string | null>(null);
    const [highlightedMessageId, setHighlightedMessageId] = useState<number | null>(null);
    const [unavailableTargetNotice, setUnavailableTargetNotice] = useState<string | null>(null);

    const scrollerRef = useRef<HTMLDivElement | null>(null);
    const composerInputRef = useRef<HTMLTextAreaElement | null>(null);
    const messageRowRefs = useRef<Record<number, HTMLDivElement | null>>({});
    const highlightTimerRef = useRef<number | null>(null);
    const isAtBottomRef = useRef(true);
    const isTypingSentRef = useRef(false);
    const lastTypingSentAtRef = useRef(0);
    const typingStopTimerRef = useRef<number | null>(null);
    const otherTypingExpireTimerRef = useRef<number | null>(null);
    const socketIdRef = useRef(socketId);

    useEffect(() => {
        socketIdRef.current = socketId;
    }, [socketId]);

    const scrollToBottom = useCallback((behavior: ScrollBehavior = 'auto') => {
        const scroller = scrollerRef.current;
        if (!scroller) return;
        scroller.scrollTo({ top: scroller.scrollHeight, behavior });
        isAtBottomRef.current = true;
        setShowJumpToLatest(false);
    }, []);

    const handleScroll = useCallback(() => {
        const scroller = scrollerRef.current;
        if (!scroller) return;
        const distanceFromBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
        const atBottom = distanceFromBottom < 48;
        isAtBottomRef.current = atBottom;
        setShowJumpToLatest(!atBottom);
    }, []);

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
                // Best-effort typing signal.
            }
        },
        [conversation.id],
    );

    const stopTyping = useCallback(
        (keepalive = false) => {
            if (typingStopTimerRef.current !== null && typeof window !== 'undefined') {
                window.clearTimeout(typingStopTimerRef.current);
                typingStopTimerRef.current = null;
            }
            if (!isTypingSentRef.current) return;
            isTypingSentRef.current = false;
            lastTypingSentAtRef.current = 0;
            void sendTypingStatus(false, keepalive);
        },
        [sendTypingStatus],
    );

    const markConversationRead = useCallback(async () => {
        try {
            const response = await fetch(`/api/conversations/${conversation.id}/read`, {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    Accept: 'application/json',
                    'X-XSRF-TOKEN': getXsrfToken(),
                    ...(socketIdRef.current ? { 'X-Socket-ID': socketIdRef.current } : {}),
                },
            });
            if (response.ok) {
                onMarkConversationRead(conversation.id);
            }
        } catch {
            // Non-fatal receipt update.
        }
    }, [conversation.id, onMarkConversationRead]);

    const markConversationDelivered = useCallback(async () => {
        try {
            await fetch(`/api/conversations/${conversation.id}/delivered`, {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    Accept: 'application/json',
                    'X-XSRF-TOKEN': getXsrfToken(),
                    ...(socketIdRef.current ? { 'X-Socket-ID': socketIdRef.current } : {}),
                },
            });
        } catch {
            // Non-fatal receipt update.
        }
    }, [conversation.id]);

    const loadPage = useCallback(
        async (targetPage: number, mode: 'replace' | 'prepend') => {
            if (mode === 'replace') {
                setLoading(true);
            } else {
                setLoadingOlder(true);
            }
            setError(null);

            try {
                const response = await fetch(`/api/conversations/${conversation.id}/messages?page=${targetPage}`, {
                    headers: { Accept: 'application/json' },
                    credentials: 'same-origin',
                });
                if (!response.ok) {
                    throw new Error('Unable to load messages');
                }
                const payload = (await response.json()) as MessagePage;
                const scroller = scrollerRef.current;
                const previousHeight = scroller?.scrollHeight ?? 0;

                setMessages((current) => {
                    if (mode === 'replace') return payload.data;
                    const existingIds = new Set(current.map((item) => item.id));
                    const older = payload.data.filter((item) => !existingIds.has(item.id));
                    return [...older, ...current];
                });
                setPage(targetPage);
                setTotal(payload.total);

                if (typeof window !== 'undefined') {
                    window.requestAnimationFrame(() => {
                        if (mode === 'replace') {
                            scrollToBottom('auto');
                        } else if (scroller) {
                            scroller.scrollTop = scroller.scrollHeight - previousHeight;
                        }
                    });
                }
            } catch {
                setError('Unable to load messages. Please try again.');
            } finally {
                setLoading(false);
                setLoadingOlder(false);
            }
        },
        [conversation.id, scrollToBottom],
    );

    const handleJumpToMessage = useCallback((targetMessageId: number) => {
        const targetRow = messageRowRefs.current[targetMessageId];
        if (!targetRow) {
            setUnavailableTargetNotice('Original message is not loaded in this view yet or is no longer available.');
            return;
        }
        setUnavailableTargetNotice(null);
        targetRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setHighlightedMessageId(targetMessageId);
        if (typeof window !== 'undefined') {
            if (highlightTimerRef.current !== null) {
                window.clearTimeout(highlightTimerRef.current);
            }
            highlightTimerRef.current = window.setTimeout(() => {
                setHighlightedMessageId(null);
                highlightTimerRef.current = null;
            }, 2_000);
        }
    }, []);

    useEffect(() => {
        setMessages([]);
        setPage(1);
        setTotal(0);
        setDraft('');
        setPendingAttachment(null);
        setOtherIsTyping(false);
        setShowJumpToLatest(false);
        setSearchOpen(false);
        setMessageSearchQuery('');
        setActiveMatchIndex(0);
        setReplyingTo(null);
        setSelectedMessageId(null);
        setOpenMenuMessageId(null);
        setOpenReactionPickerId(null);
        setEditingMessageId(null);
        setEditDraft('');
        setEditError(null);
        setDeleteTarget(null);
        setDeletingMode(null);
        setDeleteError(null);
        setHighlightedMessageId(null);
        setUnavailableTargetNotice(null);

        void loadPage(1, 'replace');
        void markConversationRead();

        return () => {
            stopTyping(true);
            if (otherTypingExpireTimerRef.current !== null && typeof window !== 'undefined') {
                window.clearTimeout(otherTypingExpireTimerRef.current);
                otherTypingExpireTimerRef.current = null;
            }
            if (highlightTimerRef.current !== null && typeof window !== 'undefined') {
                window.clearTimeout(highlightTimerRef.current);
                highlightTimerRef.current = null;
            }
        };
    }, [conversation.id, loadPage, markConversationRead, stopTyping]);

    // Jump to saved message when opened from Saved panel
    useEffect(() => {
        if (!focusMessageId || loading) return;
        const exists = messages.some((item) => item.id === focusMessageId);
        if (exists) {
            handleJumpToMessage(focusMessageId);
        }
        onClearFocusMessage();
    }, [focusMessageId, handleJumpToMessage, loading, messages, onClearFocusMessage]);

    useEffect(() => {
        if (!replyingTo) return;
        const latest = messages.find((item) => item.id === replyingTo.id);
        if (!latest || isMessageDeleted(latest)) {
            setReplyingTo(null);
        }
    }, [messages, replyingTo]);

    const searchMatches = useMemo(() => {
        const q = messageSearchQuery.trim().toLowerCase();
        if (!q) return [];
        return messages
            .filter((msg) => !isMessageDeleted(msg) && msg.content.toLowerCase().includes(q))
            .map((msg) => msg.id);
    }, [messageSearchQuery, messages]);

    useEffect(() => {
        setActiveMatchIndex(0);
        if (searchMatches.length > 0) {
            handleJumpToMessage(searchMatches[0]);
        }
    }, [handleJumpToMessage, searchMatches]);

    const appendUniqueMessage = useCallback(
        (incoming: ChatMessage) => {
            const wasAtBottom = isAtBottomRef.current;
            setMessages((current) => {
                if (current.some((item) => item.id === incoming.id)) return current;
                return [...current, incoming];
            });
            setTotal((count) => count + 1);
            if (wasAtBottom && typeof window !== 'undefined') {
                window.requestAnimationFrame(() => scrollToBottom('smooth'));
            }
        },
        [scrollToBottom],
    );

    useEcho<BroadcastChatMessage>(
        `conversations.${conversation.id}`,
        '.message.created',
        (event) => {
            if (event.conversation_id !== conversation.id) return;
            const incoming = normalizeBroadcastMessage(event);
            appendUniqueMessage(incoming);
            onConversationActivity(conversation.id, event.created_at, toLastMessage(incoming));

            if (event.sender.id !== currentUser.id) {
                setOtherIsTyping(false);
                if (otherTypingExpireTimerRef.current !== null && typeof window !== 'undefined') {
                    window.clearTimeout(otherTypingExpireTimerRef.current);
                    otherTypingExpireTimerRef.current = null;
                }
                void markConversationDelivered();
                void markConversationRead();
            }
        },
        [
            appendUniqueMessage,
            conversation.id,
            currentUser.id,
            markConversationDelivered,
            markConversationRead,
            onConversationActivity,
        ],
    );

    useEcho<BroadcastChatMessage>(
        `conversations.${conversation.id}`,
        '.message.updated',
        (event) => {
            if (event.conversation_id !== conversation.id) return;
            const updated = normalizeBroadcastMessage(event);
            setMessages((current) => {
                const next = applyUpdatedMessage(current, updated);
                const last = next[next.length - 1];
                if (last && last.id === updated.id) {
                    onConversationActivity(conversation.id, event.updated_at, toLastMessage(updated));
                }
                return next;
            });
            if (editingMessageId === updated.id) {
                setEditingMessageId(null);
                setEditDraft('');
                setEditError(null);
            }
        },
        [conversation.id, editingMessageId, onConversationActivity],
    );

    useEcho<BroadcastChatMessage>(
        `conversations.${conversation.id}`,
        '.message.deleted',
        (event) => {
            if (event.conversation_id !== conversation.id) return;
            const deletedMsg = normalizeBroadcastMessage(event);
            setMessages((current) => {
                const next = applyDeletedForEveryoneMessage(current, deletedMsg);
                const last = next[next.length - 1];
                if (last && last.id === deletedMsg.id) {
                    onConversationActivity(conversation.id, event.updated_at, toLastMessage(deletedMsg));
                }
                return next;
            });
            if (editingMessageId === deletedMsg.id) {
                setEditingMessageId(null);
                setEditDraft('');
                setEditError(null);
            }
            if (replyingTo?.id === deletedMsg.id) {
                setReplyingTo(null);
            }
            setOpenReactionPickerId((id) => (id === deletedMsg.id ? null : id));
            setOpenMenuMessageId((id) => (id === deletedMsg.id ? null : id));
        },
        [conversation.id, editingMessageId, onConversationActivity, replyingTo],
    );

    useEcho<BroadcastReactionsUpdated>(
        `conversations.${conversation.id}`,
        '.message.reactions.updated',
        (event) => {
            if (event.conversation_id !== conversation.id) return;
            setMessages((current) => applyMessageReactions(current, event.message_id, event.reactions ?? []));
        },
        [conversation.id],
    );

    useEcho<BroadcastMessagesDelivered>(
        `conversations.${conversation.id}`,
        '.messages.delivered',
        (event) => {
            if (event.conversation_id !== conversation.id || !event.message_ids?.length) return;
            const deliveredIds = new Set(event.message_ids);
            setMessages((current) =>
                current.map((item) =>
                    deliveredIds.has(item.id)
                        ? { ...item, delivered_at: item.delivered_at ?? event.delivered_at }
                        : item,
                ),
            );
        },
        [conversation.id],
    );

    useEcho<BroadcastMessagesSeen>(
        `conversations.${conversation.id}`,
        '.messages.seen',
        (event) => {
            if (event.conversation_id !== conversation.id || !event.message_ids?.length) return;
            const seenIds = new Set(event.message_ids);
            setMessages((current) =>
                current.map((item) =>
                    seenIds.has(item.id)
                        ? {
                              ...item,
                              delivered_at: item.delivered_at ?? event.seen_at,
                              seen_at: item.seen_at ?? event.seen_at,
                          }
                        : item,
                ),
            );
        },
        [conversation.id],
    );

    useEcho<BroadcastTypingStatus>(
        `conversations.${conversation.id}`,
        '.typing.updated',
        (event) => {
            if (event.conversation_id !== conversation.id || event.user_id === currentUser.id) return;
            if (otherTypingExpireTimerRef.current !== null && typeof window !== 'undefined') {
                window.clearTimeout(otherTypingExpireTimerRef.current);
                otherTypingExpireTimerRef.current = null;
            }
            if (!event.is_typing) {
                setOtherIsTyping(false);
                return;
            }
            setOtherIsTyping(true);
            if (typeof window !== 'undefined') {
                otherTypingExpireTimerRef.current = window.setTimeout(() => {
                    setOtherIsTyping(false);
                    otherTypingExpireTimerRef.current = null;
                }, TYPING_SAFETY_EXPIRE_MS);
            }
        },
        [conversation.id, currentUser.id],
    );

    function handleDraftChange(value: string) {
        setDraft(value);

        if (!value.trim()) {
            stopTyping(false);
            return;
        }

        const now = Date.now();
        if (!isTypingSentRef.current || now - lastTypingSentAtRef.current >= TYPING_THROTTLE_MS) {
            isTypingSentRef.current = true;
            lastTypingSentAtRef.current = now;
            void sendTypingStatus(true);
        }

        if (typeof window !== 'undefined') {
            if (typingStopTimerRef.current !== null) {
                window.clearTimeout(typingStopTimerRef.current);
            }
            typingStopTimerRef.current = window.setTimeout(() => {
                stopTyping(false);
            }, TYPING_INACTIVITY_MS);
        }
    }

    async function handleSend(event: FormEvent) {
        event.preventDefault();
        const trimmedDraft = draft.trim();
        const attachmentNote = pendingAttachment ? formatAttachmentReference(pendingAttachment) : '';
        const content = [trimmedDraft, attachmentNote].filter(Boolean).join('\n').trim();
        if (!content || sending) return;

        const targetReply = replyingTo;
        setSending(true);
        setError(null);
        stopTyping(false);

        try {
            const response = await fetch(`/api/conversations/${conversation.id}/messages`, {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    'X-XSRF-TOKEN': getXsrfToken(),
                    ...(socketId ? { 'X-Socket-ID': socketId } : {}),
                },
                body: JSON.stringify(buildMessagePayload(content, targetReply)),
            });

            if (!response.ok) {
                throw new Error(await extractErrorMessage(response, 'Unable to send message.'));
            }

            const created = (await response.json()) as ChatMessage;
            if (pendingAttachment?.previewUrl && typeof URL !== 'undefined') {
                URL.revokeObjectURL(pendingAttachment.previewUrl);
            }
            setDraft('');
            setPendingAttachment(null);
            setReplyingTo(null);
            isAtBottomRef.current = true;
            appendUniqueMessage(created);
            onConversationActivity(conversation.id, created.created_at, toLastMessage(created));
            if (typeof window !== 'undefined') {
                window.requestAnimationFrame(() => scrollToBottom('smooth'));
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Unable to send message.');
        } finally {
            setSending(false);
        }
    }

    function startReply(message: ChatMessage) {
        if (isMessageDeleted(message)) return;
        setEditingMessageId(null);
        setEditError(null);
        setReplyingTo(message);
        setSelectedMessageId(null);
        setOpenMenuMessageId(null);
        setOpenReactionPickerId(null);
        setUnavailableTargetNotice(null);
        composerInputRef.current?.focus();
    }

    function startEdit(message: ChatMessage) {
        if (message.sender.id !== currentUser.id || isMessageDeleted(message)) return;
        setReplyingTo(null);
        setSelectedMessageId(message.id);
        setOpenMenuMessageId(null);
        setOpenReactionPickerId(null);
        setEditingMessageId(message.id);
        setEditDraft(message.content);
        setEditError(null);
    }

    function cancelEdit() {
        setEditingMessageId(null);
        setEditDraft('');
        setEditError(null);
    }

    async function handleSaveEdit() {
        if (editingMessageId === null || savingEdit) return;
        const content = editDraft.trim();
        if (!content) {
            setEditError('Message cannot be empty.');
            return;
        }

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
                body: JSON.stringify({ content }),
            });
            if (!response.ok) {
                throw new Error(await extractErrorMessage(response, 'Unable to update message.'));
            }
            const updated = (await response.json()) as ChatMessage;
            setMessages((current) => {
                const next = applyUpdatedMessage(current, updated);
                const last = next[next.length - 1];
                if (last && last.id === updated.id) {
                    onConversationActivity(conversation.id, updated.created_at, toLastMessage(updated));
                }
                return next;
            });
            cancelEdit();
        } catch (err) {
            setEditError(err instanceof Error ? err.message : 'Unable to update message.');
        } finally {
            setSavingEdit(false);
        }
    }

    function requestDelete(message: ChatMessage, mode: DeleteMode) {
        setOpenMenuMessageId(null);
        setOpenReactionPickerId(null);
        setDeleteError(null);
        setDeleteTarget({ message, mode });
    }

    function cancelDelete() {
        if (deletingMode) return;
        setDeleteTarget(null);
        setDeleteError(null);
    }

    async function handleDeleteForMe() {
        if (!deleteTarget || deletingMode) return;
        const target = deleteTarget.message;
        setDeletingMode('me');
        setDeleteError(null);

        try {
            const response = await fetch(`/api/conversations/${conversation.id}/messages/${target.id}/deletions`, {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    Accept: 'application/json',
                    'X-XSRF-TOKEN': getXsrfToken(),
                    ...(socketId ? { 'X-Socket-ID': socketId } : {}),
                },
            });
            if (!response.ok) {
                throw new Error(await extractErrorMessage(response, 'Unable to delete message for you.'));
            }

            setMessages((current) => {
                const next = removeDeletedMessage(current, target.id);
                const last = next[next.length - 1] ?? null;
                onConversationActivity(
                    conversation.id,
                    last?.created_at ?? conversation.updated_at,
                    last ? toLastMessage(last) : null,
                );
                return next;
            });
            setTotal((count) => Math.max(0, count - 1));
            if (editingMessageId === target.id) cancelEdit();
            if (replyingTo?.id === target.id) setReplyingTo(null);
            if (selectedMessageId === target.id) setSelectedMessageId(null);
            setDeleteTarget(null);
        } catch (err) {
            setDeleteError(err instanceof Error ? err.message : 'Unable to delete message for you.');
        } finally {
            setDeletingMode(null);
        }
    }

    async function handleDeleteForEveryone() {
        if (!deleteTarget || deletingMode) return;
        const target = deleteTarget.message;
        setDeletingMode('everyone');
        setDeleteError(null);

        try {
            const response = await fetch(`/api/conversations/${conversation.id}/messages/${target.id}`, {
                method: 'DELETE',
                credentials: 'same-origin',
                headers: {
                    Accept: 'application/json',
                    'X-XSRF-TOKEN': getXsrfToken(),
                    ...(socketId ? { 'X-Socket-ID': socketId } : {}),
                },
            });
            if (!response.ok) {
                throw new Error(await extractErrorMessage(response, 'Unable to delete message for everyone.'));
            }

            const deleted = (await response.json()) as ChatMessage;
            setMessages((current) => {
                const next = applyDeletedForEveryoneMessage(current, deleted);
                const last = next[next.length - 1];
                if (last && last.id === deleted.id) {
                    onConversationActivity(conversation.id, deleted.created_at, toLastMessage(deleted));
                }
                return next;
            });
            if (editingMessageId === target.id) cancelEdit();
            if (replyingTo?.id === target.id) setReplyingTo(null);
            setOpenReactionPickerId((id) => (id === target.id ? null : id));
            setDeleteTarget(null);
        } catch (err) {
            setDeleteError(err instanceof Error ? err.message : 'Unable to delete message for everyone.');
        } finally {
            setDeletingMode(null);
        }
    }

    async function handleToggleReaction(messageId: number, emoji: string) {
        setOpenReactionPickerId(null);
        setOpenMenuMessageId(null);
        setError(null);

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
                throw new Error(await extractErrorMessage(response, 'Unable to update reaction.'));
            }
            const payload = (await response.json()) as BroadcastReactionsUpdated;
            setMessages((current) => applyMessageReactions(current, payload.message_id, payload.reactions ?? []));
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Unable to update reaction.');
        }
    }

    function stepMatch(delta: number) {
        if (searchMatches.length === 0) return;
        const nextIndex = (activeMatchIndex + delta + searchMatches.length) % searchMatches.length;
        setActiveMatchIndex(nextIndex);
        handleJumpToMessage(searchMatches[nextIndex]);
    }

    const lastSeenOwnMessageId = useMemo(() => {
        for (let i = messages.length - 1; i >= 0; i--) {
            const msg = messages[i];
            if (msg.sender.id === currentUser.id && msg.seen_at) {
                return msg.id;
            }
        }
        return null;
    }, [messages, currentUser.id]);

    const hasMore = messages.length < total;

    return (
        <>
            <div className="relative flex h-full min-h-0 flex-1 flex-col bg-slate-50/80">
                <ChatHeader
                    participant={otherUser}
                    presence={otherPresence}
                    isTyping={otherIsTyping}
                    isMuted={isMuted}
                    searchOpen={searchOpen}
                    searchQuery={messageSearchQuery}
                    matchCount={searchMatches.length}
                    activeMatchIndex={activeMatchIndex}
                    sidebarCollapsed={sidebarCollapsed}
                    onBackMobile={onBackMobile}
                    onToggleSidebar={onToggleSidebar}
                    onToggleSearch={() =>
                        setSearchOpen((open) => {
                            if (open) {
                                setMessageSearchQuery('');
                            }
                            return !open;
                        })
                    }
                    onSearchQueryChange={setMessageSearchQuery}
                    onPrevMatch={() => stepMatch(-1)}
                    onNextMatch={() => stepMatch(1)}
                    onCloseSearch={() => {
                        setSearchOpen(false);
                        setMessageSearchQuery('');
                    }}
                    onToggleMute={() => onToggleMute(conversation.id)}
                    onScrollToLatest={() => scrollToBottom('smooth')}
                />

                <div
                    ref={scrollerRef}
                    onScroll={handleScroll}
                    className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6"
                >
                    {loading ? (
                        <div className="mx-auto flex max-w-3xl flex-col gap-3 py-4" aria-label="Loading messages">
                            <div className="flex justify-start">
                                <div className="h-12 w-56 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200/70" />
                            </div>
                            <div className="flex justify-end">
                                <div className="h-12 w-64 animate-pulse rounded-2xl bg-blue-100" />
                            </div>
                            <div className="flex justify-start">
                                <div className="h-14 w-48 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200/70" />
                            </div>
                        </div>
                    ) : (
                        <div className="mx-auto flex max-w-3xl flex-col">
                            {hasMore && (
                                <div className="mb-4 flex justify-center">
                                    <button
                                        type="button"
                                        disabled={loadingOlder}
                                        onClick={() => void loadPage(page + 1, 'prepend')}
                                        className="rounded-full border border-slate-200 bg-white px-4 py-1.5 text-xs font-medium text-slate-600 shadow-2xs transition hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"
                                    >
                                        {loadingOlder ? 'Loading earlier...' : 'Load earlier messages'}
                                    </button>
                                </div>
                            )}

                            {messages.length === 0 ? (
                                <div className="flex flex-col items-center justify-center py-20 text-center">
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
                                                d="M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.129.166 2.27.293 3.423.379.35.026.67.21.865.501L12 21l2.755-4.133a1.14 1.14 0 0 1 .865-.501 48.172 48.172 0 0 0 3.423-.379c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0 0 12 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018Z"
                                            />
                                        </svg>
                                    </div>
                                    <p className="mt-3 text-sm font-semibold text-slate-800">No messages yet</p>
                                    <p className="mt-1 text-xs text-slate-500">
                                        Say hello to {otherUser.name} to start your private conversation.
                                    </p>
                                </div>
                            ) : (
                                messages.map((message, index) => {
                                    const prev = index > 0 ? messages[index - 1] : undefined;
                                    const next = index < messages.length - 1 ? messages[index + 1] : undefined;
                                    const showDateDivider =
                                        !prev || dateDayKey(prev.created_at) !== dateDayKey(message.created_at);
                                    const own = message.sender.id === currentUser.id;
                                    const groupedWithPrev = shouldGroupMessages(prev, message);
                                    const groupedWithNext = next ? shouldGroupMessages(message, next) : false;

                                    return (
                                        <div key={message.id}>
                                            {showDateDivider && (
                                                <div className="my-4 flex items-center justify-center">
                                                    <span className="rounded-full border border-slate-200 bg-white px-3 py-0.5 text-[11px] font-medium text-slate-500 shadow-2xs">
                                                        {formatDateDivider(message.created_at)}
                                                    </span>
                                                </div>
                                            )}

                                            <MessageBubble
                                                message={message}
                                                currentUserId={currentUser.id}
                                                own={own}
                                                isFirstInGroup={!groupedWithPrev}
                                                isLastInGroup={!groupedWithNext}
                                                isSelected={selectedMessageId === message.id}
                                                isHighlighted={highlightedMessageId === message.id}
                                                isMenuOpen={openMenuMessageId === message.id}
                                                isReactionPickerOpen={openReactionPickerId === message.id}
                                                isEditing={editingMessageId === message.id}
                                                editDraft={editDraft}
                                                savingEdit={savingEdit}
                                                editError={editError}
                                                isLastSeenOwn={own && message.id === lastSeenOwnMessageId}
                                                saved={savedMessageIds.has(message.id)}
                                                compact={preferences.compactDensity}
                                                setRowRef={(el) => {
                                                    messageRowRefs.current[message.id] = el;
                                                }}
                                                onSelectToggle={() =>
                                                    setSelectedMessageId((id) =>
                                                        id === message.id ? null : message.id,
                                                    )
                                                }
                                                onToggleMenu={() => {
                                                    setOpenReactionPickerId(null);
                                                    setOpenMenuMessageId((id) =>
                                                        id === message.id ? null : message.id,
                                                    );
                                                }}
                                                onCloseMenu={() =>
                                                    setOpenMenuMessageId((id) => (id === message.id ? null : id))
                                                }
                                                onOpenReactionPicker={() => {
                                                    setOpenMenuMessageId(null);
                                                    setOpenReactionPickerId((id) =>
                                                        id === message.id ? null : message.id,
                                                    );
                                                }}
                                                onCloseReactionPicker={() =>
                                                    setOpenReactionPickerId((id) => (id === message.id ? null : id))
                                                }
                                                onToggleReaction={(emoji) =>
                                                    void handleToggleReaction(message.id, emoji)
                                                }
                                                onReply={() => startReply(message)}
                                                onStartEdit={() => startEdit(message)}
                                                onEditDraftChange={setEditDraft}
                                                onSaveEdit={() => void handleSaveEdit()}
                                                onCancelEdit={cancelEdit}
                                                onToggleSave={() =>
                                                    onToggleSaveMessage({
                                                        id: message.id,
                                                        conversation_id: conversation.id,
                                                        contact_name: otherUser.name,
                                                        sender_name: message.sender.name,
                                                        content: message.content,
                                                        created_at: message.created_at,
                                                        saved_at: new Date().toISOString(),
                                                    })
                                                }
                                                onRequestDeleteForMe={() => requestDelete(message, 'me')}
                                                onRequestDeleteForEveryone={() => requestDelete(message, 'everyone')}
                                                onJumpToMessage={handleJumpToMessage}
                                            />
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    )}
                </div>

                {showJumpToLatest && (
                    <div className="pointer-events-none absolute right-6 bottom-20 z-10">
                        <button
                            type="button"
                            onClick={() => scrollToBottom('smooth')}
                            aria-label="Jump to latest messages"
                            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-md transition hover:border-blue-300 hover:text-blue-600"
                        >
                            <svg className="size-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                                <path
                                    fillRule="evenodd"
                                    d="M10 3a.75.75 0 0 1 .75.75v10.638l3.96-4.158a.75.75 0 1 1 1.08 1.04l-5.25 5.5a.75.75 0 0 1-1.08 0l-5.25-5.5a.75.75 0 1 1 1.08-1.04l3.96 4.158V3.75A.75.75 0 0 1 10 3Z"
                                    clipRule="evenodd"
                                />
                            </svg>
                            <span>Latest</span>
                        </button>
                    </div>
                )}

                <MessageComposer
                    draft={draft}
                    sending={sending}
                    error={error}
                    unavailableTargetNotice={unavailableTargetNotice}
                    replyingTo={replyingTo}
                    pendingAttachment={pendingAttachment}
                    currentUserId={currentUser.id}
                    enterToSend={preferences.enterToSend}
                    inputRef={composerInputRef}
                    onDraftChange={handleDraftChange}
                    onSelectAttachment={setPendingAttachment}
                    onSend={(e) => void handleSend(e)}
                    onCancelReply={() => setReplyingTo(null)}
                    onDismissUnavailableNotice={() => setUnavailableTargetNotice(null)}
                    onEscape={() => {
                        setReplyingTo(null);
                        setOpenMenuMessageId(null);
                        setOpenReactionPickerId(null);
                        setSelectedMessageId(null);
                    }}
                />
            </div>

            {deleteTarget && (
                <DeleteMessageModal
                    mode={deleteTarget.mode}
                    own={deleteTarget.message.sender.id === currentUser.id}
                    alreadyDeletedForEveryone={isMessageDeleted(deleteTarget.message)}
                    messageContent={deleteTarget.message.content}
                    deletingMode={deletingMode}
                    error={deleteError}
                    onDeleteForMe={() => void handleDeleteForMe()}
                    onDeleteForEveryone={
                        deleteTarget.message.sender.id === currentUser.id && !isMessageDeleted(deleteTarget.message)
                            ? () => void handleDeleteForEveryone()
                            : undefined
                    }
                    onCancel={cancelDelete}
                />
            )}
        </>
    );
}

export default function Dashboard({ user }: DashboardProps) {
    const [activeSection, setActiveSection] = useState<NavSection>('chats');
    const [conversations, setConversations] = useState<Conversation[]>([]);
    const [selectedId, setSelectedId] = useState<number | null>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [sidebarFilter, setSidebarFilter] = useState<SidebarFilter>('all');
    const [loadingConversations, setLoadingConversations] = useState(true);
    const [conversationsError, setConversationsError] = useState<string | null>(null);

    const [showNewChat, setShowNewChat] = useState(false);
    const [userSearch, setUserSearch] = useState('');
    const [contactsSearch, setContactsSearch] = useState('');
    const [discoverUsers, setDiscoverUsers] = useState<DiscoverUser[]>([]);
    const [loadingUsers, setLoadingUsers] = useState(false);
    const [usersError, setUsersError] = useState<string | null>(null);
    const [startingUserId, setStartingUserId] = useState<number | null>(null);
    const [focusMessageId, setFocusMessageId] = useState<number | null>(null);

    const [presenceMap, setPresenceMap] = useState<Record<number, ChatPresenceInfo>>({});
    const [loggingOut, setLoggingOut] = useState(false);

    const savedStorageKey = `chatgo:saved:${user.id}`;
    const prefsStorageKey = `chatgo:prefs:${user.id}`;
    const mutedStorageKey = `chatgo:muted:${user.id}`;

    const [savedMessages, setSavedMessages] = useState<SavedMessageItem[]>(() =>
        readJsonStorage<SavedMessageItem[]>(savedStorageKey, []),
    );
    const [preferences, setPreferences] = useState<ChatPreferences>(() =>
        readJsonStorage<ChatPreferences>(prefsStorageKey, DEFAULT_PREFERENCES),
    );
    const [mutedConversationIds, setMutedConversationIds] = useState<number[]>(() =>
        readJsonStorage<number[]>(mutedStorageKey, []),
    );

    const conversationsRef = useRef<Conversation[]>([]);
    const selectedIdRef = useRef<number | null>(null);
    const socketId = useSocketId();
    const socketIdRef = useRef<string | undefined>(socketId);
    const connectionStatus = useConnectionStatus();
    const prevConnectionStatusRef = useRef(connectionStatus);
    const initialDeliveredRef = useRef(false);
    const clientIdRef = useRef('');
    const wentOfflineRef = useRef(false);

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

    const otherParticipant = useCallback(
        (conversation: Conversation): ChatParticipant =>
            conversation.participant_one.id === user.id ? conversation.participant_two : conversation.participant_one,
        [user.id],
    );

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

    const resolvePresence = useCallback(
        (participant: { id: number; is_online: boolean; last_seen_at: string | null }): ChatPresenceInfo =>
            presenceMap[participant.id] ?? {
                is_online: participant.is_online,
                last_seen_at: participant.last_seen_at,
            },
        [presenceMap],
    );

    const loadConversations = useCallback(async () => {
        setConversationsError(null);
        try {
            const response = await fetch('/api/conversations', {
                headers: { Accept: 'application/json' },
                credentials: 'same-origin',
            });
            if (!response.ok) {
                throw new Error('Unable to load conversations');
            }
            const items = (await response.json()) as Conversation[];
            setConversations(items);
            mergePresenceFromUsers(items.flatMap((c) => [c.participant_one, c.participant_two]));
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
            // Keep UI responsive on transient drop.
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
            // Best-effort delivery acknowledgement.
        }
    }, []);

    useEffect(() => {
        void loadConversations();
        void sendHeartbeat();
    }, [loadConversations, sendHeartbeat]);

    useEffect(() => {
        if (!initialDeliveredRef.current) {
            initialDeliveredRef.current = true;
            void markAllDelivered();
        }
        if (connectionStatus === 'connected' && prevConnectionStatusRef.current !== 'connected') {
            void markAllDelivered();
            void sendHeartbeat();
        }
        prevConnectionStatusRef.current = connectionStatus;
    }, [connectionStatus, markAllDelivered, sendHeartbeat]);

    useEffect(() => {
        if (typeof window === 'undefined') return;

        const intervalId = window.setInterval(() => {
            void sendHeartbeat();
        }, HEARTBEAT_INTERVAL_MS);

        const handleOnline = () => void sendHeartbeat();
        const handlePageShow = () => void sendHeartbeat();
        const handleVisibilityChange = () => {
            if (document.visibilityState === 'visible') {
                void sendHeartbeat();
            }
        };
        const handlePageHide = () => sendOffline(true);
        const handleBeforeUnload = () => sendOffline(true);

        window.addEventListener('online', handleOnline);
        window.addEventListener('pageshow', handlePageShow);
        window.addEventListener('pagehide', handlePageHide);
        window.addEventListener('beforeunload', handleBeforeUnload);
        document.addEventListener('visibilitychange', handleVisibilityChange);

        return () => {
            window.clearInterval(intervalId);
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('pageshow', handlePageShow);
            window.removeEventListener('pagehide', handlePageHide);
            window.removeEventListener('beforeunload', handleBeforeUnload);
            document.removeEventListener('visibilitychange', handleVisibilityChange);
            sendOffline(true);
        };
    }, [sendHeartbeat, sendOffline]);

    const { channel: presenceChannel } = useEchoPresence('online');

    useEffect(() => {
        const ch = presenceChannel();
        if (!ch) return;

        const handleHere = (members: PresenceMember[]) => {
            mergePresenceFromUsers(members);
        };
        const handleJoining = (member: PresenceMember) => {
            mergePresenceFromUsers([{ ...member, is_online: true }]);
        };
        const handleLeaving = (member: PresenceMember) => {
            mergePresenceFromUsers([
                {
                    id: member.id,
                    is_online: false,
                    last_seen_at: member.last_seen_at ?? new Date().toISOString(),
                },
            ]);
        };

        ch.here(handleHere).joining(handleJoining).leaving(handleLeaving);
    }, [mergePresenceFromUsers, presenceChannel]);

    useEcho<BroadcastUserPresence>(
        `users.${user.id}`,
        '.presence.updated',
        (event) => {
            mergePresenceFromUsers([
                {
                    id: event.user_id,
                    is_online: event.is_online,
                    last_seen_at: event.last_seen_at,
                },
            ]);
        },
        [mergePresenceFromUsers, user.id],
    );

    const markConversationReadLocal = useCallback((conversationId: number) => {
        setConversations((current) =>
            current.map((item) => (item.id === conversationId ? { ...item, unread_count: 0 } : item)),
        );
    }, []);

    useEcho<BroadcastUnreadCount>(
        `users.${user.id}`,
        '.unread.updated',
        (event) => {
            const exists = conversationsRef.current.some((item) => item.id === event.conversation_id);
            const isViewing = selectedIdRef.current === event.conversation_id;

            if (!exists) {
                void loadConversations();
                return;
            }

            if (isViewing) {
                markConversationReadLocal(event.conversation_id);
                return;
            }

            setConversations((current) =>
                current.map((item) =>
                    item.id === event.conversation_id ? { ...item, unread_count: event.unread_count } : item,
                ),
            );

            if (event.unread_count > 0) {
                void loadConversations();
            }
        },
        [loadConversations, markConversationReadLocal, user.id],
    );

    const loadDiscoverUsers = useCallback(
        async (query: string) => {
            setLoadingUsers(true);
            setUsersError(null);
            try {
                const response = await fetch(`/api/users?q=${encodeURIComponent(query)}`, {
                    headers: { Accept: 'application/json' },
                    credentials: 'same-origin',
                });
                if (!response.ok) {
                    throw new Error('Unable to load users');
                }
                const items = (await response.json()) as DiscoverUser[];
                setDiscoverUsers(items);
                mergePresenceFromUsers(items);
            } catch {
                setUsersError('Unable to load users.');
            } finally {
                setLoadingUsers(false);
            }
        },
        [mergePresenceFromUsers],
    );

    useEffect(() => {
        if (!showNewChat && activeSection !== 'contacts') return;
        const activeQuery = showNewChat ? userSearch : contactsSearch;
        const timer = window.setTimeout(() => {
            void loadDiscoverUsers(activeQuery);
        }, 180);
        return () => window.clearTimeout(timer);
    }, [activeSection, contactsSearch, loadDiscoverUsers, showNewChat, userSearch]);

    async function handleStartConversation(targetUserId: number) {
        if (startingUserId !== null) return;
        setStartingUserId(targetUserId);
        try {
            const response = await fetch('/api/conversations', {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    'X-XSRF-TOKEN': getXsrfToken(),
                },
                body: JSON.stringify({ user_id: targetUserId }),
            });
            if (!response.ok) {
                throw new Error('Unable to create conversation');
            }
            const conversation = (await response.json()) as Conversation;
            mergePresenceFromUsers([conversation.participant_one, conversation.participant_two]);
            setConversations((current) => {
                const remaining = current.filter((item) => item.id !== conversation.id);
                return [conversation, ...remaining];
            });
            setActiveSection('chats');
            setSelectedId(conversation.id);
            setShowNewChat(false);
            setUserSearch('');
        } catch {
            setUsersError('Unable to start conversation.');
        } finally {
            setStartingUserId(null);
        }
    }

    const handleConversationActivity = useCallback(
        (conversationId: number, updatedAt: string, lastMessage?: LastMessage | null) => {
            setConversations((current) => {
                const next = current.map((item) => {
                    if (item.id !== conversationId) return item;
                    return {
                        ...item,
                        updated_at: updatedAt,
                        ...(lastMessage !== undefined ? { last_message: lastMessage } : {}),
                    };
                });
                return next.sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
            });
        },
        [],
    );

    const handleToggleMute = useCallback(
        (conversationId: number) => {
            setMutedConversationIds((current) => {
                const next = current.includes(conversationId)
                    ? current.filter((id) => id !== conversationId)
                    : [...current, conversationId];
                writeJsonStorage(mutedStorageKey, next);
                return next;
            });
        },
        [mutedStorageKey],
    );

    const handleToggleSaveMessage = useCallback(
        (item: SavedMessageItem) => {
            setSavedMessages((current) => {
                const exists = current.some((entry) => entry.id === item.id);
                const next = exists ? current.filter((entry) => entry.id !== item.id) : [item, ...current];
                writeJsonStorage(savedStorageKey, next);
                return next;
            });
        },
        [savedStorageKey],
    );

    const handleRemoveSavedMessage = useCallback(
        (messageId: number) => {
            setSavedMessages((current) => {
                const next = current.filter((entry) => entry.id !== messageId);
                writeJsonStorage(savedStorageKey, next);
                return next;
            });
        },
        [savedStorageKey],
    );

    const handleUpdatePreferences = useCallback(
        (patch: Partial<ChatPreferences>) => {
            setPreferences((current) => {
                const next = { ...current, ...patch };
                writeJsonStorage(prefsStorageKey, next);
                return next;
            });
        },
        [prefsStorageKey],
    );

    function handleLogout() {
        if (loggingOut) return;
        setLoggingOut(true);
        const clientId = clientIdRef.current || getTabClientId();
        wentOfflineRef.current = true;
        router.post(
            '/logout',
            { client_id: clientId },
            {
                onFinish: () => setLoggingOut(false),
            },
        );
    }

    const totalUnreadCount = useMemo(
        () => conversations.reduce((sum, item) => sum + item.unread_count, 0),
        [conversations],
    );

    const savedMessageIds = useMemo(() => new Set(savedMessages.map((item) => item.id)), [savedMessages]);

    const filteredConversations = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return conversations.filter((item) => {
            if (sidebarFilter === 'unread' && item.unread_count === 0) {
                return false;
            }
            if (!q) return true;
            const other = otherParticipant(item);
            return (
                other.name.toLowerCase().includes(q) ||
                other.email.toLowerCase().includes(q) ||
                (item.last_message?.content.toLowerCase().includes(q) ?? false)
            );
        });
    }, [conversations, otherParticipant, searchQuery, sidebarFilter]);

    const activeConversation = useMemo(
        () => conversations.find((item) => item.id === selectedId) ?? null,
        [conversations, selectedId],
    );

    const reverbConnected = connectionStatus === 'connected';
    const mobileViewingChat = selectedId !== null;
    const navCollapsed = Boolean(preferences.navCollapsed);
    const panelCollapsed = Boolean(preferences.panelCollapsed);
    const panelWidth = Math.min(
        MAX_PANEL_WIDTH,
        Math.max(MIN_PANEL_WIDTH, preferences.panelWidth ?? DEFAULT_PANEL_WIDTH),
    );
    const [livePanelWidth, setLivePanelWidth] = useState<number | null>(null);
    const effectivePanelWidth = livePanelWidth ?? panelWidth;

    function startPanelResize(startX: number) {
        if (typeof window === 'undefined') return;
        const initialWidth = effectivePanelWidth;
        let latestWidth = initialWidth;

        function handlePointerMove(event: PointerEvent) {
            const delta = event.clientX - startX;
            latestWidth = Math.min(MAX_PANEL_WIDTH, Math.max(MIN_PANEL_WIDTH, initialWidth + delta));
            setLivePanelWidth(latestWidth);
        }

        function handlePointerUp() {
            window.removeEventListener('pointermove', handlePointerMove);
            window.removeEventListener('pointerup', handlePointerUp);
            setLivePanelWidth(null);
            handleUpdatePreferences({ panelWidth: latestWidth });
        }

        window.addEventListener('pointermove', handlePointerMove);
        window.addEventListener('pointerup', handlePointerUp);
    }

    return (
        <>
            <Head title="ChatGo — Messages" />

            <div className="flex h-dvh w-full overflow-hidden bg-slate-50 text-slate-900">
                {/* Section 1: Navigation Sidebar */}
                <NavigationSidebar
                    user={user}
                    activeSection={activeSection}
                    unreadCount={totalUnreadCount}
                    savedCount={savedMessages.length}
                    reverbConnected={reverbConnected}
                    loggingOut={loggingOut}
                    hiddenOnMobile={mobileViewingChat}
                    collapsed={navCollapsed}
                    onToggleCollapse={() => handleUpdatePreferences({ navCollapsed: !navCollapsed })}
                    onSelectSection={(section) => {
                        setActiveSection(section);
                        if (panelCollapsed) {
                            handleUpdatePreferences({ panelCollapsed: false });
                        }
                        if (section !== 'chats') {
                            // Keep selected conversation on desktop split view, reset only if mobile browses tabs
                            if (typeof window !== 'undefined' && window.innerWidth < 768) {
                                setSelectedId(null);
                            }
                        }
                    }}
                    onLogout={handleLogout}
                />

                {/* Section 2: Contextual Middle Sidebar (Collapsible & Resizable on Desktop) */}
                <div
                    style={{ ['--chat-panel-width' as string]: `${effectivePanelWidth}px` }}
                    className={`${mobileViewingChat ? 'hidden' : 'flex'} ${
                        panelCollapsed
                            ? 'md:hidden'
                            : 'md:flex md:w-[var(--chat-panel-width)] md:border-r md:border-slate-200'
                    } relative h-full w-full shrink-0`}
                >
                    {activeSection === 'chats' && (
                        <ConversationSidebar
                            user={user}
                            conversations={conversations}
                            filteredConversations={filteredConversations}
                            activeConversationId={selectedId}
                            mutedConversationIds={mutedConversationIds}
                            loading={loadingConversations}
                            error={conversationsError}
                            searchQuery={searchQuery}
                            filter={sidebarFilter}
                            totalUnreadCount={totalUnreadCount}
                            reverbConnected={reverbConnected}
                            loggingOut={loggingOut}
                            hiddenOnMobile={mobileViewingChat}
                            resolvePresence={resolvePresence}
                            otherParticipant={otherParticipant}
                            onSearchChange={setSearchQuery}
                            onFilterChange={setSidebarFilter}
                            onSelectConversation={(id) => {
                                setSelectedId(id);
                                markConversationReadLocal(id);
                            }}
                            onRetryLoad={() => void loadConversations()}
                            onOpenNewChat={() => setShowNewChat(true)}
                            onLogout={handleLogout}
                            onCollapseSidebar={() => handleUpdatePreferences({ panelCollapsed: true })}
                        />
                    )}

                    {activeSection === 'contacts' && (
                        <ContactsPanel
                            users={discoverUsers}
                            loading={loadingUsers}
                            error={usersError}
                            searchQuery={contactsSearch}
                            startingUserId={startingUserId}
                            resolvePresence={resolvePresence}
                            onSearchChange={setContactsSearch}
                            onRetry={() => void loadDiscoverUsers(contactsSearch)}
                            onStartChat={(id) => void handleStartConversation(id)}
                            onCollapseSidebar={() => handleUpdatePreferences({ panelCollapsed: true })}
                        />
                    )}

                    {activeSection === 'calls' && (
                        <CallsPanel
                            onGoToChats={() => setActiveSection('chats')}
                            onOpenNewChat={() => setShowNewChat(true)}
                            onCollapseSidebar={() => handleUpdatePreferences({ panelCollapsed: true })}
                        />
                    )}

                    {activeSection === 'saved' && (
                        <SavedPanel
                            savedMessages={savedMessages}
                            onOpenSavedMessage={(item) => {
                                setActiveSection('chats');
                                setSelectedId(item.conversation_id);
                                markConversationReadLocal(item.conversation_id);
                                setFocusMessageId(item.id);
                            }}
                            onRemoveSavedMessage={handleRemoveSavedMessage}
                            onCollapseSidebar={() => handleUpdatePreferences({ panelCollapsed: true })}
                        />
                    )}

                    {activeSection === 'settings' && (
                        <SettingsPanel
                            user={user}
                            reverbConnected={reverbConnected}
                            preferences={preferences}
                            mutedCount={mutedConversationIds.length}
                            loggingOut={loggingOut}
                            onUpdatePreferences={handleUpdatePreferences}
                            onClearMuted={() => {
                                setMutedConversationIds([]);
                                writeJsonStorage(mutedStorageKey, []);
                            }}
                            onLogout={handleLogout}
                            onCollapseSidebar={() => handleUpdatePreferences({ panelCollapsed: true })}
                        />
                    )}

                    {/* Subtle draggable width handle on desktop */}
                    <div
                        role="separator"
                        aria-orientation="vertical"
                        aria-label="Resize sidebar"
                        title="Drag to resize sidebar (double-click to reset)"
                        onPointerDown={(e) => {
                            e.preventDefault();
                            startPanelResize(e.clientX);
                        }}
                        onDoubleClick={() => handleUpdatePreferences({ panelWidth: DEFAULT_PANEL_WIDTH })}
                        className="absolute inset-y-0 -right-0.5 z-20 hidden w-1.5 cursor-col-resize transition-colors hover:bg-blue-400/50 md:block"
                    />
                </div>

                {/* Section 3: Main Chat Window */}
                <main className={`${selectedId === null ? 'hidden md:flex' : 'flex'} min-w-0 flex-1 flex-col`}>
                    {activeConversation ? (
                        <ConversationPanel
                            key={activeConversation.id}
                            conversation={activeConversation}
                            currentUser={user}
                            otherUser={otherParticipant(activeConversation)}
                            otherPresence={resolvePresence(otherParticipant(activeConversation))}
                            socketId={socketId}
                            preferences={preferences}
                            isMuted={mutedConversationIds.includes(activeConversation.id)}
                            savedMessageIds={savedMessageIds}
                            focusMessageId={focusMessageId}
                            sidebarCollapsed={panelCollapsed}
                            onClearFocusMessage={() => setFocusMessageId(null)}
                            onBackMobile={() => setSelectedId(null)}
                            onToggleSidebar={() => handleUpdatePreferences({ panelCollapsed: !panelCollapsed })}
                            onToggleMute={handleToggleMute}
                            onToggleSaveMessage={handleToggleSaveMessage}
                            onConversationActivity={handleConversationActivity}
                            onMarkConversationRead={markConversationReadLocal}
                        />
                    ) : (
                        <div className="flex flex-1 flex-col items-center justify-center bg-slate-50/70 px-6 text-center">
                            <BrandMark size="md" />
                            <h2 className="mt-4 text-lg font-semibold tracking-tight text-slate-900">
                                Welcome to ChatGo
                            </h2>
                            <p className="mt-1.5 max-w-sm text-sm text-slate-500">
                                Select a private conversation from the list or start a new 1-to-1 chat to message in
                                real time.
                            </p>
                            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                                {panelCollapsed && (
                                    <button
                                        type="button"
                                        onClick={() => handleUpdatePreferences({ panelCollapsed: false })}
                                        className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50"
                                    >
                                        Show sidebar
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => setShowNewChat(true)}
                                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-2xs transition hover:bg-blue-700"
                                >
                                    <svg className="size-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                                        <path d="M10.75 4.75a.75.75 0 0 0-1.5 0v4.5h-4.5a.75.75 0 0 0 0 1.5h4.5v4.5a.75.75 0 0 0 1.5 0v-4.5h4.5a.75.75 0 0 0 0-1.5h-4.5v-4.5Z" />
                                    </svg>
                                    <span>New Chat</span>
                                </button>
                            </div>
                        </div>
                    )}
                </main>
            </div>

            <NewChatModal
                open={showNewChat}
                query={userSearch}
                users={discoverUsers}
                loading={loadingUsers}
                error={usersError}
                startingUserId={startingUserId}
                resolvePresence={resolvePresence}
                onQueryChange={setUserSearch}
                onSelectUser={(id) => void handleStartConversation(id)}
                onRetry={() => void loadDiscoverUsers(userSearch)}
                onClose={() => {
                    if (startingUserId !== null) return;
                    setShowNewChat(false);
                    setUserSearch('');
                }}
            />
        </>
    );
}
