import { useEffect, useRef } from 'react';

interface MessageActionsMenuProps {
    own: boolean;
    visible: boolean;
    onReply: () => void;
    onEdit?: () => void;
}

export function MessageActionsMenu({ own, visible, onReply, onEdit }: MessageActionsMenuProps) {
    return (
        <div
            role="toolbar"
            aria-label="Message actions"
            className={`flex shrink-0 items-center gap-0.5 rounded-full border border-slate-200/90 bg-white p-0.5 shadow-sm transition-opacity ${
                visible
                    ? 'opacity-100'
                    : 'pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100'
            }`}
        >
            <button
                type="button"
                onClick={(event) => {
                    event.stopPropagation();
                    onReply();
                }}
                aria-label="Reply to message"
                title="Reply"
                className="flex size-7 items-center justify-center rounded-full text-slate-500 transition hover:bg-blue-50 hover:text-blue-600 focus:bg-blue-50 focus:text-blue-600 focus:outline-none"
            >
                <svg viewBox="0 0 20 20" fill="none" className="size-3.5" aria-hidden="true">
                    <path
                        d="M8.5 5.5L4 10L8.5 14.5M4.5 10H12C14.7614 10 17 12.2386 17 15V15.5"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                </svg>
            </button>

            {own && onEdit && (
                <button
                    type="button"
                    onClick={(event) => {
                        event.stopPropagation();
                        onEdit();
                    }}
                    aria-label="Edit message"
                    title="Edit"
                    className="flex size-7 items-center justify-center rounded-full text-slate-500 transition hover:bg-blue-50 hover:text-blue-600 focus:bg-blue-50 focus:text-blue-600 focus:outline-none"
                >
                    <svg viewBox="0 0 20 20" fill="none" className="size-3.5" aria-hidden="true">
                        <path
                            d="M13.586 3.586a2 2 0 1 1 2.828 2.828l-9.192 9.192-3.536.707.707-3.536 9.193-9.191Z"
                            stroke="currentColor"
                            strokeWidth="1.6"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        />
                    </svg>
                </button>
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

    return (
        <div onClick={(event) => event.stopPropagation()} className="min-w-[210px] space-y-2 sm:min-w-[260px]">
            <textarea
                ref={inputRef}
                rows={2}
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
                className="w-full resize-none rounded-xl border border-blue-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-300/40 disabled:opacity-70"
            />
            {error && (
                <p role="alert" className="rounded-md bg-red-50 px-2 py-1 text-[11px] font-medium text-red-700">
                    {error}
                </p>
            )}
            <div className="flex items-center justify-end gap-1.5">
                <button
                    type="button"
                    onClick={onCancel}
                    disabled={saving}
                    className="rounded-lg bg-blue-700/60 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-blue-700/80 disabled:opacity-50"
                >
                    Cancel
                </button>
                <button
                    type="button"
                    onClick={onSave}
                    disabled={saving || !draft.trim()}
                    className="rounded-lg bg-white px-3 py-1 text-xs font-semibold text-blue-700 shadow-xs transition hover:bg-blue-50 disabled:opacity-50"
                >
                    {saving ? 'Saving...' : 'Save'}
                </button>
            </div>
        </div>
    );
}
