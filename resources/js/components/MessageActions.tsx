import { useEffect, useRef } from 'react';

interface MessageActionsMenuProps {
    own: boolean;
    deleted?: boolean;
    visible: boolean;
    open: boolean;
    onToggleOpen: () => void;
    onClose: () => void;
    onReact?: () => void;
    onReply: () => void;
    onEdit?: () => void;
    onDeleteForMe: () => void;
    onDeleteForEveryone?: () => void;
    saved?: boolean;
    onToggleSave?: () => void;
}

export function MessageActionsMenu({
    own,
    deleted = false,
    visible,
    open,
    onToggleOpen,
    onClose,
    onReact,
    onReply,
    onEdit,
    onDeleteForMe,
    onDeleteForEveryone,
    saved = false,
    onToggleSave,
}: MessageActionsMenuProps) {
    const containerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;

        function handlePointerDown(event: PointerEvent) {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                onClose();
            }
        }
        function handleKeyDown(event: KeyboardEvent) {
            if (event.key === 'Escape') {
                onClose();
            }
        }

        document.addEventListener('pointerdown', handlePointerDown);
        window.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('pointerdown', handlePointerDown);
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [open, onClose]);

    return (
        <div ref={containerRef} className="relative shrink-0">
            <button
                type="button"
                onClick={(event) => {
                    event.stopPropagation();
                    onToggleOpen();
                }}
                aria-label="Message options"
                aria-haspopup="menu"
                aria-expanded={open}
                title="Message options"
                className={`flex size-7 items-center justify-center rounded-full border border-slate-200/80 bg-white text-slate-500 shadow-2xs transition-opacity hover:border-blue-200 hover:bg-blue-50 hover:text-blue-600 focus:opacity-100 focus:outline-none ${
                    visible || open
                        ? 'opacity-100'
                        : 'pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100'
                }`}
            >
                <svg viewBox="0 0 20 20" fill="currentColor" className="size-3.5" aria-hidden="true">
                    <circle cx="10" cy="4.5" r="1.4" />
                    <circle cx="10" cy="10" r="1.4" />
                    <circle cx="10" cy="15.5" r="1.4" />
                </svg>
            </button>

            {open && (
                <div
                    role="menu"
                    aria-label="Message options menu"
                    onClick={(event) => event.stopPropagation()}
                    className={`absolute top-8 z-40 w-44 rounded-xl border border-slate-200 bg-white py-1 shadow-lg ${
                        own ? 'right-0' : 'left-0'
                    }`}
                >
                    {!deleted && onReact && (
                        <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                                onClose();
                                onReact();
                            }}
                            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                        >
                            <svg viewBox="0 0 20 20" fill="none" className="size-4 shrink-0" aria-hidden="true">
                                <circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.5" />
                                <circle cx="7.75" cy="8.75" r="0.85" fill="currentColor" />
                                <circle cx="12.25" cy="8.75" r="0.85" fill="currentColor" />
                                <path
                                    d="M7.25 11.75C7.9 13 8.85 13.5 10 13.5C11.15 13.5 12.1 13 12.75 11.75"
                                    stroke="currentColor"
                                    strokeWidth="1.5"
                                    strokeLinecap="round"
                                />
                            </svg>
                            <span>React</span>
                        </button>
                    )}

                    {!deleted && (
                        <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                                onClose();
                                onReply();
                            }}
                            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                        >
                            <svg viewBox="0 0 20 20" fill="none" className="size-4 shrink-0" aria-hidden="true">
                                <path
                                    d="M8.5 5.5L4 10L8.5 14.5M4.5 10H12C14.7614 10 17 12.2386 17 15V15.5"
                                    stroke="currentColor"
                                    strokeWidth="1.6"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                />
                            </svg>
                            <span>Reply</span>
                        </button>
                    )}

                    {own && !deleted && onEdit && (
                        <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                                onClose();
                                onEdit();
                            }}
                            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                        >
                            <svg viewBox="0 0 20 20" fill="none" className="size-4 shrink-0" aria-hidden="true">
                                <path
                                    d="M13.586 3.586a2 2 0 1 1 2.828 2.828l-9.192 9.192-3.536.707.707-3.536 9.193-9.191Z"
                                    stroke="currentColor"
                                    strokeWidth="1.5"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                />
                            </svg>
                            <span>Edit</span>
                        </button>
                    )}

                    {!deleted && onToggleSave && (
                        <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                                onClose();
                                onToggleSave();
                            }}
                            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                        >
                            <svg viewBox="0 0 20 20" fill="none" className="size-4 shrink-0" aria-hidden="true">
                                <path
                                    d="M5.5 3.75h9a1 1 0 0 1 1 1v12l-5.5-3.25L4.5 16.75v-12a1 1 0 0 1 1-1Z"
                                    stroke="currentColor"
                                    strokeWidth="1.5"
                                    strokeLinejoin="round"
                                    fill={saved ? 'currentColor' : 'none'}
                                />
                            </svg>
                            <span>{saved ? 'Unsave' : 'Save'}</span>
                        </button>
                    )}

                    {!deleted && <div className="my-1 border-t border-slate-100" />}

                    <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                            onClose();
                            onDeleteForMe();
                        }}
                        className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-red-50 hover:text-red-700"
                    >
                        <svg viewBox="0 0 20 20" fill="none" className="size-4 shrink-0" aria-hidden="true">
                            <path
                                d="M4.5 6h11m-9 0V4.75A1.25 1.25 0 0 1 7.75 3.5h4.5A1.25 1.25 0 0 1 13.5 4.75V6m-6 3v5.5m3-5.5v5.5m3-5.5v5.5M5.75 6l.75 9.75A1.5 1.5 0 0 0 8 17h4a1.5 1.5 0 0 0 1.5-1.25L14.25 6"
                                stroke="currentColor"
                                strokeWidth="1.5"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                        </svg>
                        <span>Delete for me</span>
                    </button>

                    {own && !deleted && onDeleteForEveryone && (
                        <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                                onClose();
                                onDeleteForEveryone();
                            }}
                            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-red-600 transition-colors hover:bg-red-50"
                        >
                            <svg viewBox="0 0 20 20" fill="none" className="size-4 shrink-0" aria-hidden="true">
                                <path
                                    d="M4.5 6h11m-9 0V4.75A1.25 1.25 0 0 1 7.75 3.5h4.5A1.25 1.25 0 0 1 13.5 4.75V6m-6 3v5.5m3-5.5v5.5m3-5.5v5.5M5.75 6l.75 9.75A1.5 1.5 0 0 0 8 17h4a1.5 1.5 0 0 0 1.5-1.25L14.25 6"
                                    stroke="currentColor"
                                    strokeWidth="1.5"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                />
                            </svg>
                            <span>Delete for everyone</span>
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}

