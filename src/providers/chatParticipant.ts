import * as vscode from 'vscode';

export class ChatParticipantProvider {
    private participants: string[];

    constructor() {
        this.participants = [];
    }

    public addParticipant(participant: string): void {
        if (!this.participants.includes(participant)) {
            this.participants.push(participant);
        }
    }

    public removeParticipant(participant: string): void {
        this.participants = this.participants.filter(p => p !== participant);
    }

    public getParticipants(): string[] {
        return this.participants;
    }

    public clearParticipants(): void {
        this.participants = [];
    }
}