import {
    type ChangeEvent,
    type FormEvent,
    type KeyboardEvent,
    type RefObject,
    useEffect,
    useRef,
    useState,
} from 'react';
import { type ChatMessage, ReplyComposerBar } from '@/components/MessageReply';
import type { PendingAttachment } from '@/types/chat';

export const COMPOSER_EMOJIS = [
    '👍',
    '😂',
    '❤️',
    '😮',
    '😢',
    '🔥',
    '🙏',
    '👏',
    '🎉',
    '😊',
    '🤔',
    '👀',
    '💯',
    '✨',
    '🤝',
] as const;

interface MessageComposerProps {
    draft: string;
    sending: boolean;
    error: string | null;
    unavailableTargetNotice: string | null;
    replyingTo: ChatMessage | null;
    pendingAttachment: PendingAttachment | null;
    currentUserId: number;
    enterToSend?: boolean;
    inputRef?: RefObject<HTMLTextAreaElement | null>;
    onDraftChange: (value: string) => void;
    onSelectAttachment: (attachment: PendingAttachment | null) => void;
    onSend: (e: FormEvent) => void;
    onCancelReply: () => void;
    onDismissUnavailableNotice: () => void;
    onEscape?: () => void;
}

function formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function MessageComposer({
    draft,
    sending,
    error,
    unavailableTargetNotice,
    replyingTo,
    pendingAttachment,
    currentUserId,
    enterToSend = true,
    inputRef,
    onDraftChange,
    onSelectAttachment,
    onSend,
    onCancelReply,
    onDismissUnavailableNotice,
    onEscape,
}: MessageComposerProps) {
    const [emojiTrayOpen, setEmojiTrayOpen] = useState(false);
    const emojiWrapperRef = useRef<HTMLDivElement | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const imageInputRef = useRef<HTMLInputElement | null>(null);

    useEffect(() => {
        if (!emojiTrayOpen || typeof document === 'undefined') {
            return;
        }
        function handleOutside(event: MouseEvent) {
            if (emojiWrapperRef.current && !emojiWrapperRef.current.contains(event.target as Node)) {
                setEmojiTrayOpen(false);
            }
        }
        document.addEventListener('mousedown', handleOutside);
        return () => document.removeEventListener('mousedown', handleOutside);
    }, [emojiTrayOpen]);

    // Auto-resize multiline textarea smoothly up to 128px.
    useEffect(() => {
        const el = inputRef?.current;
        if (!el) return;
        el.style.height = 'auto';
        el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
    }, [draft, inputRef]);

    function insertEmoji(emoji: string) {
        const el = inputRef?.current;
        if (el && typeof el.selectionStart === 'number' && typeof el.selectionEnd === 'number') {
            const start = el.selectionStart;
            const end = el.selectionEnd;
            const next = `${draft.slice(0, start)}${emoji}${draft.slice(end)}`;
            onDraftChange(next);
            setEmojiTrayOpen(false);
            if (typeof window !== 'undefined') {
                window.requestAnimationFrame(() => {
                    el.focus();
                    const caret = start + emoji.length;
                    el.setSelectionRange(caret, caret);
                });
            }
            return;
        }
        onDraftChange(`${draft}${emoji}`);
        setEmojiTrayOpen(false);
        inputRef?.current?.focus();
    }

    function handleFilePicked(event: ChangeEvent<HTMLInputElement>, kind: 'file' | 'image') {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;

        if (pendingAttachment?.previewUrl && typeof URL !== 'undefined') {
            URL.revokeObjectURL(pendingAttachment.previewUrl);
        }

        const previewUrl =
            kind === 'image' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
                ? URL.createObjectURL(file)
                : null;

        onSelectAttachment({
            name: file.name,
            size: file.size,
            kind,
            previewUrl,
        });
        inputRef?.current?.focus();
    }

    function clearAttachment() {
        if (pendingAttachment?.previewUrl && typeof URL !== 'undefined') {
            URL.revokeObjectURL(pendingAttachment.previewUrl);
        }
        onSelectAttachment(null);
    }

    function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
        if (event.key === 'Escape') {
            setEmojiTrayOpen(false);
            onEscape?.();
            return;
        }
        if (event.key === 'Enter') {
            const submitByEnter = enterToSend ? !event.shiftKey : event.metaKey || event.ctrlKey;
            if (submitByEnter) {
                event.preventDefault();
                if (!sending && (draft.trim() || pendingAttachment)) {
                    onSend(event);
                }
            }
        }
    }

    const canSend = !sending && Boolean(draft.trim() || pendingAttachment);

    return (
        <footer className="shrink-0 border-t border-slate-200 bg-white">
            {error && (
                <div className="border-b border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-700 sm:px-6">
                    {error}
                </div>
            )}

            {unavailableTargetNotice && (
                <div className="flex items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800 sm:px-6">
                    <span>{unavailableTargetNotice}</span>
                    <button
                        type="button"
                        onClick={onDismissUnavailableNotice}
                        className="font-semibold text-amber-900 hover:underline"
                    >
                        Dismiss
                    </button>
                </div>
            )}

            {replyingTo && (
                <ReplyComposerBar replyingTo={replyingTo} currentUserId={currentUserId} onCancel={onCancelReply} />
            )}

            {pendingAttachment && (
                <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/80 px-4 py-2 sm:px-6">
                    <div className="flex min-w-0 items-center gap-2.5">
                        {pendingAttachment.previewUrl ? (
                            <img
                                src={pendingAttachment.previewUrl}
                                alt={pendingAttachment.name}
                                className="size-10 shrink-0 rounded-lg border border-slate-200 object-cover"
                            />
                        ) : (
                            <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-blue-600">
                                <svg
                                    className="size-5"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth={1.8}
                                    aria-hidden="true"
                                >
                                    <path
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        d="m18.375 12.739-7.693 7.693a4.5 4.5 0 0 1-6.364-6.364l10.94-10.94A3 3 0 1 1 19.5 7.372L8.552 18.32m.009-.01-.01.01m5.699-9.941-7.81 7.81a1.5 1.5 0 0 0 2.112 2.13"
                                    />
                                </svg>
                            </div>
                        )}
                        <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-slate-800">{pendingAttachment.name}</p>
                            <p className="text-[11px] text-slate-500">
                                {formatFileSize(pendingAttachment.size)} · Sends as attachment reference text
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={clearAttachment}
                        aria-label="Remove selected attachment"
                        className="rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-200/70 hover:text-slate-800"
                    >
                        Remove
                    </button>
                </div>
            )}

            <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                aria-hidden="true"
                onChange={(e) => handleFilePicked(e, 'file')}
            />
            <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                aria-hidden="true"
                onChange={(e) => handleFilePicked(e, 'image')}
            />

            <form onSubmit={onSend} className="flex items-end gap-2 px-3 py-2.5 sm:px-5 sm:py-3">
                <div className="flex shrink-0 items-center gap-1 pb-0.5">
                    <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        aria-label="Attach file"
                        title="Attach file"
                        className="inline-flex size-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                    >
                        <svg
                            className="size-4.5"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={1.8}
                            aria-hidden="true"
                        >
                            <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                d="m18.375 12.739-7.693 7.693a4.5 4.5 0 0 1-6.364-6.364l10.94-10.94A3 3 0 1 1 19.5 7.372L8.552 18.32m.009-.01-.01.01m5.699-9.941-7.81 7.81a1.5 1.5 0 0 0 2.112 2.13"
                            />
                        </svg>
                    </button>

                    <button
                        type="button"
                        onClick={() => imageInputRef.current?.click()}
                        aria-label="Attach image"
                        title="Attach image"
                        className="inline-flex size-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                    >
                        <svg
                            className="size-4.5"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={1.8}
                            aria-hidden="true"
                        >
                            <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                d="m2.25 15.75 5.159-5.159a2.25 2.25 0 0 1 3.182 0l5.159 5.159m-1.5-1.5 1.409-1.409a2.25 2.25 0 0 1 3.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 0 0 1.5-1.5V6a1.5 1.5 0 0 0-1.5-1.5H3.75A1.5 1.5 0 0 0 2.25 6v12a1.5 1.5 0 0 0 1.5 1.5Zm10.5-11.25h.008v.008h-.008V8.25Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z"
                            />
                        </svg>
                    </button>

                    <div ref={emojiWrapperRef} className="relative">
                        <button
                            type="button"
                            onClick={() => setEmojiTrayOpen((open) => !open)}
                            aria-label="Open emoji picker"
                            aria-expanded={emojiTrayOpen}
                            title="Emoji picker"
                            className={`inline-flex size-9 items-center justify-center rounded-xl border transition ${
                                emojiTrayOpen
                                    ? 'border-blue-300 bg-blue-50 text-blue-600'
                                    : 'border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100 hover:text-slate-800'
                            }`}
                        >
                            <svg
                                className="size-4.5"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth={1.8}
                                aria-hidden="true"
                            >
                                <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    d="M15.182 15.182a4.5 4.5 0 0 1-6.364 0M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM9.75 9.75c0 .414-.168.75-.375.75S9 10.164 9 9.75 9.168 9 9.375 9s.375.336.375.75Zm-.375 0h.008v.015h-.008V9.75Zm5.625 0c0 .414-.168.75-.375.75s-.375-.336-.375-.75.168-.75.375-.75.375.336.375.75Zm-.375 0h.008v.015h-.008V9.75Z"
                                />
                            </svg>
                        </button>

                        {emojiTrayOpen && (
                            <div
                                role="dialog"
                                aria-label="Emoji picker"
                                className="absolute bottom-full left-0 z-30 mb-2 grid w-56 grid-cols-5 gap-1 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl"
                            >
                                {COMPOSER_EMOJIS.map((emoji) => (
                                    <button
                                        key={emoji}
                                        type="button"
                                        onClick={() => insertEmoji(emoji)}
                                        className="flex size-9 items-center justify-center rounded-xl text-lg transition hover:bg-slate-100"
                                    >
                                        {emoji}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                <textarea
                    ref={inputRef}
                    rows={1}
                    value={draft}
                    disabled={sending}
                    onChange={(e) => onDraftChange(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder={replyingTo ? 'Type your reply...' : 'Type a message...'}
                    aria-label="Message input"
                    className="max-h-32 min-h-10 min-w-0 flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15 focus:outline-none disabled:opacity-60"
                />

                <button
                    type="submit"
                    disabled={!canSend}
                    aria-label="Send message"
                    className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 text-sm font-medium text-white shadow-2xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                >
                    <span className="hidden sm:inline">{sending ? 'Sending...' : 'Send'}</span>
                    <svg className="size-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                        <path d="M3.105 2.288a.75.75 0 0 0-.826.95l1.414 4.926A1.5 1.5 0 0 0 5.135 9.25h6.115a.75.75 0 0 1 0 1.5H5.135a1.5 1.5 0 0 0-1.442 1.086l-1.414 4.926a.75.75 0 0 0 .826.95 28.897 28.897 0 0 0 15.293-7.155.75.75 0 0 0 0-1.114A28.897 28.897 0 0 0 3.105 2.288Z" />
                    </svg>
                </button>
            </form>
        </footer>
    );
}
