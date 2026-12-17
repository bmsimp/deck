import { type FetchHandler, type FetchHandlerObject, buildFetchHandler } from '@atcute/client';
import type { Did } from '@atcute/lexicons';

import { DEFAULT_MODERATION_LABELER } from '../globals/defaults';

const HEADER = 'atproto-accept-labelers';

/** Same as the official app: only Bluesky's own labeler gets to take content down. */
const formatLabelers = (labelers: Did[]): string => {
	return labelers.map((did) => (did === DEFAULT_MODERATION_LABELER ? `${did};redact` : did)).join(', ');
};

/** Asks for labels from these labelers on every request that doesn't ask by itself. */
export const attachLabelerHeaders = (
	handler: FetchHandler | FetchHandlerObject,
	getLabelers: () => Did[],
): FetchHandler => {
	const next = buildFetchHandler(handler);

	return (pathname, init) => {
		const headers = new Headers(init.headers);

		if (!headers.has(HEADER)) {
			headers.set(HEADER, formatLabelers(getLabelers()));
		}

		return next(pathname, { ...init, headers });
	};
};
