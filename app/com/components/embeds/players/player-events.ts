import { EventEmitter } from '@mary/events';

/** Tells the other video players to pause when one starts */
export const playerEvents = new EventEmitter<{
	playing(id: string): void;
}>();
