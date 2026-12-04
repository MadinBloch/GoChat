import { BrandMark, ChatAvatar } from '@/components/ChatAvatar';
import type { NavSection, User } from '@/types/chat';

interface NavigationSidebarProps {
    user: User;
    activeSection: NavSection;
    unreadCount: number;
    savedCount: number;
    reverbConnected: boolean;
    loggingOut: boolean;
    hiddenOnMobile: boolean;
    collapsed?: boolean;
    onToggleCollapse?: () => void;
    onSelectSection: (section: NavSection) => void;
    onLogout: () => void;
}

interface NavItemConfig {
    id: NavSection;
    label: string;
    badge?: number;
}

function NavIcon({ id, active }: { id: NavSection; active: boolean }) {
    const strokeClass = active ? 'text-blue-600' : 'text-slate-500';
    switch (id) {
        case 'chats':
            return (
                <svg
                    className={`size-5 shrink-0 ${strokeClass}`}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.8}
                    aria-hidden="true"
                >
                    <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M8.625 12a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0H8.25m4.125 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0H12m4.125 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 0 1-2.555-.337A5.972 5.972 0 0 1 5.41 20.97a5.969 5.969 0 0 1-.474-.065 4.48 4.48 0 0 0 .978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25Z"
                    />
                </svg>
            );
        case 'contacts':
            return (
                <svg
                    className={`size-5 shrink-0 ${strokeClass}`}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.8}
                    aria-hidden="true"
                >
                    <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z"
                    />
                </svg>
            );
        case 'calls':
            return (
                <svg
                    className={`size-5 shrink-0 ${strokeClass}`}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.8}
                    aria-hidden="true"
                >
                    <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 0 0 2.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 0 1-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 0 0-1.091-.852H4.5A2.25 2.25 0 0 0 2.25 4.5v2.25Z"
                    />
                </svg>
            );
        case 'saved':
            return (
                <svg
                    className={`size-5 shrink-0 ${strokeClass}`}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.8}
                    aria-hidden="true"
                >
                    <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M17.593 3.322c1.1.128 1.907 1.077 1.907 2.185V21L12 17.25 4.5 21V5.507c0-1.108.806-2.057 1.907-2.185a48.507 48.507 0 0 1 11.186 0Z"
                    />
                </svg>
            );
        case 'settings':
            return (
                <svg
                    className={`size-5 shrink-0 ${strokeClass}`}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.8}
                    aria-hidden="true"
                >
                    <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28Z"
                    />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                </svg>
            );
    }
}

