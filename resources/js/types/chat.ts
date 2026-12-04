import type { BroadcastChatMessage, ChatMessage, ChatParticipant, ReactionSummary } from '@/components/MessageReply';

export type { BroadcastChatMessage, ChatMessage, ChatParticipant, ReactionSummary };

export interface User {
    id: number;
    name: string;
    email: string;
}

export interface LastMessage {
    id: number;
    sender_id: number;
    content: string;
    deleted_at: string | null;
    created_at: string;
}

export interface Conversation {
    id: number;
    participant_one: ChatParticipant;
    participant_two: ChatParticipant;
    unread_count: number;
    last_message?: LastMessage | null;
    updated_at: string;
}

export interface MessagePage {
    data: ChatMessage[];
    per_page: number;
    total: number;
}

export interface DiscoverUser {
    id: number;
    name: string;
    email: string;
    is_online: boolean;
    last_seen_at: string | null;
}

export interface BroadcastUnreadCount {
    conversation_id: number;
    unread_count: number;
}

export interface BroadcastMessagesDelivered {
    conversation_id: number;
    message_ids: number[];
    delivered_at: string;
}

export interface BroadcastMessagesSeen {
    conversation_id: number;
    message_ids: number[];
    seen_at: string;
}

export interface BroadcastUserPresence {
    user_id: number;
    is_online: boolean;
    last_seen_at: string | null;
}

export interface BroadcastTypingStatus {
    conversation_id: number;
    user_id: number;
    is_typing: boolean;
}

export interface BroadcastReactionsUpdated {
    message_id: number;
    conversation_id: number;
    reactions: ReactionSummary[];
}

export interface PresenceMember {
    id: number;
    name: string;
    is_online: boolean;
    last_seen_at: string | null;
}

export type NavSection = 'chats' | 'contacts' | 'calls' | 'saved' | 'settings';

export interface SavedMessageItem {
    id: number;
    conversation_id: number;
    contact_name: string;
    sender_name: string;
    content: string;
    created_at: string;
    saved_at: string;
}

export interface ChatPreferences {
    enterToSend: boolean;
    compactDensity: boolean;
    navCollapsed?: boolean;
    panelCollapsed?: boolean;
    panelWidth?: number;
}

export interface PendingAttachment {
    name: string;
    size: number;
    kind: 'image' | 'file';
    previewUrl: string | null;
}

export interface DashboardProps {
    user: User;
    reverb: {
        key: string;
        wsHost: string;
        wsPort: number;
        wssPort: number;
        forceTLS: boolean;
    };
}
