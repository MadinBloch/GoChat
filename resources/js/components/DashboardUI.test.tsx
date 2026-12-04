import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vite-plus/test';
import type { ChatMessage, ChatParticipant, Conversation, DiscoverUser, User } from '@/types/chat';
import { ChatAvatar } from './ChatAvatar';
import { ChatHeader } from './ChatHeader';
import { ConversationSidebar } from './ConversationSidebar';
import { MessageBubble } from './MessageBubble';
import { MessageComposer } from './MessageComposer';
import { NavigationSidebar } from './NavigationSidebar';
import { NewChatModal } from './NewChatModal';
import { CallsPanel, ContactsPanel, SavedPanel, SettingsPanel } from './SidebarPanels';

const currentUser: User = {
    id: 1,
    name: 'Alice Wonder',
    email: 'alice@example.com',
};

const aliceParticipant: ChatParticipant = {
    id: 1,
    name: 'Alice Wonder',
    email: 'alice@example.com',
    is_online: true,
    last_seen_at: null,
};

const bobParticipant: ChatParticipant = {
    id: 2,
    name: 'Bob Builder',
    email: 'bob@example.com',
    is_online: true,
    last_seen_at: '2026-12-04T10:00:00Z',
};

const sampleConversation: Conversation = {
    id: 10,
    participant_one: aliceParticipant,
    participant_two: bobParticipant,
    unread_count: 3,
    last_message: {
        id: 101,
        sender_id: 2,
        content: 'See you soon!',
        deleted_at: null,
        created_at: '2026-12-04T10:15:00Z',
    },
    updated_at: '2026-12-04T10:15:00Z',
};

describe('ChatAvatar', () => {
    it('renders initials and online presence dot when online', () => {
        const onlineHtml = renderToStaticMarkup(<ChatAvatar id={2} name="Bob Builder" online={true} />);
        expect(onlineHtml).toContain('BB');
        expect(onlineHtml).toContain('bg-emerald-500');

        const offlineHtml = renderToStaticMarkup(<ChatAvatar id={2} name="Bob Builder" online={false} />);
        expect(offlineHtml).toContain('BB');
        expect(offlineHtml).not.toContain('bg-emerald-500');
    });
});

describe('NavigationSidebar and section panels', () => {
    it('renders navigation sections, ChatGo brand, and logged-in user profile', () => {
        const html = renderToStaticMarkup(
            <NavigationSidebar
                user={currentUser}
                activeSection="chats"
                unreadCount={4}
                savedCount={2}
                reverbConnected={true}
                loggingOut={false}
                hiddenOnMobile={false}
                onSelectSection={vi.fn()}
                onLogout={vi.fn()}
            />,
        );
        expect(html).toContain('ChatGo');
        expect(html).toContain('Chats');
        expect(html).toContain('Contacts');
        expect(html).toContain('Calls');
        expect(html).toContain('Saved');
        expect(html).toContain('Settings');
        expect(html).toContain('Alice Wonder');
        expect(html).toContain('Online');
        expect(html).toContain('>4<');
        expect(html).toContain('>2<');

        const collapsedHtml = renderToStaticMarkup(
            <NavigationSidebar
                user={currentUser}
                activeSection="chats"
                unreadCount={4}
                savedCount={0}
                reverbConnected={true}
                loggingOut={false}
                hiddenOnMobile={false}
                collapsed={true}
                onToggleCollapse={vi.fn()}
                onSelectSection={vi.fn()}
                onLogout={vi.fn()}
            />,
        );
        expect(collapsedHtml).toContain('Expand navigation');
        expect(collapsedHtml).toContain('w-[72px]');
    });

    it('renders Contacts, Calls, Saved, and Settings panels without fake data', () => {
        const contactsHtml = renderToStaticMarkup(
            <ContactsPanel
                users={[
                    {
                        id: 2,
                        name: 'Bob Builder',
                        email: 'bob@example.com',
                        is_online: true,
                        last_seen_at: null,
                    },
                ]}
                loading={false}
                error={null}
                searchQuery=""
                startingUserId={null}
                resolvePresence={(u) => ({ is_online: u.is_online, last_seen_at: u.last_seen_at })}
                onSearchChange={vi.fn()}
                onRetry={vi.fn()}
                onStartChat={vi.fn()}
            />,
        );
        expect(contactsHtml).toContain('Bob Builder');
        expect(contactsHtml).toContain('Message');

        const callsHtml = renderToStaticMarkup(<CallsPanel onGoToChats={vi.fn()} onOpenNewChat={vi.fn()} />);
        expect(callsHtml).toContain('No recent calls');
        expect(callsHtml).toContain('Open Chats');

        const savedHtml = renderToStaticMarkup(
            <SavedPanel
                savedMessages={[
                    {
                        id: 50,
                        conversation_id: 10,
                        contact_name: 'Bob Builder',
                        sender_name: 'Bob Builder',
                        content: 'Saved note here',
                        created_at: '2026-12-04T10:15:00Z',
                        saved_at: '2026-12-04T10:16:00Z',
                    },
                ]}
                onOpenSavedMessage={vi.fn()}
                onRemoveSavedMessage={vi.fn()}
            />,
        );
        expect(savedHtml).toContain('Saved note here');
        expect(savedHtml).toContain('View in chat');

        const settingsHtml = renderToStaticMarkup(
            <SettingsPanel
                user={currentUser}
                reverbConnected={true}
                preferences={{ enterToSend: true, compactDensity: false }}
                mutedCount={1}
                loggingOut={false}
                onUpdatePreferences={vi.fn()}
                onClearMuted={vi.fn()}
                onLogout={vi.fn()}
            />,
        );
        expect(settingsHtml).toContain('Enter sends message');
        expect(settingsHtml).toContain('Compact message spacing');
        expect(settingsHtml).toContain('Unmute all');
    });
});

