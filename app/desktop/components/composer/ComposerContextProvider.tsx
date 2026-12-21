import { type JSX, batch, createSignal, untrack } from 'solid-js';
import { createMutable } from 'solid-js/store';

import type { Did } from '@atcute/lexicons';

import { ComposerContext, type ComposerContextState } from './ComposerContext';
import type { ComposerState } from './utils/state';

export interface ComposerContextProviderProps {
	children: JSX.Element;
}

export const ComposerContextProvider = (props: ComposerContextProviderProps) => {
	const [key, setKey] = createSignal(0);
	const [state, setState] = createSignal<ComposerState>();
	const [addingMedia, setAddingMedia] = createSignal<() => boolean>();

	let _deferred = Promise.withResolvers<ComposerState>();

	let _override: ComposerState | undefined;
	let _uid: Did | undefined;

	let _onShow: ((next: boolean) => void) | undefined;

	const context: ComposerContextState = {
		show(cb) {
			_onShow?.(true);

			if (cb) {
				_deferred.promise.then((res) => batch(() => cb(res)));
			}
		},
		replace(state) {
			_override = state;

			_deferred = Promise.withResolvers();

			batch(() => {
				setKey(key() + 1);
				_onShow?.(true);
			});
		},
		state: state,
		isAddingMedia: () => addingMedia()?.() ?? false,

		_key: key,
		_onDisplay(cb) {
			_onShow = cb;
		},

		_mount(state, isAddingMedia) {
			if (_override) {
				state = _override;
				_override = undefined;
			}

			if (_uid) {
				state.author = _uid;
				_uid = undefined;
			}

			state = createMutable(state);

			setState(state);
			setAddingMedia(() => isAddingMedia);
			_deferred.resolve(state);
			return state;
		},
		_reset(next) {
			_override = next;
			_deferred = Promise.withResolvers();
			_uid = untrack(state)?.author;
			setKey(key() + 1);
		},
		_hide() {
			_onShow?.(false);
		},
	};

	return <ComposerContext.Provider value={context}>{props.children}</ComposerContext.Provider>;
};

export default ComposerContextProvider;
