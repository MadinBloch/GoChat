import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vite-plus/test';
import { MessageActionsMenu, MessageInlineEditor } from './MessageActions';

describe('MessageActionsMenu', () => {
    it('shows both Reply and Edit options for own messages', () => {
        const html = renderToStaticMarkup(
            <MessageActionsMenu own={true} visible={true} onReply={vi.fn()} onEdit={vi.fn()} />,
        );

        expect(html).toContain('aria-label="Message actions"');
        expect(html).toContain('aria-label="Reply to message"');
        expect(html).toContain('aria-label="Edit message"');
    });

    it('shows only Reply and hides Edit for incoming messages', () => {
        const html = renderToStaticMarkup(<MessageActionsMenu own={false} visible={true} onReply={vi.fn()} />);

        expect(html).toContain('aria-label="Reply to message"');
        expect(html).not.toContain('aria-label="Edit message"');
    });
});

describe('MessageInlineEditor', () => {
    it('renders existing content in an editable input with Save and Cancel actions', () => {
        const html = renderToStaticMarkup(
            <MessageInlineEditor
                draft="Original text to edit"
                saving={false}
                error={null}
                onChange={vi.fn()}
                onSave={vi.fn()}
                onCancel={vi.fn()}
            />,
        );

        expect(html).toContain('aria-label="Edit message content"');
        expect(html).toContain('Original text to edit');
        expect(html).toContain('>Save<');
        expect(html).toContain('>Cancel<');
    });

    it('disables Save while saving or blank and renders validation errors', () => {
        const savingHtml = renderToStaticMarkup(
            <MessageInlineEditor
                draft="Updated text"
                saving={true}
                error={null}
                onChange={vi.fn()}
                onSave={vi.fn()}
                onCancel={vi.fn()}
            />,
        );
        expect(savingHtml).toContain('Saving...');
        expect(savingHtml).toContain('disabled=""');

        const errorHtml = renderToStaticMarkup(
            <MessageInlineEditor
                draft="   "
                saving={false}
                error="The content field is required."
                onChange={vi.fn()}
                onSave={vi.fn()}
                onCancel={vi.fn()}
            />,
        );
        expect(errorHtml).toContain('role="alert"');
        expect(errorHtml).toContain('The content field is required.');
        expect(errorHtml).toContain('disabled=""');
    });
});