describe('ConversationSidebar', () => {
    const baseProps = {
        user: currentUser,
        conversations: [sampleConversation],
        filteredConversations: [sampleConversation],
        activeConversationId: 10,
        mutedConversationIds: [10],
        loading: false,
        error: null,
        searchQuery: '',
        filter: 'all' as const,
        totalUnreadCount: 3,
        reverbConnected: true,
        loggingOut: false,
        hiddenOnMobile: false,
        resolvePresence: (p: ChatParticipant) => ({ is_online: p.is_online, last_seen_at: p.last_seen_at }),
        otherParticipant: (c: Conversation) =>
            c.participant_one.id === currentUser.id ? c.participant_two : c.participant_one,
        onSearchChange: vi.fn(),
        onFilterChange: vi.fn(),
        onSelectConversation: vi.fn(),
        onRetryLoad: vi.fn(),
        onOpenNewChat: vi.fn(),
        onLogout: vi.fn(),
    };

    it('renders New Chat button, muted state, unread badge, and conversation preview', () => {
        const html = renderToStaticMarkup(<ConversationSidebar {...baseProps} />);
        expect(html).toContain('New Chat');
        expect(html).toContain('Bob Builder');
        expect(html).toContain('See you soon!');
        expect(html).toContain('aria-label="Muted"');
        expect(html).toContain('Unread');
        expect(html).toContain('>3<');
    });

    it('renders loading, error, and empty states properly', () => {
        const loadingHtml = renderToStaticMarkup(<ConversationSidebar {...baseProps} loading={true} />);
        expect(loadingHtml).toContain('Loading conversations');

        const errorHtml = renderToStaticMarkup(
            <ConversationSidebar {...baseProps} error="Unable to load conversations." />,
        );
        expect(errorHtml).toContain('Unable to load conversations.');
        expect(errorHtml).toContain('Try again');

        const unreadEmptyHtml = renderToStaticMarkup(
            <ConversationSidebar {...baseProps} filteredConversations={[]} filter="unread" totalUnreadCount={0} />,
        );
        expect(unreadEmptyHtml).toContain('No unread conversations');

        const noChatsHtml = renderToStaticMarkup(
            <ConversationSidebar {...baseProps} conversations={[]} filteredConversations={[]} />,
        );
        expect(noChatsHtml).toContain('No conversations yet');
        expect(noChatsHtml).toContain('Start a chat');
    });
});

describe('ChatHeader', () => {
    it('shows typing indicator, online/offline status, search bar, and settings button', () => {
        const typingHtml = renderToStaticMarkup(
            <ChatHeader
                participant={bobParticipant}
                presence={{ is_online: true, last_seen_at: null }}
                isTyping={true}
                searchOpen={true}
                searchQuery="hello"
                matchCount={2}
                activeMatchIndex={0}
                sidebarCollapsed={true}
                onBackMobile={vi.fn()}
                onToggleSidebar={vi.fn()}
                onToggleSearch={vi.fn()}
                onSearchQueryChange={vi.fn()}
            />,
        );
        expect(typingHtml).toContain('Bob Builder');
        expect(typingHtml).toContain('typing');
        expect(typingHtml).toContain('Back to conversations');
        expect(typingHtml).toContain('aria-label="Show sidebar"');
        expect(typingHtml).toContain('aria-label="Search messages"');
        expect(typingHtml).toContain('aria-label="Conversation settings"');
        expect(typingHtml).toContain('1 of 2');

        const offlineTimestampHtml = renderToStaticMarkup(
            <ChatHeader
                participant={bobParticipant}
                presence={{ is_online: false, last_seen_at: '2026-12-04T10:00:00Z' }}
                isTyping={false}
                onBackMobile={vi.fn()}
            />,
        );
        expect(offlineTimestampHtml).toContain('Last seen ');
        expect(offlineTimestampHtml).toContain('Offline');
    });
});

