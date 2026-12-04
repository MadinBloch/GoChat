import { initials } from '@/lib/chatFormat';

const AVATAR_TONES = [
    'bg-blue-100 text-blue-700 ring-blue-200/70',
    'bg-sky-100 text-sky-700 ring-sky-200/70',
    'bg-indigo-100 text-indigo-700 ring-indigo-200/70',
    'bg-cyan-100 text-cyan-700 ring-cyan-200/70',
    'bg-slate-100 text-slate-700 ring-slate-200/80',
] as const;

export function BrandMark({ size = 'md' }: { size?: 'sm' | 'md' }) {
    const boxClass = size === 'sm' ? 'size-8 rounded-xl' : 'size-12 rounded-2xl';
    const iconClass = size === 'sm' ? 'size-4' : 'size-6';

    return (
        <span className={`flex shrink-0 items-center justify-center bg-blue-600 text-white shadow-xs ${boxClass}`}>
            <svg viewBox="0 0 24 24" fill="none" className={iconClass} aria-hidden="true">
                <path
                    d="M5 6.75A2.75 2.75 0 0 1 7.75 4h8.5A2.75 2.75 0 0 1 19 6.75v5.5A2.75 2.75 0 0 1 16.25 15H11l-4.5 4v-4.3A2.75 2.75 0 0 1 5 12.5v-5.75Z"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinejoin="round"
                />
                <path d="M9 8.5h6M9 11.5h3.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
            </svg>
        </span>
    );
}

export function PresenceDot({ online, size = 'md' }: { online: boolean; size?: 'sm' | 'md' }) {
    const dotSize = size === 'sm' ? 'size-2.5' : 'size-3';
    return (
        <span
            aria-label={online ? 'Online' : 'Offline'}
            title={online ? 'Online' : 'Offline'}
            className={`absolute -right-0.5 -bottom-0.5 ${dotSize} rounded-full ring-2 ring-white ${
                online ? 'bg-emerald-500' : 'bg-slate-300'
            }`}
        />
    );
}

interface ChatAvatarProps {
    id: number;
    name: string;
    online: boolean;
    active?: boolean;
    primary?: boolean;
    size?: 'sm' | 'md' | 'lg';
}

export function ChatAvatar({ id, name, online, active = false, primary = false, size = 'md' }: ChatAvatarProps) {
    const sizeClass = size === 'sm' ? 'size-9 text-xs' : size === 'lg' ? 'size-11 text-sm' : 'size-10 text-[13px]';
    const toneClass =
        primary || active ? 'bg-blue-600 text-white ring-blue-600' : AVATAR_TONES[Math.abs(id) % AVATAR_TONES.length];

    return (
        <div
            className={`relative flex shrink-0 items-center justify-center rounded-full font-bold ring-1 ${sizeClass} ${toneClass}`}
        >
            <span>{initials(name)}</span>
            <PresenceDot online={online} size={size === 'sm' ? 'sm' : 'md'} />
        </div>
    );
}
