import { MessageActionsMenu, MessageInlineEditor } from '@/components/MessageActions';
import { MessageReactionsBar, ReactionPickerPopover } from '@/components/MessageReactions';
import {
    type ChatMessage,
    isMessageDeleted,
    isMessageEdited,
    MessageReplyQuote,
    myReactionForMessage,
} from '@/components/MessageReply';
import { formatSeenTime, timestamp } from '@/lib/chatFormat';

interface MessageBubbleProps {
    message: ChatMessage;
    currentUserId: number;
    own: boolean;
    isFirstInGroup: boolean;
    isLastInGroup: boolean;
    isSelected: boolean;
    isHighlighted: boolean;
    isMenuOpen: boolean;
    isReactionPickerOpen: boolean;
    isEditing: boolean;
    editDraft: string;
    savingEdit: boolean;
    editError: string | null;
    isLastSeenOwn: boolean;
    saved?: boolean;
    compact?: boolean;
    setRowRef: (el: HTMLDivElement | null) => void;
    onSelectToggle: () => void;
    onToggleMenu: () => void;
    onCloseMenu: () => void;
    onOpenReactionPicker: () => void;
    onCloseReactionPicker: () => void;
    onToggleReaction: (emoji: string) => void;
    onReply: () => void;
    onStartEdit: () => void;
    onEditDraftChange: (value: string) => void;
    onSaveEdit: () => void;
    onCancelEdit: () => void;
    onRequestDeleteForMe: () => void;
    onRequestDeleteForEveryone: () => void;
    onToggleSave?: () => void;
    onJumpToMessage: (targetMessageId: number) => void;
}

function ReceiptStatus({ message }: { message: ChatMessage }) {
    if (message.seen_at) {
        return (
            <span className="inline-flex items-center text-cyan-200" title="Seen" aria-label="Seen">
                <svg
                    className="h-3.5 w-4"
                    viewBox="0 0 20 14"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    aria-hidden="true"
                >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M1.5 7.5 5 11l6.5-8" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 8.5 10.5 11l7-8" />
                </svg>
            </span>
        );
    }

    if (message.delivered_at) {
        return (
            <span className="inline-flex items-center text-blue-200/85" title="Delivered" aria-label="Delivered">
                <svg
                    className="h-3.5 w-4"
                    viewBox="0 0 20 14"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    aria-hidden="true"
                >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M1.5 7.5 5 11l6.5-8" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 8.5 10.5 11l7-8" />
                </svg>
            </span>
        );
    }

    return (
        <span className="inline-flex items-center text-blue-200/75" title="Sent" aria-label="Sent">
            <svg
                className="h-3.5 w-3.5"
                viewBox="0 0 16 14"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                aria-hidden="true"
            >
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.5 7.5 6 11l7.5-8" />
            </svg>
        </span>
    );
}

function bubbleCornerClasses(own: boolean, isFirstInGroup: boolean, isLastInGroup: boolean): string {
    if (own) {
        return ['rounded-2xl', !isFirstInGroup ? 'rounded-tr-md' : '', !isLastInGroup ? 'rounded-br-md' : '']
            .filter(Boolean)
            .join(' ');
    }
    return ['rounded-2xl', !isFirstInGroup ? 'rounded-tl-md' : '', !isLastInGroup ? 'rounded-bl-md' : '']
        .filter(Boolean)
        .join(' ');
}

