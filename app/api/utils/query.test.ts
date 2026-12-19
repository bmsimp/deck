import { describe, expect, it } from 'vitest';

import { type InfiniteData, InfiniteQueryObserver, QueryClient } from '@mary/solid-query';

import { keepItemsQueryOptions } from './query';

type Slice = { items: { uri: string }[] };
type Page = { slices: Slice[] };

const slice = (uri: string): Slice => ({ items: [{ uri }] });

/**
 * A list query holding slices a, b and c, which `update` then changes. Gives
 * back the slices it held and the ones the list renders afterwards.
 */
const update = (options: object, updater: (slices: Slice[]) => Slice[]) => {
	const client = new QueryClient();
	const key = ['list'];
	const observer = new InfiniteQueryObserver<Page, Error, InfiniteData<Page>, Page, string[], undefined>(
		client,
		{
			queryKey: key,
			queryFn: async () => ({ slices: [] }),
			initialPageParam: undefined,
			getNextPageParam: () => undefined,
			enabled: false,
			...options,
		},
	);
	const unsubscribe = observer.subscribe(() => {});

	const held = [slice('at://a'), slice('at://b'), slice('at://c')];
	client.setQueryData<InfiniteData<Page>>(key, { pages: [{ slices: held }], pageParams: [undefined] });

	client.setQueryData<InfiniteData<Page>>(key, (data) => ({
		...data!,
		pages: [{ slices: updater(data!.pages[0].slices) }],
	}));

	const rendered = observer.getCurrentResult().data!.pages[0].slices;
	unsubscribe();

	return { held, rendered };
};

/** What auto-load does: new slices above the ones the list holds */
const prepend = (slices: Slice[]) => [slice('at://new'), ...slices];

/** What a refresh with nothing new gets: the same posts, as new objects */
const refetch = (slices: Slice[]) => slices.map((s) => slice(s.items[0].uri));

describe('keepItemsQueryOptions', () => {
	it('keeps the slices a list holds as the same objects when new ones go above them', () => {
		const { held, rendered } = update(keepItemsQueryOptions, prepend);

		// A list keyed by object would otherwise render every item again
		expect(rendered).toHaveLength(4);
		rendered.slice(1).forEach((s, idx) => expect(s).toBe(held[idx]));
	});

	it('keeps what a list renders when a fresh load brings the same items', () => {
		const { held, rendered } = update(keepItemsQueryOptions, refetch);

		rendered.forEach((s, idx) => expect(s).toBe(held[idx]));
	});

	it('is needed: by default, new slices above make a copy of each one', () => {
		const { held, rendered } = update({}, prepend);

		expect(rendered[1]).not.toBe(held[0]);
		expect(rendered[1]).toEqual(held[0]);
	});
});