export function NavigationSidebar({
    user,
    activeSection,
    unreadCount,
    savedCount,
    reverbConnected,
    loggingOut,
    hiddenOnMobile,
    collapsed = false,
    onToggleCollapse,
    onSelectSection,
    onLogout,
}: NavigationSidebarProps) {
    const items: NavItemConfig[] = [
        { id: 'chats', label: 'Chats', badge: unreadCount > 0 ? unreadCount : undefined },
        { id: 'contacts', label: 'Contacts' },
        { id: 'calls', label: 'Calls' },
        { id: 'saved', label: 'Saved', badge: savedCount > 0 ? savedCount : undefined },
        { id: 'settings', label: 'Settings' },
    ];

    return (
        <>
            {/* Desktop Navigation Sidebar */}
            <nav
                aria-label="Primary navigation"
                className={`hidden h-full shrink-0 flex-col border-r border-slate-200 bg-slate-50/70 transition-[width] duration-200 md:flex ${
                    collapsed ? 'w-[72px]' : 'w-56'
                }`}
            >
                <div
                    className={`flex h-16 items-center border-b border-slate-200/80 bg-white ${
                        collapsed ? 'justify-center px-2' : 'justify-between px-4'
                    }`}
                >
                    {!collapsed ? (
                        <>
                            <div className="flex min-w-0 items-center gap-2.5">
                                <BrandMark size="md" />
                                <div className="min-w-0">
                                    <span className="block text-sm font-bold tracking-tight text-slate-900">
                                        ChatGo
                                    </span>
                                    <span className="flex items-center gap-1.5 text-[11px] text-slate-500">
                                        <span
                                            className={`size-1.5 rounded-full ${
                                                reverbConnected ? 'bg-emerald-500' : 'bg-amber-500'
                                            }`}
                                        />
                                        {reverbConnected ? 'Live sync' : 'Reconnecting'}
                                    </span>
                                </div>
                            </div>
                            {onToggleCollapse && (
                                <button
                                    type="button"
                                    onClick={onToggleCollapse}
                                    aria-label="Collapse navigation"
                                    title="Collapse navigation"
                                    className="inline-flex size-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                                >
                                    <svg
                                        className="size-4"
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth={1.8}
                                        aria-hidden="true"
                                    >
                                        <path
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            d="m18.75 4.5-7.5 7.5 7.5 7.5m-6-15L5.25 12l7.5 7.5"
                                        />
                                    </svg>
                                </button>
                            )}
                        </>
                    ) : (
                        <button
                            type="button"
                            onClick={onToggleCollapse}
                            aria-label="Expand navigation"
                            title="Expand navigation"
                            className="flex flex-col items-center justify-center rounded-xl p-1 transition hover:bg-slate-100"
                        >
                            <BrandMark size="sm" />
                        </button>
                    )}
                </div>

                <div className={`flex-1 space-y-1 ${collapsed ? 'p-2' : 'p-3'}`}>
                    {items.map((item) => {
                        const active = activeSection === item.id;
                        return (
                            <button
                                key={item.id}
                                type="button"
                                onClick={() => onSelectSection(item.id)}
                                title={collapsed ? item.label : undefined}
                                aria-label={item.label}
                                aria-current={active ? 'page' : undefined}
                                className={`relative flex w-full items-center rounded-xl text-sm font-medium transition ${
                                    collapsed ? 'justify-center px-2 py-2.5' : 'justify-between px-3 py-2.5'
                                } ${
                                    active
                                        ? 'bg-blue-50 text-blue-700 ring-1 ring-blue-200/70'
                                        : 'text-slate-600 hover:bg-white hover:text-slate-900'
                                }`}
                            >
                                <span className={`flex items-center ${collapsed ? '' : 'gap-3'}`}>
                                    <NavIcon id={item.id} active={active} />
                                    {!collapsed && <span>{item.label}</span>}
                                </span>
                                {item.badge !== undefined &&
                                    (collapsed ? (
                                        <span className="absolute top-1.5 right-1.5 inline-flex size-4 items-center justify-center rounded-full bg-blue-600 text-[9px] font-bold text-white">
                                            {item.badge > 9 ? '9+' : item.badge}
                                        </span>
                                    ) : (
                                        <span
                                            className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
                                                active ? 'bg-blue-600 text-white' : 'bg-slate-200/80 text-slate-700'
                                            }`}
                                        >
                                            {item.badge > 99 ? '99+' : item.badge}
                                        </span>
                                    ))}
                            </button>
                        );
                    })}
                </div>

                <div className={`border-t border-slate-200/80 bg-white ${collapsed ? 'p-2' : 'p-3'}`}>
                    {collapsed ? (
                        <div className="flex flex-col items-center gap-2">
                            <div title={`${user.name} (Online)`}>
                                <ChatAvatar id={user.id} name={user.name} online={true} size="sm" />
                            </div>
                            <button
                                type="button"
                                onClick={onLogout}
                                disabled={loggingOut}
                                title="Log out"
                                aria-label="Log out"
                                className="inline-flex size-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-red-600 disabled:opacity-50"
                            >
                                <svg
                                    className="size-4"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth={1.8}
                                    aria-hidden="true"
                                >
                                    <path
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        d="M15.75 9V5.25A2.25 2.25 0 0 0 13.5 3h-6a2.25 2.25 0 0 0-2.25 2.25v13.5A2.25 2.25 0 0 0 7.5 21h6a2.25 2.25 0 0 0 2.25-2.25V15m3 0 3-3m0 0-3-3m3 3H9"
                                    />
                                </svg>
                            </button>
                        </div>
                    ) : (
                        <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-2.5 py-2 ring-1 ring-slate-200/60">
                            <div className="flex min-w-0 items-center gap-2.5">
                                <ChatAvatar id={user.id} name={user.name} online={true} size="sm" />
                                <div className="min-w-0">
                                    <p className="truncate text-xs font-semibold text-slate-900">{user.name}</p>
                                    <p className="text-[11px] font-medium text-emerald-600">Online</p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={onLogout}
                                disabled={loggingOut}
                                title="Log out"
                                aria-label="Log out"
                                className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white hover:text-red-600 disabled:opacity-50"
                            >
                                <svg
                                    className="size-4"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth={1.8}
                                    aria-hidden="true"
                                >
                                    <path
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        d="M15.75 9V5.25A2.25 2.25 0 0 0 13.5 3h-6a2.25 2.25 0 0 0-2.25 2.25v13.5A2.25 2.25 0 0 0 7.5 21h6a2.25 2.25 0 0 0 2.25-2.25V15m3 0 3-3m0 0-3-3m3 3H9"
                                    />
                                </svg>
                            </button>
                        </div>
                    )}
                </div>
            </nav>

            {/* Mobile Bottom Navigation */}
            {!hiddenOnMobile && (
                <nav
                    aria-label="Mobile navigation"
                    className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t border-slate-200 bg-white px-2 md:hidden"
                >
                    {items.map((item) => {
                        const active = activeSection === item.id;
                        return (
                            <button
                                key={item.id}
                                type="button"
                                onClick={() => onSelectSection(item.id)}
                                aria-current={active ? 'page' : undefined}
                                className={`relative flex flex-1 flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-medium transition ${
                                    active ? 'text-blue-600' : 'text-slate-500'
                                }`}
                            >
                                <NavIcon id={item.id} active={active} />
                                <span>{item.label}</span>
                                {item.badge !== undefined && (
                                    <span className="absolute top-1 right-1/4 inline-flex min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-semibold text-white">
                                        {item.badge > 99 ? '99+' : item.badge}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </nav>
            )}
        </>
    );
}
