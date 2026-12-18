import { ok } from '@atcute/client';
import type { Did } from '@atcute/lexicons';
import { isDid, isRecordKey } from '@atcute/lexicons/syntax';
import type { QueryFunctionContext as QC } from '@mary/solid-query';

import { mapDefined } from '~/utils/misc';

import { multiagent } from '../globals/agent';

export interface Trend {
	name: string;
	description: string | undefined;
	/** Where the posts about it are */
	feed: { actor: Did; rkey: string };
	startedAt: number | undefined;
	postCount: number | undefined;
	hot: boolean;
	category: string | undefined;
}

const FEED_LINK_RE = /^\/profile\/([^/?#]+)\/feed\/([^/?#]+)$/;

const parseFeedLink = (link: unknown): Trend['feed'] | undefined => {
	const match = typeof link === 'string' ? FEED_LINK_RE.exec(link) : null;

	if (match && isDid(match[1]) && isRecordKey(match[2])) {
		return { actor: match[1], rkey: match[2] };
	}
};

const parseText = (value: unknown): string | undefined => {
	return (typeof value === 'string' && value.trim()) || undefined;
};

const parseTrend = (value: unknown): Trend | undefined => {
	// Not going by the lexicon's types, see `getTrends`
	const trend = (value ?? {}) as Record<string, unknown>;

	const name = parseText(trend.displayName);
	const feed = parseFeedLink(trend.link);

	if (!name || !feed) {
		return;
	}

	const startedAt = typeof trend.startedAt === 'string' ? Date.parse(trend.startedAt) : NaN;

	return {
		name: name,
		description: parseText(trend.description),
		feed: feed,
		startedAt: Number.isNaN(startedAt) ? undefined : startedAt,
		postCount: typeof trend.postCount === 'number' ? trend.postCount : undefined,
		hot: trend.status === 'hot',
		category: parseText(trend.category),
	};
};

export const getTrendsKey = (uid: Did, limit = 25) => {
	return ['getTrends', uid, limit] as const;
};

/**
 * The API is unspecced, so it can change without notice. Trends that can't be
 * shown are left out, and it's an error if that leaves nothing to show.
 */
export const getTrends = async (ctx: QC<ReturnType<typeof getTrendsKey>>): Promise<Trend[]> => {
	const [, uid, limit] = ctx.queryKey;

	const agent = await multiagent.connect(uid);

	const data = await ok(
		agent.rpc.get('app.bsky.unspecced.getTrends', {
			signal: ctx.signal,
			params: {
				limit: limit,
			},
		}),
	);

	const items: unknown = data?.trends;
	const trends = Array.isArray(items) ? mapDefined(items, parseTrend) : [];

	if (trends.length === 0 && !(Array.isArray(items) && items.length === 0)) {
		throw new Error(`Bluesky sent trending topics in a format this app can't read`);
	}

	return trends;
};
