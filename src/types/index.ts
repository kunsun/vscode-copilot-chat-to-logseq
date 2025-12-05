export interface ChatMessage {
    id: string;
    content: string;
    timestamp: Date;
    senderId: string;
}

export interface ChatParticipant {
    id: string;
    name: string;
    avatarUrl?: string;
}

export interface ChatSession {
    id: string;
    messages: ChatMessage[];
    participants: ChatParticipant[];
}

export type ChatHandlerResponse = {
    success: boolean;
    data?: ChatSession;
    error?: string;
};