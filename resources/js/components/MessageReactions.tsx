import { useEffect, useRef } from 'react';
import type { ReactionSummary } from './MessageReply';

export const QUICK_REACTION_EMOJIS = ['👍', '😂', '😮', '😢', '🔥'] as const;

interface ReactionPickerPopoverProps {
    activeEmoji: string | null;
    own: boolean;
    onSelect: (emoji: string) => void;
    onClose: () => void;
}

export function ReactionPickerPopover({ activeEmoji, own, onSelect, onClose }: ReactionPickerPopoverProps) {
    const pickerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        function handleKeyDown(event: KeyboardEvent) {
            if (event.key === 'Escape') {
                onClose();
            }
        }
        function handlePointerDown(event: PointerEvent) {
            if (pickerRef.current && !pickerRef.current.contains(event.target as Node)) {
                onClose();
            }
        }
        window.addEventListener('keydown', handleKeyDown);
        document.addEventListener('pointerdown', handlePointerDown);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            document.removeEventListener('pointerdown', handlePointerDown);
        };
    }, [onClose]);

    return (
        <div
            ref={pickerRef}
            role="listbox"
            aria-label="Choose a reaction"
            onClick={(event) => event.stopPropagation()}
            className={`absolute -top-11 z-30 flex items-center gap-0.5 rounded-full border border-slate-200 bg-white px-1.5 py-1 shadow-md ${
                own ? 'right-0' : 'left-0'
            }`}
        >
            {QUICK_REACTION_EMOJIS.map((emoji) => {
                const active = activeEmoji === emoji;
                return (
                    <button
                        key={emoji}
                        type="button"
                        aria-label={`React with ${emoji}`}
                        aria-pressed={active}
                        onClick={() => onSelect(emoji)}
                        className={`flex size-8 items-center justify-center rounded-full text-base transition-colors hover:bg-blue-50 ${
                            active ? 'bg-blue-100 ring-1 ring-blue-500' : ''
                        }`}
                    >
                        {emoji}
                    </button>
                );
            })}
        </div>
    );
}

interface MessageReactionsBarProps {
    reactions: ReactionSummary[];
    currentUserId: number;
    own: boolean;
    onToggle: (emoji: string) => void;
}

export function MessageReactionsBar({ reactions, currentUserId, own, onToggle }: MessageReactionsBarProps) {
    if (reactions.length === 0) return null;

    return (
        <div
            className={`mt-1 flex flex-wrap items-center gap-1 ${own ? 'justify-end' : 'justify-start'}`}
            aria-label="Message reactions"
        >
            {reactions.map((reaction) => {
                const reactedByMe = reaction.user_ids.includes(currentUserId);
                return (
                    <button
                        key={reaction.emoji}
                        type="button"
                        onClick={(event) => {
                            event.stopPropagation();
                            onToggle(reaction.emoji);
                        }}
                        aria-pressed={reactedByMe}
                        aria-label={`Toggle ${reaction.emoji} reaction (${reaction.count})`}
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium transition-colors ${
                            reactedByMe
                                ? 'border-blue-500 bg-blue-50 text-blue-700'
                                : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/60'
                        }`}
                    >
                        <span className="leading-none">{reaction.emoji}</span>
                        <span className="text-[11px] tabular-nums">{reaction.count}</span>
                    </button>
                );
            })}
        </div>
    );
}
