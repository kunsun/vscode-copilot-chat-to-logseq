import { window, workspace } from 'vscode';

export class ChatHandler {
    private chatContent: string[] = [];

    constructor() {
        this.initializeChat();
    }

    private initializeChat() {
        // Logic to initialize chat and set up listeners
    }

    public addMessage(message: string) {
        this.chatContent.push(message);
        this.updateChatDisplay();
    }

    private updateChatDisplay() {
        // Logic to update the chat display in the UI
        window.showInformationMessage('New message added to chat.');
    }

    public getChatContent(): string[] {
        return this.chatContent;
    }

    public clearChat() {
        this.chatContent = [];
        window.showInformationMessage('Chat cleared.');
    }
}