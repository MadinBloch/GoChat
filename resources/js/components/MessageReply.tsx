export interface ChatParticipant {
    id: number;
    name: string;
    email: string;
    is_online: boolean;
    last_seen_at: string | null;
}

export interface ReactionSummary {
    emoji: string;
    count: number;
    user_ids: number[];
}

export interface ReplyMessagePreview {
    id: number;
    content: string;
    sender: ChatParticipant | null;
    deleted_at?: string | null;
    created_at: string;
}

export interface ChatMessage {
    id: number;
    content: string;
    sender: ChatParticipant;
    reply_to_message_id?: number | null;
    reply_to?: ReplyMessagePreview | null;
    reactions?: ReactionSummary[];
    delivered_at: string | null;
    seen_at: string | null;
    edited_at?: string | null;
    deleted_at?: string | null;
    created_at: string;
}

export interface BroadcastChatMessage extends ChatMessage {
    conversation_id: number;
    updated_at: string;
}

export function replySenderLabel(
    sender: Pick<ChatParticipant, 'id' | 'name'> | null | undefined,
    currentUserId: number,
) {
    if (!sender) return 'Unknown user';
    if (sender.id === currentUserId) return 'You';
    return sender.name || 'Unknown user';
}

export function isMessageEdited(message: Pick<ChatMessage, 'edited_at' | 'deleted_at'>): boolean {
    if (isMessageDeleted(message)) return false;
    return message.edited_at !== null && message.edited_at !== undefined && message.edited_at !== '';
}

export function isMessageDeleted(message: Pick<ChatMessage, 'deleted_at'>): boolean {
    return message.deleted_at !== null && message.deleted_at !== undefined && message.deleted_at !== '';
}

export function myReactionForMessage(message: Pick<ChatMessage, 'reactions'>, currentUserId: number): string | null {
    const reactions = message.reactions ?? [];
    for (const reaction of reactions) {
        if (reaction.user_ids.includes(currentUserId)) {
            return reaction.emoji;
        }
    }
    return null;
}

export function normalizeBroadcastMessage(incoming: BroadcastChatMessage): ChatMessage {
    return {
        id: incoming.id,
        content: incoming.content,
        sender: incoming.sender,
        reply_to_message_id: incoming.reply_to_message_id ?? null,
        reply_to: incoming.reply_to ?? null,
        reactions: incoming.reactions ?? [],
        delivered_at: incoming.delivered_at,
        seen_at: incoming.seen_at,
        edited_at: incoming.edited_at ?? null,
        deleted_at: incoming.deleted_at ?? null,
        created_at: incoming.created_at,
    };
}

export function applyUpdatedMessage(messages: ChatMessage[], updated: ChatMessage): ChatMessage[] {
    return messages.map((message) => {
        if (message.id === updated.id) {
            return {
                ...message,
                content: updated.content,
                edited_at: updated.edited_at ?? null,
                deleted_at: updated.deleted_at ?? message.deleted_at ?? null,
                reply_to_message_id: updated.reply_to_message_id ?? message.reply_to_message_id ?? null,
                reply_to: updated.reply_to !== undefined ? updated.reply_to : message.reply_to,
                reactions: updated.reactions ?? message.reactions ?? [],
                delivered_at: updated.delivered_at ?? message.delivered_at,
                seen_at: updated.seen_at ?? message.seen_at,
            };
        }

        if (message.reply_to && message.reply_to.id === updated.id) {
            return {
                ...message,
                reply_to: {
                    ...message.reply_to,
                    content: updated.content,
                },
            };
        }

        return message;
    });
}

export function applyMessageReactions(
    messages: ChatMessage[],
    messageId: number,
    reactions: ReactionSummary[],
): ChatMessage[] {
    return messages.map((message) => (message.id === messageId ? { ...message, reactions } : message));
}

