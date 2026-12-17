import { batch, createEffect, createRoot, onCleanup, untrack } from 'solid-js';

import type { Did } from '@atcute/lexicons';

import { getUsedLabelers, labelerDefinitions } from '~/api/globals/moderation';

import { preferences } from '~/desktop/globals/settings';

let _dispose: (() => void) | undefined;

const bc = new BroadcastChannel('scheduled');

const start = () => {
	if (_dispose) {
		return;
	}

	bc.postMessage('focused');

	createRoot((dispose) => {
		_dispose = dispose;

		const parent = createAbort();

		// Labeler definitions update
		createEffect(() => {
			const signal = createAbort(parent);

			const nextUpdatedAt = labelerDefinitions.updatedAt + 21_600_000;
			const delta = nextUpdatedAt - Date.now();

			sleep(delta, signal).then(() => labelerDefinitions.refresh(untrack(getUsedLabelers)));
		});

		// Temporary mutes update
		createEffect(() => {
			const signal = createAbort(parent);

			const tempMutes = preferences.moderation.tempMutes;

			const nextAt = Object.values(tempMutes).reduce<number>((time, x) => {
				return x !== undefined && x < time ? x : time;
			}, Infinity);

			if (nextAt === Infinity) {
				return;
			}

			const delta = nextAt - Date.now();

			sleep(delta, signal).then(() => {
				batch(() => {
					const now = Date.now();

					for (const key in tempMutes) {
						const value = tempMutes[key as Did];

						if (value === undefined || value <= now) {
							delete tempMutes[key as Did];
						}
					}
				});
			});
		});

		// Temporary keyword filter update
		createEffect(() => {
			const signal = createAbort(parent);

			const keywords = preferences.moderation.keywords;

			const nextAt = keywords.reduce((time, filter) => {
				const x = filter.expires;
				return x !== undefined && x < time ? x : time;
			}, Infinity);

			if (nextAt === Infinity) {
				return;
			}

			const delta = nextAt - Date.now();

			sleep(delta, signal).then(() => {
				batch(() => {
					const now = Date.now();

					let idx = keywords.length;
					while (idx--) {
						const filter = keywords[idx];
						const x = filter.expires;

						if (x !== undefined && x <= now) {
							filter.pref = 1;
							filter.expires = undefined;
						}
					}
				});
			});
		});
	});
};

const sleep = (ms: number, signal?: AbortSignal): Promise<void> => {
	return new Promise((resolve) => {
		if (signal?.aborted) {
			return;
		}

		if (ms < 1) {
			return resolve();
		}

		const c = () => clearTimeout(timeout);

		const timeout = setTimeout(() => {
			resolve();
			signal?.removeEventListener('abort', c);
		}, ms);

		signal?.addEventListener('abort', c);
	});
};

const createAbort = (parent?: AbortSignal) => {
	const controller = new AbortController();
	const signal = controller.signal;

	if (parent) {
		if (parent.aborted) {
			controller.abort(parent.reason);
		} else {
			parent.addEventListener('abort', () => controller.abort(parent.reason), { signal });
		}
	}

	onCleanup(() => {
		controller.abort();
	});

	return signal;
};

bc.onmessage = (ev) => {
	if (ev.data === 'focused' && _dispose) {
		const dispose = _dispose;
		_dispose = undefined;

		dispose();
	}
};

window.addEventListener('focus', start);
start();
