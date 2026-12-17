import type { Did } from '@atcute/lexicons';
import { type Query, QueryClient } from '@mary/solid-query';

export const queryClient = new QueryClient({
	defaultOptions: {
		queries: {
			gcTime: 1 * 1_000, // 1 seconds
			staleTime: Infinity, // the queries will be GC'd ASAP anyway.
			refetchOnReconnect: false,
			refetchOnWindowFocus: false,
			retry: false,
		},
	},
});

/** Matches everything that was loaded by an account. */
export const isAccountQuery = (did: Did) => {
	return (query: Query<any, any, any, any>): boolean => {
		const key = query.queryKey;
		return key.length >= 2 && key[1] === did && !(key[0] as string).includes('/');
	};
};

/** Loads everything that an account has on screen again. */
export const resetAccountQueries = (did: Did) => {
	return queryClient.resetQueries({ predicate: isAccountQuery(did) });
};