interface MessageInlineEditorProps {
    draft: string;
    saving: boolean;
    error: string | null;
    onChange: (value: string) => void;
    onSave: () => void;
    onCancel: () => void;
}

export function MessageInlineEditor({ draft, saving, error, onChange, onSave, onCancel }: MessageInlineEditorProps) {
    const inputRef = useRef<HTMLTextAreaElement>(null);

    useEffect(() => {
        const element = inputRef.current;
        if (!element) return;
        element.focus();
        const length = element.value.length;
        element.setSelectionRange(length, length);
    }, []);

    const isMultiline = draft.includes('\n') || draft.length > 48;

    return (
        <div onClick={(event) => event.stopPropagation()} className="w-full min-w-[160px] space-y-1.5">
            <textarea
                ref={inputRef}
                rows={isMultiline ? 2 : 1}
                value={draft}
                disabled={saving}
                onChange={(event) => onChange(event.target.value)}
                onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                        event.preventDefault();
                        onCancel();
                    } else if (event.key === 'Enter' && !event.shiftKey) {
                        event.preventDefault();
                        if (draft.trim() && !saving) {
                            onSave();
                        }
                    }
                }}
                aria-label="Edit message content"
                className="w-full resize-none rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 text-[14px] leading-relaxed text-slate-900 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-300/40 disabled:opacity-70"
            />
            {error && (
                <p role="alert" className="rounded bg-red-50 px-2 py-1 text-[11px] font-medium text-red-700">
                    {error}
                </p>
            )}
            <div className="flex items-center justify-end gap-1.5">
                <button
                    type="button"
                    onClick={onCancel}
                    disabled={saving}
                    className="rounded-md bg-blue-700/60 px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-blue-700/80 disabled:opacity-50"
                >
                    Cancel
                </button>
                <button
                    type="button"
                    onClick={onSave}
                    disabled={saving || !draft.trim()}
                    className="rounded-md bg-white px-2.5 py-1 text-[11px] font-semibold text-blue-700 shadow-2xs transition-colors hover:bg-blue-50 disabled:opacity-50"
                >
                    {saving ? 'Saving...' : 'Save'}
                </button>
            </div>
        </div>
    );
}

interface DeleteMessageModalProps {
    mode: 'me' | 'everyone';
    own: boolean;
    alreadyDeletedForEveryone?: boolean;
    messageContent: string;
    deletingMode: 'me' | 'everyone' | null;
    error: string | null;
    onDeleteForMe: () => void;
    onDeleteForEveryone?: () => void;
    onCancel: () => void;
}

export function DeleteMessageModal({
    mode,
    own,
    alreadyDeletedForEveryone = false,
    messageContent,
    deletingMode,
    error,
    onDeleteForMe,
    onDeleteForEveryone,
    onCancel,
}: DeleteMessageModalProps) {
    const busy = deletingMode !== null;
    const isEveryone = mode === 'everyone' && own && !alreadyDeletedForEveryone && Boolean(onDeleteForEveryone);

    useEffect(() => {
        function handleKeyDown(event: KeyboardEvent) {
            if (event.key === 'Escape' && !busy) {
                onCancel();
            }
        }
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [busy, onCancel]);

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-message-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
        >
            <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
                <h2 id="delete-message-title" className="text-base font-bold text-slate-900">
                    {isEveryone ? 'Delete for everyone?' : 'Delete for you?'}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                    {isEveryone
                        ? 'This message will be replaced with "This message was deleted" for all participants.'
                        : alreadyDeletedForEveryone
                          ? 'This deleted message placeholder will be removed from your chat view.'
                          : 'This message will be removed from your chat view. Other participants will still see it.'}
                </p>

                <div className="mt-3 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2">
                    <p
                        className={`line-clamp-2 break-words text-xs ${
                            alreadyDeletedForEveryone ? 'italic text-slate-500' : 'text-slate-700'
                        }`}
                    >
                        {alreadyDeletedForEveryone ? 'This message was deleted' : messageContent}
                    </p>
                </div>

                {error && (
                    <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                        {error}
                    </p>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
                    <button
                        type="button"
                        onClick={onCancel}
                        disabled={busy}
                        className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
                    >
                        Cancel
                    </button>
                    {isEveryone ? (
                        <button
                            type="button"
                            onClick={onDeleteForEveryone}
                            disabled={busy}
                            className="rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50"
                        >
                            {deletingMode === 'everyone' ? 'Deleting...' : 'Delete for everyone'}
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={onDeleteForMe}
                            disabled={busy}
                            className="rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50"
                        >
                            {deletingMode === 'me' ? 'Deleting...' : 'Delete for me'}
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}
