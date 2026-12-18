import type { AppBskyFeedSearchPosts } from '@atcute/bluesky';
import { type Client, ClientResponseError, ok } from '@atcute/client';

import type { SearchFilters } from '../search-filters';

export interface SearchPostsOptions {
	query: string;
	sort: 'top' | 'latest';
	filters: SearchFilters | undefined;
	limit: number;
	cursor: string | undefined;
	signal: AbortSignal;
}

/** Connections where `searchPostsV2` turned out to be unavailable. */
const withoutV2 = new WeakSet<Client>();

export const searchPosts = async (
	rpc: Client,
	options: SearchPostsOptions,
): Promise<AppBskyFeedSearchPosts.$output> => {
	if (!withoutV2.has(rpc)) {
		try {
			return await searchPostsV2(rpc, options);
		} catch (err) {
			// The cursor of one doesn't work for the other
			if (!isUnavailable(err) || options.cursor !== undefined) {
				throw err;
			}

			withoutV2.add(rpc);
		}
	}

	return await searchPostsV1(rpc, options);
};

const isUnavailable = (err: unknown): boolean => {
	return (
		err instanceof ClientResponseError &&
		(err.error === 'MethodNotImplemented' ||
			err.error === 'XRPCNotSupported' ||
			// Signed in before the permission to use it existed
			err.error === 'ScopeMissingError')
	);
};

const searchPostsV2 = (rpc: Client, { query, sort, filters, limit, cursor, signal }: SearchPostsOptions) => {
	return ok(
		rpc.get('app.bsky.feed.searchPostsV2', {
			signal,
			params: {
				...filters,
				...getDateRange(filters),
				query,
				sort: sort === 'latest' ? 'recent' : sort,
				// It'd only look through recent posts otherwise
				allTime: true,
				cursor,
				limit,
			},
		}),
	);
};

const searchPostsV1 = (rpc: Client, { query, sort, filters, limit, cursor, signal }: SearchPostsOptions) => {
	const unsupported = getFiltersUnsupportedByV1(filters);

	if (unsupported.length > 0) {
		throw new Error(`This account's server can't filter a search by ${unsupported.join(', ')}`);
	}

	return ok(
		rpc.get('app.bsky.feed.searchPosts', {
			signal,
			params: {
				author: filters?.authors?.[0],
				mentions: filters?.mentions?.[0],
				domain: filters?.domains?.[0],
				lang: filters?.languages?.[0],
				...getDateRange(filters),
				q: query,
				sort,
				cursor,
				limit,
			},
		}),
	);
};

const getFiltersUnsupportedByV1 = (filters: SearchFilters = {}): string[] => {
	const isMultiple = (list: string[] | undefined) => list !== undefined && list.length > 1;

	const names: [unsupported: boolean | undefined, name: string][] = [
		[filters.hasMedia, `media`],
		[filters.hasVideo, `video`],
		[filters.following, `people you follow`],
		[isMultiple(filters.authors), `more than one author`],
		[isMultiple(filters.mentions), `more than one mention`],
		[isMultiple(filters.domains), `more than one website`],
		[isMultiple(filters.languages), `more than one language`],
	];

	return names.filter(([unsupported]) => unsupported).map(([, name]) => name);
};

const getDateRange = (filters: SearchFilters = {}) => {
	return {
		since: filters.since && getStartOfDay(filters.since),
		// Posts have to be from before this, so it's the day after the last one
		until: filters.until && getStartOfDay(filters.until, 1),
	};
};

const getStartOfDay = (day: string, offset = 0): string => {
	const [year, month, date] = day.split('-');
	return new Date(+year, +month - 1, +date + offset).toISOString();
};
