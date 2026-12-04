export interface ChatParticipant {
    id: number;
    name: string;
    email: string;
    is_online: boolean;
    last_seen_at: string | null;
}

export interface ReplyMessagePreview {
    id: number;
    content: string;
    sender: ChatParticipant | null;
    created_at: string;
}

export interface ChatMessage {
    id: number;
    content: string;
    sender: ChatParticipant;
    reply_to_message_id?: number | null;
    reply_to?: ReplyMessagePreview | null;
    delivered_at: string | null;
    seen_at: string | null;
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

export function normalizeBroadcastMessage(incoming: BroadcastChatMessage): ChatMessage {
    return {
        id: incoming.id,
        content: incoming.content,
        sender: incoming.sender,
        reply_to_message_id: incoming.reply_to_message_id ?? null,
        reply_to: incoming.reply_to ?? null,
        delivered_at: incoming.delivered_at,
        seen_at: incoming.seen_at,
        created_at: incoming.created_at,
    };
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
        return (
            <button
                type="button"
                onClick={(event) => {
                    event.stopPropagation();
                    onJump(replyTarget.id);
                }}
                className={`mb-1.5 block w-full rounded border-l-4 px-2.5 py-1.5 text-left transition hover:brightness-95 ${
                    own ? 'border-emerald-600 bg-[#c7eec0]/80' : 'border-emerald-500 bg-slate-100'
                }`}
                aria-label={`Jump to original message from ${senderLabel}`}
            >
                <p className="truncate text-[11px] font-semibold text-emerald-700">{senderLabel}</p>
                <p className="line-clamp-2 break-words text-xs text-slate-600">
                    {replyTarget.content || 'Original message unavailable'}
                </p>
            </button>
        );
    }

    if (message.reply_to_message_id !== null && message.reply_to_message_id !== undefined) {
        return (
            <div
                className={`mb-1.5 rounded border-l-4 px-2.5 py-1.5 text-left ${
                    own ? 'border-emerald-600/60 bg-[#c7eec0]/60' : 'border-slate-300 bg-slate-100'
                }`}
                aria-label="Original message unavailable"
            >
                <p className="text-xs italic text-slate-500">Original message unavailable</p>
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
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-3 py-2">
            <div className="min-w-0 flex-1 rounded border-l-4 border-emerald-600 bg-white px-2.5 py-1.5 shadow-xs">
                <p className="truncate text-xs font-semibold text-emerald-700">Replying to {senderLabel}</p>
                <p className="truncate text-xs text-slate-600">{replyingTo.content}</p>
            </div>
            <button
                type="button"
                onClick={onCancel}
                aria-label="Cancel reply"
                title="Cancel reply"
                className="flex size-7 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-200 hover:text-slate-700"
            >
                ×
            </button>
        </div>
    );
}