describe('MessageBubble', () => {
    const baseMessage: ChatMessage = {
        id: 200,
        content: 'Hello Bob!',
        sender: aliceParticipant,
        reply_to_message_id: null,
        reply_to: null,
        reactions: [{ emoji: '👍', count: 1, user_ids: [2] }],
        delivered_at: '2026-12-04T10:01:00Z',
        seen_at: '2026-12-04T10:02:00Z',
        edited_at: '2026-12-04T10:01:30Z',
        deleted_at: null,
        created_at: '2026-12-04T10:00:00Z',
    };

    const baseBubbleProps = {
        message: baseMessage,
        currentUserId: 1,
        own: true,
        isFirstInGroup: true,
        isLastInGroup: true,
        isSelected: false,
        isHighlighted: false,
        isMenuOpen: false,
        isReactionPickerOpen: false,
        isEditing: false,
        editDraft: 'Hello Bob!',
        savingEdit: false,
        editError: null,
        isLastSeenOwn: true,
        setRowRef: vi.fn(),
        onSelectToggle: vi.fn(),
        onToggleMenu: vi.fn(),
        onCloseMenu: vi.fn(),
        onOpenReactionPicker: vi.fn(),
        onCloseReactionPicker: vi.fn(),
        onToggleReaction: vi.fn(),
        onReply: vi.fn(),
        onStartEdit: vi.fn(),
        onEditDraftChange: vi.fn(),
        onSaveEdit: vi.fn(),
        onCancelEdit: vi.fn(),
        onRequestDeleteForMe: vi.fn(),
        onRequestDeleteForEveryone: vi.fn(),
        onJumpToMessage: vi.fn(),
    };

    it('renders edited label, seen receipt ticks, seen caption, and reactions for own messages', () => {
        const html = renderToStaticMarkup(<MessageBubble {...baseBubbleProps} />);
        expect(html).toContain('Hello Bob!');
        expect(html).toContain('Edited');
        expect(html).toContain('aria-label="Seen"');
        expect(html).toContain('Seen ');
        expect(html).toContain('👍');
    });

    it('renders deleted placeholder when deleted_at is set and inline editor when editing', () => {
        const deletedHtml = renderToStaticMarkup(
            <MessageBubble
                {...baseBubbleProps}
                message={{ ...baseMessage, content: 'This message was deleted', deleted_at: '2026-12-04T10:03:00Z' }}
                isLastSeenOwn={false}
            />,
        );
        expect(deletedHtml).toContain('This message was deleted');
        expect(deletedHtml).not.toContain('Edited');

        const editingHtml = renderToStaticMarkup(<MessageBubble {...baseBubbleProps} isEditing={true} />);
        expect(editingHtml).toContain('Save');
        expect(editingHtml).toContain('Cancel');
    });
});

describe('MessageComposer and NewChatModal', () => {
    it('renders attachment, image, emoji picker, multiline textarea, reply bar, and pending file preview', () => {
        const replyTarget: ChatMessage = {
            id: 99,
            content: 'Original question',
            sender: bobParticipant,
            delivered_at: null,
            seen_at: null,
            created_at: '2026-12-04T09:50:00Z',
        };
        const html = renderToStaticMarkup(
            <MessageComposer
                draft="My reply"
                sending={false}
                error="Send failed"
                unavailableTargetNotice="Original message unavailable"
                replyingTo={replyTarget}
                pendingAttachment={{ name: 'notes.pdf', size: 2048, kind: 'file', previewUrl: null }}
                currentUserId={1}
                onDraftChange={vi.fn()}
                onSelectAttachment={vi.fn()}
                onSend={vi.fn()}
                onCancelReply={vi.fn()}
                onDismissUnavailableNotice={vi.fn()}
            />,
        );
        expect(html).toContain('Send failed');
        expect(html).toContain('Original message unavailable');
        expect(html).toContain('Replying to');
        expect(html).toContain('Original question');
        expect(html).toContain('notes.pdf');
        expect(html).toContain('2 KB');
        expect(html).toContain('aria-label="Attach file"');
        expect(html).toContain('aria-label="Attach image"');
        expect(html).toContain('aria-label="Open emoji picker"');
        expect(html).toContain('<textarea');
        expect(html).toContain('Send');
    });

    it('renders NewChatModal user rows and handles closed state', () => {
        const closedHtml = renderToStaticMarkup(
            <NewChatModal
                open={false}
                query=""
                users={[]}
                loading={false}
                error={null}
                startingUserId={null}
                resolvePresence={() => ({ is_online: false, last_seen_at: null })}
                onQueryChange={vi.fn()}
                onSelectUser={vi.fn()}
                onRetry={vi.fn()}
                onClose={vi.fn()}
            />,
        );
        expect(closedHtml).toBe('');

        const candidate: DiscoverUser = {
            id: 3,
            name: 'Charlie Chaplin',
            email: 'charlie@example.com',
            is_online: true,
            last_seen_at: null,
        };
        const openHtml = renderToStaticMarkup(
            <NewChatModal
                open={true}
                query=""
                users={[candidate]}
                loading={false}
                error={null}
                startingUserId={null}
                resolvePresence={() => ({ is_online: true, last_seen_at: null })}
                onQueryChange={vi.fn()}
                onSelectUser={vi.fn()}
                onRetry={vi.fn()}
                onClose={vi.fn()}
            />,
        );
        expect(openHtml).toContain('New conversation');
        expect(openHtml).toContain('Charlie Chaplin');
        expect(openHtml).toContain('charlie@example.com');
        expect(openHtml).toContain('Online');
    });
});