export function applyDeletedForEveryoneMessage(messages: ChatMessage[], deletedMessage: ChatMessage): ChatMessage[] {
    const deletedAt = deletedMessage.deleted_at ?? new Date().toISOString();

    return messages.map((message) => {
        if (message.id === deletedMessage.id) {
            return {
                ...message,
                content: '',
                edited_at: null,
                deleted_at: deletedAt,
                reply_to: null,
                reactions: [],
            };
        }

        if (message.reply_to && message.reply_to.id === deletedMessage.id) {
            return {
                ...message,
                reply_to: {
                    ...message.reply_to,
                    content: '',
                    deleted_at: deletedAt,
                },
            };
        }

        return message;
    });
}

export function removeDeletedMessage(messages: ChatMessage[], deletedId: number): ChatMessage[] {
    return messages
        .filter((message) => message.id !== deletedId)
        .map((message) => {
            if (message.reply_to && message.reply_to.id === deletedId) {
                return {
                    ...message,
                    reply_to: null,
                };
            }
            return message;
        });
}

export function buildMessagePayload(content: string, replyingTo: Pick<ChatMessage, 'id'> | null) {
    const payload: { content: string; reply_to_message_id?: number } = { content };
    if (replyingTo) {
        payload.reply_to_message_id = replyingTo.id;
    }
    return payload;
}

interface MessageReplyQuoteProps {
    message: ChatMessage;
    currentUserId: number;
    own: boolean;
    onJump: (messageId: number) => void;
}

export function MessageReplyQuote({ message, currentUserId, own, onJump }: MessageReplyQuoteProps) {
    const replyTarget = message.reply_to ?? null;

    if (replyTarget) {
        const senderLabel = replySenderLabel(replyTarget.sender, currentUserId);
        const targetDeleted = isMessageDeleted(replyTarget);
        return (
            <button
                type="button"
                onClick={(event) => {
                    event.stopPropagation();
                    onJump(replyTarget.id);
                }}
                className={`mb-2 block w-full rounded-lg border-l-4 px-2.5 py-1.5 text-left transition ${
                    own
                        ? 'border-blue-200 bg-blue-700/60 text-white hover:bg-blue-700/80'
                        : 'border-blue-600 bg-blue-50/80 text-slate-800 hover:bg-blue-100/70'
                }`}
                aria-label={`Jump to original message from ${senderLabel}`}
            >
                <p className={`truncate text-[11px] font-semibold ${own ? 'text-blue-100' : 'text-blue-700'}`}>
                    {senderLabel}
                </p>
                <p
                    className={`line-clamp-2 break-words text-xs ${targetDeleted ? 'italic opacity-85' : ''} ${
                        own ? 'text-blue-50/95' : 'text-slate-600'
                    }`}
                >
                    {targetDeleted ? 'This message was deleted' : replyTarget.content || 'Original message unavailable'}
                </p>
            </button>
        );
    }

    if (message.reply_to_message_id !== null && message.reply_to_message_id !== undefined) {
        return (
            <div
                className={`mb-2 rounded-lg border-l-4 px-2.5 py-1.5 text-left ${
                    own
                        ? 'border-blue-300/70 bg-blue-700/50 text-blue-100'
                        : 'border-slate-300 bg-slate-100 text-slate-500'
                }`}
                aria-label="Original message unavailable"
            >
                <p className="text-xs italic">Original message unavailable</p>
            </div>
        );
    }

    return null;
}

interface ReplyComposerBarProps {
    replyingTo: ChatMessage;
    currentUserId: number;
    onCancel: () => void;
}

export function ReplyComposerBar({ replyingTo, currentUserId, onCancel }: ReplyComposerBarProps) {
    const senderLabel = replySenderLabel(replyingTo.sender, currentUserId);

    return (
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-blue-50/50 px-4 py-2">
            <div className="min-w-0 flex-1 rounded-lg border-l-4 border-blue-600 bg-white px-3 py-1.5 shadow-xs">
                <p className="truncate text-xs font-semibold text-blue-700">Replying to {senderLabel}</p>
                <p className="truncate text-xs text-slate-600">{replyingTo.content}</p>
            </div>
            <button
                type="button"
                onClick={onCancel}
                aria-label="Cancel reply"
                title="Cancel reply"
                className="flex size-7 shrink-0 items-center justify-center rounded-full text-slate-500 transition hover:bg-blue-100/80 hover:text-slate-800"
            >
                ×
            </button>
        </div>
    );
}
