import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vite-plus/test';
import {
    BroadcastChatMessage,
    ChatMessage,
    ChatParticipant,
    MessageReplyQuote,
    ReplyComposerBar,
    applyDeletedForEveryoneMessage,
    applyMessageReactions,
    applyUpdatedMessage,
    buildMessagePayload,
    isMessageDeleted,
    isMessageEdited,
    myReactionForMessage,
    normalizeBroadcastMessage,
    removeDeletedMessage,
    replySenderLabel,
} from './MessageReply';

const alice: ChatParticipant = {
    id: 1,
    name: 'Alice',
    email: 'alice@example.com',
    is_online: true,
    last_seen_at: null,
};

const bob: ChatParticipant = {
    id: 2,
    name: 'Bob',
    email: 'bob@example.com',
    is_online: false,
    last_seen_at: '2026-12-04T10:00:00Z',
};

function makeMessage(overrides: Partial<ChatMessage> = {}): ChatMessage {
    return {
        id: 10,
        content: 'Hello there',
        sender: alice,
        reply_to_message_id: null,
        reply_to: null,
        delivered_at: null,
        seen_at: null,
        created_at: '2026-12-04T12:00:00Z',
        ...overrides,
    };
}

describe('MessageReply helpers', () => {
    it('formats reply sender labels for own, other, and missing senders', () => {
        expect(replySenderLabel(alice, 1)).toBe('You');
        expect(replySenderLabel(bob, 1)).toBe('Bob');
        expect(replySenderLabel(null, 1)).toBe('Unknown user');
    });

    it('builds message payloads with and without reply_to_message_id', () => {
        expect(buildMessagePayload('Plain hello', null)).toEqual({ content: 'Plain hello' });

        const target = makeMessage({ id: 42, sender: bob });
        expect(buildMessagePayload('Reply text', target)).toEqual({
            content: 'Reply text',
            reply_to_message_id: 42,
        });
    });

    it('preserves reply metadata when normalizing broadcast messages', () => {
        const incoming: BroadcastChatMessage = {
            id: 55,
            conversation_id: 7,
            content: 'Got it!',
            sender: bob,
            reply_to_message_id: 10,
            reply_to: {
                id: 10,
                content: 'Are you free?',
                sender: alice,
                created_at: '2026-12-04T11:55:00Z',
            },
            delivered_at: null,
            seen_at: null,
            created_at: '2026-12-04T12:01:00Z',
            updated_at: '2026-12-04T12:01:00Z',
        };

        const normalized = normalizeBroadcastMessage(incoming);
        expect(normalized.reply_to_message_id).toBe(10);
        expect(normalized.reply_to?.content).toBe('Are you free?');
        expect(normalized.reply_to?.sender?.name).toBe('Alice');

        const standalone: BroadcastChatMessage = {
            ...incoming,
            id: 56,
            reply_to_message_id: undefined,
            reply_to: undefined,
        };
        const normalizedStandalone = normalizeBroadcastMessage(standalone);
        expect(normalizedStandalone.reply_to_message_id).toBeNull();
        expect(normalizedStandalone.reply_to).toBeNull();
        expect(normalizedStandalone.edited_at).toBeNull();
    });

    it('detects edited messages and updates matching messages and reply previews', () => {
        const original = makeMessage({ id: 10, content: 'Initial', sender: alice, edited_at: null });
        const reply = makeMessage({
            id: 11,
            content: 'Replying to initial',
            sender: bob,
            reply_to_message_id: 10,
            reply_to: {
                id: 10,
                content: 'Initial',
                sender: alice,
                created_at: original.created_at,
            },
        });

        expect(isMessageEdited(original)).toBe(false);

        const updated: ChatMessage = {
            ...original,
            content: 'Edited content',
            edited_at: '2026-12-04T12:05:00Z',
        };
        expect(isMessageEdited(updated)).toBe(true);

        const next = applyUpdatedMessage([original, reply], updated);
        expect(next[0].content).toBe('Edited content');
        expect(next[0].edited_at).toBe('2026-12-04T12:05:00Z');
        expect(next[1].reply_to?.content).toBe('Edited content');
    });

    it('removes deleted messages and clears reply_to preview safely on replies', () => {
        const original = makeMessage({ id: 10, content: 'Initial', sender: alice });
        const reply = makeMessage({
            id: 11,
            content: 'Replying to initial',
            sender: bob,
            reply_to_message_id: 10,
            reply_to: {
                id: 10,
                content: 'Initial',
                sender: alice,
                created_at: original.created_at,
            },
        });

        const afterDelete = removeDeletedMessage([original, reply], 10);
        expect(afterDelete).toHaveLength(1);
        expect(afterDelete[0].id).toBe(11);
        expect(afterDelete[0].reply_to_message_id).toBe(10);
        expect(afterDelete[0].reply_to).toBeNull();
    });

    it('marks deleted-for-everyone messages and updates reply previews', () => {
        const original = makeMessage({
            id: 10,
            content: 'Original text',
            sender: alice,
            edited_at: '2026-12-04T12:02:00Z',
        });
        const reply = makeMessage({
            id: 11,
            content: 'Reply text',
            sender: bob,
            reply_to_message_id: 10,
            reply_to: {
                id: 10,
                content: 'Original text',
                sender: alice,
                deleted_at: null,
                created_at: original.created_at,
            },
        });

        const afterEveryone = applyDeletedForEveryoneMessage([original, reply], {
            ...original,
            content: '',
            deleted_at: '2026-12-04T12:10:00Z',
        });

        expect(afterEveryone).toHaveLength(2);
        expect(isMessageDeleted(afterEveryone[0])).toBe(true);
        expect(isMessageEdited(afterEveryone[0])).toBe(false);
        expect(afterEveryone[0].content).toBe('');
        expect(afterEveryone[1].reply_to?.content).toBe('');
        expect(afterEveryone[1].reply_to?.deleted_at).toBe('2026-12-04T12:10:00Z');
    });

    it('updates message reactions and finds the current user reaction', () => {
        const msg = makeMessage({ id: 10, content: 'Nice!', sender: alice, reactions: [] });
        const updated = applyMessageReactions([msg], 10, [{ emoji: '🔥', count: 2, user_ids: [1, 2] }]);

        expect(updated[0].reactions).toHaveLength(1);
        expect(myReactionForMessage(updated[0], 1)).toBe('🔥');
        expect(myReactionForMessage(updated[0], 99)).toBeNull();
    });
});

