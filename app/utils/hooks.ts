import { type Accessor, type Signal, createEffect, createSignal, onCleanup, untrack } from 'solid-js';

export const EQUALS_FALSE = { equals: false } as const;

export const createDebouncedValue = <T>(
	accessor: Accessor<T>,
	delay: number,
	equals?: false | ((prev: T, next: T) => boolean),
): Accessor<T> => {
	const initial = accessor();
	const [state, setState] = createSignal(initial, { equals });

	createEffect(() => {
		const next = accessor();

		// Compare with the current state and not with the last value, which might
		// not have been set yet if this reran before the delay was over.
		if (untrack(state) !== next) {
			const timeout = setTimeout(() => setState(() => next), delay);
			onCleanup(() => clearTimeout(timeout));
		}
	});

	return state;
};

export const createDerivedSignal = <T>(accessor: Accessor<T>): Signal<T> => {
	const [state, setState] = createSignal<T>(untrack(accessor));

	createEffect(() => {
		setState(accessor);
	});

	return [state, setState] as Signal<T>;
};

export const makeAbortable = (): [() => AbortSignal, () => void] => {
	let controller: AbortController | undefined;

	const abort = (): void => {
		controller?.abort();
	};
	const create = (): AbortSignal => {
		abort();
		controller = new AbortController();

		return controller.signal;
	};

	onCleanup(abort);

	return [create, abort];
};
