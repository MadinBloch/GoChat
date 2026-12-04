import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vite-plus/test';
import { MessageReactionsBar, QUICK_REACTION_EMOJIS, ReactionPickerPopover } from './MessageReactions';
import type { ReactionSummary } from './MessageReply';

describe('ReactionPickerPopover', () => {
    it('renders the five quick emoji choices and highlights the active reaction', () => {
        expect(QUICK_REACTION_EMOJIS).toEqual(['👍', '😂', '😮', '😢', '🔥']);

        const html = renderToStaticMarkup(
            <ReactionPickerPopover activeEmoji="😂" own={true} onSelect={vi.fn()} onClose={vi.fn()} />,
        );

        expect(html).toContain('role="listbox"');
        for (const emoji of QUICK_REACTION_EMOJIS) {
            expect(html).toContain(`aria-label="React with ${emoji}"`);
        }
        expect(html).toContain('aria-label="React with 😂" aria-pressed="true"');
        expect(html).toContain('aria-label="React with 👍" aria-pressed="false"');
    });
});

describe('MessageReactionsBar', () => {
    it('renders nothing when there are no reactions', () => {
        const html = renderToStaticMarkup(
            <MessageReactionsBar reactions={[]} currentUserId={1} own={false} onToggle={vi.fn()} />,
        );
        expect(html).toBe('');
    });

    it('renders aggregated reaction counts and marks current user active state', () => {
        const reactions: ReactionSummary[] = [
            { emoji: '👍', count: 2, user_ids: [1, 2] },
            { emoji: '🔥', count: 1, user_ids: [2] },
        ];

        const html = renderToStaticMarkup(
            <MessageReactionsBar reactions={reactions} currentUserId={1} own={true} onToggle={vi.fn()} />,
        );

        expect(html).toContain('aria-label="Toggle 👍 reaction (2)"');
        expect(html).toContain('aria-pressed="true"');
        expect(html).toContain('aria-label="Toggle 🔥 reaction (1)"');
        expect(html).toContain('aria-pressed="false"');
    });
});