describe('MessageReplyQuote', () => {
    it('renders nothing for messages without a reply target', () => {
        const html = renderToStaticMarkup(
            <MessageReplyQuote message={makeMessage()} currentUserId={1} own={true} onJump={vi.fn()} />,
        );
        expect(html).toBe('');
    });

    it('renders original preview for replies to incoming and outgoing messages', () => {
        const replyToIncoming = makeMessage({
            id: 21,
            sender: alice,
            reply_to_message_id: 15,
            reply_to: {
                id: 15,
                content: 'Incoming message text',
                sender: bob,
                created_at: '2026-12-04T11:50:00Z',
            },
        });

        const incomingHtml = renderToStaticMarkup(
            <MessageReplyQuote message={replyToIncoming} currentUserId={1} own={true} onJump={vi.fn()} />,
        );
        expect(incomingHtml).toContain('Jump to original message from Bob');
        expect(incomingHtml).toContain('Bob');
        expect(incomingHtml).toContain('Incoming message text');

        const replyToOwn = makeMessage({
            id: 22,
            sender: alice,
            reply_to_message_id: 10,
            reply_to: {
                id: 10,
                content: 'My earlier message',
                sender: alice,
                created_at: '2026-12-04T11:45:00Z',
            },
        });

        const ownHtml = renderToStaticMarkup(
            <MessageReplyQuote message={replyToOwn} currentUserId={1} own={true} onJump={vi.fn()} />,
        );
        expect(ownHtml).toContain('Jump to original message from You');
        expect(ownHtml).toContain('You');
        expect(ownHtml).toContain('My earlier message');
    });

    it('renders a safe fallback when the original message is unavailable or deleted', () => {
        const unavailableReply = makeMessage({
            id: 23,
            reply_to_message_id: 99,
            reply_to: null,
        });

        const html = renderToStaticMarkup(
            <MessageReplyQuote message={unavailableReply} currentUserId={1} own={false} onJump={vi.fn()} />,
        );
        expect(html).toContain('Original message unavailable');
        expect(html).not.toContain('<button');
    });

    it('renders deleted placeholder when reply_to was deleted for everyone', () => {
        const replyToDeleted = makeMessage({
            id: 25,
            reply_to_message_id: 12,
            reply_to: {
                id: 12,
                content: '',
                sender: bob,
                deleted_at: '2026-12-04T12:08:00Z',
                created_at: '2026-12-04T11:42:00Z',
            },
        });

        const html = renderToStaticMarkup(
            <MessageReplyQuote message={replyToDeleted} currentUserId={1} own={true} onJump={vi.fn()} />,
        );
        expect(html).toContain('Bob');
        expect(html).toContain('This message was deleted');
    });

    it('handles missing sender on reply_to safely without throwing', () => {
        const replyWithoutSender = makeMessage({
            id: 24,
            reply_to_message_id: 11,
            reply_to: {
                id: 11,
                content: 'Orphaned sender message',
                sender: null,
                created_at: '2026-12-04T11:40:00Z',
            },
        });

        const html = renderToStaticMarkup(
            <MessageReplyQuote message={replyWithoutSender} currentUserId={1} own={false} onJump={vi.fn()} />,
        );
        expect(html).toContain('Unknown user');
        expect(html).toContain('Orphaned sender message');
    });
});

describe('ReplyComposerBar', () => {
    it('renders active reply target details and cancel control', () => {
        const target = makeMessage({ id: 30, sender: bob, content: 'Can you confirm?' });
        const html = renderToStaticMarkup(
            <ReplyComposerBar replyingTo={target} currentUserId={1} onCancel={vi.fn()} />,
        );

        expect(html).toContain('Replying to Bob');
        expect(html).toContain('Can you confirm?');
        expect(html).toContain('aria-label="Cancel reply"');
    });
});
