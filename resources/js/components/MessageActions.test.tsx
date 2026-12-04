import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vite-plus/test';
import { DeleteMessageModal, MessageActionsMenu, MessageInlineEditor } from './MessageActions';

describe('MessageActionsMenu', () => {
    it('renders a compact three-dot trigger when closed', () => {
        const html = renderToStaticMarkup(
            <MessageActionsMenu
                own={true}
                visible={true}
                open={false}
                onToggleOpen={vi.fn()}
                onClose={vi.fn()}
                onReact={vi.fn()}
                onReply={vi.fn()}
                onEdit={vi.fn()}
                onDeleteForMe={vi.fn()}
                onDeleteForEveryone={vi.fn()}
            />,
        );

        expect(html).toContain('aria-label="Message options"');
        expect(html).toContain('aria-haspopup="menu"');
        expect(html).toContain('aria-expanded="false"');
        expect(html).not.toContain('role="menu"');
    });

    it('opens popup menu with React, Reply, Edit, Delete for me, and Delete for everyone for own messages', () => {
        const html = renderToStaticMarkup(
            <MessageActionsMenu
                own={true}
                visible={true}
                open={true}
                onToggleOpen={vi.fn()}
                onClose={vi.fn()}
                onReact={vi.fn()}
                onReply={vi.fn()}
                onEdit={vi.fn()}
                onDeleteForMe={vi.fn()}
                onDeleteForEveryone={vi.fn()}
            />,
        );

        expect(html).toContain('role="menu"');
        expect(html).toContain('>React<');
        expect(html).toContain('>Reply<');
        expect(html).toContain('>Edit<');
        expect(html).toContain('>Delete for me<');
        expect(html).toContain('>Delete for everyone<');
    });

    it('hides Edit and Delete for everyone for incoming messages', () => {
        const html = renderToStaticMarkup(
            <MessageActionsMenu
                own={false}
                visible={true}
                open={true}
                onToggleOpen={vi.fn()}
                onClose={vi.fn()}
                onReact={vi.fn()}
                onReply={vi.fn()}
                onDeleteForMe={vi.fn()}
            />,
        );

        expect(html).toContain('>React<');
        expect(html).toContain('>Reply<');
        expect(html).toContain('>Delete for me<');
        expect(html).not.toContain('>Edit<');
        expect(html).not.toContain('>Delete for everyone<');
    });

    it('shows only Delete for me on messages already deleted for everyone', () => {
        const html = renderToStaticMarkup(
            <MessageActionsMenu
                own={true}
                deleted={true}
                visible={true}
                open={true}
                onToggleOpen={vi.fn()}
                onClose={vi.fn()}
                onReact={vi.fn()}
                onReply={vi.fn()}
                onEdit={vi.fn()}
                onDeleteForMe={vi.fn()}
            />,
        );

        expect(html).not.toContain('>React<');
        expect(html).not.toContain('>Reply<');
        expect(html).not.toContain('>Edit<');
        expect(html).not.toContain('>Delete for everyone<');
        expect(html).toContain('>Delete for me<');
    });
});

describe('MessageInlineEditor', () => {
    it('renders existing content in a compact inline input with Save and Cancel actions', () => {
        const html = renderToStaticMarkup(
            <MessageInlineEditor
                draft="Original text"
                saving={false}
                error={null}
                onChange={vi.fn()}
                onSave={vi.fn()}
                onCancel={vi.fn()}
            />,
        );

        expect(html).toContain('aria-label="Edit message content"');
        expect(html).toContain('rows="1"');
        expect(html).toContain('Original text');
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

describe('DeleteMessageModal', () => {
    it('confirms Delete for everyone when opened in everyone mode', () => {
        const html = renderToStaticMarkup(
            <DeleteMessageModal
                mode="everyone"
                own={true}
                messageContent="Message to remove"
                deletingMode={null}
                error={null}
                onDeleteForMe={vi.fn()}
                onDeleteForEveryone={vi.fn()}
                onCancel={vi.fn()}
            />,
        );

        expect(html).toContain('role="dialog"');
        expect(html).toContain('Delete for everyone?');
        expect(html).toContain('Message to remove');
        expect(html).toContain('>Cancel<');
        expect(html).toContain('>Delete for everyone<');
        expect(html).not.toContain('>Delete for me<');
    });

    it('confirms Delete for me when opened in me mode', () => {
        const html = renderToStaticMarkup(
            <DeleteMessageModal
                mode="me"
                own={false}
                messageContent="Incoming text"
                deletingMode={null}
                error={null}
                onDeleteForMe={vi.fn()}
                onCancel={vi.fn()}
            />,
        );

        expect(html).toContain('Delete for you?');
        expect(html).toContain('>Delete for me<');
        expect(html).not.toContain('>Delete for everyone<');
    });

    it('renders placeholder preview when already deleted for everyone and handles errors', () => {
        const html = renderToStaticMarkup(
            <DeleteMessageModal
                mode="me"
                own={true}
                alreadyDeletedForEveryone={true}
                messageContent=""
                deletingMode="me"
                error="Unable to delete message."
                onDeleteForMe={vi.fn()}
                onCancel={vi.fn()}
            />,
        );

        expect(html).toContain('This message was deleted');
        expect(html).toContain('Deleting...');
        expect(html).toContain('disabled=""');
        expect(html).toContain('role="alert"');
        expect(html).toContain('Unable to delete message.');
    });
});
