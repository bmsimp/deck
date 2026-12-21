import { createContext, useContext } from 'solid-js';

import type { ComposerState } from './utils/state';

export interface ComposerContextState {
	// Public API
	show(cb?: (state: ComposerState) => void): void;
	replace(state: ComposerState): void;
	state(): ComposerState | undefined;
	/** Whether images or videos are still being added, which aren't in the state yet */
	isAddingMedia(): boolean;

	// Methods for components that displays the composer
	_key(): any;
	_onDisplay(cb: (next: boolean) => void): void;

	// Methods for the composer itself
	_mount(state: ComposerState, isAddingMedia: () => boolean): ComposerState;
	/** Closes the composer, and nothing else that's shown in its place */
	_hide(): void;
	/** Starts over with an empty composer, or with `next` */
	_reset(next?: ComposerState): void;
}

export const ComposerContext = createContext<ComposerContextState>();

export const useComposer = () => {
	return useContext(ComposerContext)!;
};
