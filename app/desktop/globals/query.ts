import type { Did } from '@atcute/lexicons';
import { QueryClient } from '@mary/solid-query';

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

/** Loads everything that an account has on screen again. */
export const resetAccountQueries = (did: Did) => {
	return queryClient.resetQueries({
		predicate: (query) => {
			const key = query.queryKey;
			return key.length >= 2 && key[1] === did && !(key[0] as string).includes('/');
		},
	});
};
