import {
	type InfiniteData,
	type QueryClient,
	type QueryFunctionContext,
	type QueryKey,
	replaceEqualDeep,
} from '@mary/solid-query';

/** Whether `next` still holds any of `prev`'s slices as the same objects */
const keepsSlices = (prev: unknown, next: unknown): boolean => {
	const held = new Set<unknown>();
	for (const page of (prev as InfiniteData<{ slices?: unknown[] }> | undefined)?.pages ?? []) {
		for (const slice of page?.slices ?? []) {
			held.add(slice);
		}
	}

	if (held.size !== 0) {
		for (const page of (next as InfiniteData<{ slices?: unknown[] }> | undefined)?.pages ?? []) {
			for (const slice of page?.slices ?? []) {
				if (held.has(slice)) {
					return true;
				}
			}
		}
	}

	return false;
};

/**
 * Options for a list query whose pages have `slices` and that takes in items
 * above the ones it holds, as auto-load does.
 *
 * Structural sharing matches old and new data by position: with every slice
 * shifted down, it would make a copy of each one, and the list would render
 * them all again, losing what's in view and its scroll anchoring. Data that
 * still holds the list's slices (auto-load, filtering, loading more) is kept as
 * it is; data from a fresh load is still shared by position, so a refresh with
 * nothing new keeps what's rendered.
 */
export const keepItemsQueryOptions = {
	structuralSharing: <T>(prev: T | undefined, next: T): T => {
		return keepsSlices(prev, next) ? next : replaceEqualDeep(prev, next);
	},
};

export const resetInfiniteData = (client: QueryClient, key: QueryKey) => {
	client.setQueryData<InfiniteData<unknown>>(key, (data) => {
		if (data && data.pages.length > 1) {
			return {
				pages: data.pages.slice(0, 1),
				pageParams: data.pageParams.slice(0, 1),
			};
		}

		return data;
	});
};

const errorMap = new WeakMap<WeakKey, { pageParam: any; direction: 'forward' | 'backward' }>();

export const wrapInfiniteQuery = <C extends QueryFunctionContext<any, any>, R>(
	fn: (ctx: C) => Promise<R>,
) => {
	return async (ctx: C): Promise<R> => {
		try {
			return await fn(ctx);
		} catch (err) {
			errorMap.set(err as any, { pageParam: ctx.pageParam, direction: ctx.direction });
			throw err;
		}
	};
};

export const getQueryErrorInfo = (err: unknown) => {
	const info = errorMap.get(err as any);
	return info;
};