export function MessageBubble({
    message,
    currentUserId,
    own,
    isFirstInGroup,
    isLastInGroup,
    isSelected,
    isHighlighted,
    isMenuOpen,
    isReactionPickerOpen,
    isEditing,
    editDraft,
    savingEdit,
    editError,
    isLastSeenOwn,
    saved = false,
    compact = false,
    setRowRef,
    onSelectToggle,
    onToggleMenu,
    onCloseMenu,
    onOpenReactionPicker,
    onCloseReactionPicker,
    onToggleReaction,
    onReply,
    onStartEdit,
    onEditDraftChange,
    onSaveEdit,
    onCancelEdit,
    onRequestDeleteForMe,
    onRequestDeleteForEveryone,
    onToggleSave,
    onJumpToMessage,
}: MessageBubbleProps) {
    const deleted = isMessageDeleted(message);
    const edited = isMessageEdited(message);
    const myEmoji = myReactionForMessage(message, currentUserId);
    const showActionButton = !isEditing && (isSelected || isMenuOpen || isReactionPickerOpen);

    const topMargin = compact ? (isFirstInGroup ? 'mt-2' : 'mt-0.5') : isFirstInGroup ? 'mt-3' : 'mt-1';

    return (
        <div ref={setRowRef} className={`${topMargin} flex flex-col`}>
            <div className={`group flex w-full items-end gap-1.5 ${own ? 'justify-end' : 'justify-start'}`}>
                {own && !isEditing && (
                    <div className="relative flex shrink-0 items-center self-center">
                        <MessageActionsMenu
                            own={own}
                            deleted={deleted}
                            visible={showActionButton}
                            open={isMenuOpen}
                            onToggleOpen={onToggleMenu}
                            onClose={onCloseMenu}
                            onReact={deleted ? undefined : onOpenReactionPicker}
                            onReply={onReply}
                            onEdit={deleted ? undefined : onStartEdit}
                            saved={saved}
                            onToggleSave={onToggleSave}
                            onDeleteForMe={onRequestDeleteForMe}
                            onDeleteForEveryone={deleted ? undefined : onRequestDeleteForEveryone}
                        />
                        {isReactionPickerOpen && !deleted && (
                            <ReactionPickerPopover
                                activeEmoji={myEmoji}
                                own={own}
                                onSelect={onToggleReaction}
                                onClose={onCloseReactionPicker}
                            />
                        )}
                    </div>
                )}

                <div className={`flex max-w-[82%] flex-col sm:max-w-[70%] ${own ? 'items-end' : 'items-start'}`}>
                    <div
                        onClick={() => {
                            if (!isEditing) {
                                onSelectToggle();
                            }
                        }}
                        className={`relative px-3.5 py-2 transition ${bubbleCornerClasses(own, isFirstInGroup, isLastInGroup)} ${
                            own
                                ? deleted
                                    ? 'border border-blue-200 bg-blue-50/80 text-slate-500'
                                    : 'bg-blue-600 text-white shadow-xs'
                                : deleted
                                  ? 'border border-slate-200 bg-slate-50 text-slate-500'
                                  : 'border border-slate-200/80 bg-white text-slate-900 shadow-xs'
                        } ${isHighlighted ? 'ring-2 ring-blue-400 ring-offset-2' : ''}`}
                    >
                        {!deleted && message.reply_to_message_id ? (
                            <MessageReplyQuote
                                message={message}
                                currentUserId={currentUserId}
                                own={own}
                                onJump={onJumpToMessage}
                            />
                        ) : null}

                        {deleted ? (
                            <p
                                className={`flex items-center gap-1.5 text-sm italic ${
                                    own ? 'text-slate-600' : 'text-slate-500'
                                }`}
                            >
                                <svg
                                    className="h-3.5 w-3.5 shrink-0 opacity-75"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth={1.8}
                                    aria-hidden="true"
                                >
                                    <path
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        d="M18.364 18.364A9 9 0 0 0 5.636 5.636m12.728 12.728A9 9 0 0 1 5.636 5.636m12.728 12.728L5.636 5.636"
                                    />
                                </svg>
                                <span>This message was deleted</span>
                            </p>
                        ) : isEditing ? (
                            <MessageInlineEditor
                                draft={editDraft}
                                saving={savingEdit}
                                error={editError}
                                onChange={onEditDraftChange}
                                onSave={onSaveEdit}
                                onCancel={onCancelEdit}
                            />
                        ) : (
                            <p className="text-[14.5px] leading-relaxed wrap-break-word whitespace-pre-wrap">
                                {message.content}
                            </p>
                        )}

                        <div
                            className={`mt-1 flex items-center justify-end gap-1.5 text-[11px] ${
                                deleted ? 'text-slate-400' : own ? 'text-blue-100/90' : 'text-slate-400'
                            }`}
                        >
                            {edited && !deleted && (
                                <span className={own ? 'text-blue-100/85' : 'text-slate-400'}>Edited</span>
                            )}
                            <span>{timestamp(message.created_at)}</span>
                            {own && !deleted && <ReceiptStatus message={message} />}
                        </div>
                    </div>

                    {!deleted && message.reactions && message.reactions.length > 0 && (
                        <MessageReactionsBar
                            reactions={message.reactions}
                            currentUserId={currentUserId}
                            own={own}
                            onToggle={onToggleReaction}
                        />
                    )}
                </div>

                {!own && !isEditing && (
                    <div className="relative flex shrink-0 items-center self-center">
                        <MessageActionsMenu
                            own={own}
                            deleted={deleted}
                            visible={showActionButton}
                            open={isMenuOpen}
                            onToggleOpen={onToggleMenu}
                            onClose={onCloseMenu}
                            onReact={deleted ? undefined : onOpenReactionPicker}
                            onReply={onReply}
                            saved={saved}
                            onToggleSave={onToggleSave}
                            onDeleteForMe={onRequestDeleteForMe}
                        />
                        {isReactionPickerOpen && !deleted && (
                            <ReactionPickerPopover
                                activeEmoji={myEmoji}
                                own={own}
                                onSelect={onToggleReaction}
                                onClose={onCloseReactionPicker}
                            />
                        )}
                    </div>
                )}
            </div>

            {isLastSeenOwn && message.seen_at && (
                <div className="mt-1 flex justify-end pr-1">
                    <span className="text-[11px] font-medium text-slate-400">
                        Seen {formatSeenTime(message.seen_at)}
                    </span>
                </div>
            )}
        </div>
    );
}
