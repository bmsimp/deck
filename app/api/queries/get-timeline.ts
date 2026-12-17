import type {
	AppBskyEmbedRecord,
	AppBskyFeedDefs,
	AppBskyFeedGetTimeline,
	AppBskyFeedPost,
} from '@atcute/bluesky';
import { ok } from '@atcute/client';
import type { Did, ResourceUri } from '@atcute/lexicons';
import type { InfiniteData, QueryFunctionContext as QC } from '@mary/solid-query';

import { assert, mapDefined } from '~/utils/misc';

import type { AgentInstance } from '../classes/multiagent';
import { multiagent } from '../globals/agent';
import { systemLanguages } from '../globals/platform';
import {
	type PostFilter,
	type SignalizedTimelineItem,
	type SliceFilter,
	type TimelineSlice,
	createTimelineSlices,
	createUnjoinedSlices,
} from '../models/timeline';
import {
	ContextContentList,
	type ModerationCause,
	type ModerationOptions,
	PreferenceHide,
	TargetContent,
	decideLabelModeration,
	decideMutedKeywordModeration,
	decideProfileLabelModeration,
	getModerationUI,
} from '../moderation';
import { decideMutedWordModeration } from '../moderation/muted-words';
import { type PostType, hasGridMedia, matchesPostTypes } from '../post-types';
import type { SearchFilters } from '../search-filters';
import type { LanguagePreferences } from '../types';
import { unwrapPostEmbedText } from '../utils/post';
import { wrapInfiniteQuery } from '../utils/query';

import _getDid from './_did';
import { searchPosts } from './search-posts';

/** What a column shows of what it loads. Each is left out while it's off. */
export interface GridParams {
	/** Only posts with a photo, video or GIF, as a grid view shows */
	grid?: true;
}

export interface PostTypeParams extends GridParams {
	/** The column's post type filter, as `resolvePostTypes` gives it */
	postTypes?: PostType[];
}

export interface HomeTimelineParams extends PostTypeParams {
	type: 'home';
	algorithm: 'reverse-chronological' | (string & {});
	showReplies: 'follows' | boolean;
	showReposts: boolean;
	showQuotes: boolean;
}

export interface FeedTimelineParams extends PostTypeParams {
	type: 'feed';
	uri: string;
	showReplies: 'follows' | boolean;
	showReposts: boolean;
	showQuotes: boolean;
}

export interface QuoteTimelineParams {
	type: 'quote';
	uri: string;
}

export interface ListTimelineParams extends PostTypeParams {
	type: 'list';
	uri: string;
	showReplies: 'follows' | boolean;
	showQuotes: boolean;
}

export interface ProfileTimelineParams {
	type: 'profile';
	actor: Did;
	tab: 'posts' | 'replies' | 'likes' | 'media';
	includePins?: boolean;
}

export interface SearchTimelineParams extends GridParams {
	type: 'search';
	query: string;
	sort: 'top' | 'latest';
	filters?: SearchFilters;
}

/** The account's bookmarks, newest first */
export interface BookmarksTimelineParams extends GridParams {
	type: 'bookmarks';
}

export type TimelineParams =
	| BookmarksTimelineParams
	| FeedTimelineParams
	| HomeTimelineParams
	| ListTimelineParams
	| ProfileTimelineParams
	| SearchTimelineParams
	| QuoteTimelineParams;

export interface TimelinePage {
	cursor: string | undefined;
	/** URI of the top post. Not its CID, which changes when the post is edited. */
	topUri: string | undefined;
	slices: TimelineSlice[];
}

export interface TimelineLatestResult {
	topUri: string | undefined;
	/**
	 * For a filtered timeline, the page that was checked: each post's URI in
	 * order, and whether the column's filters let it through.
	 */
	page?: { uri: string; shown: boolean }[];
}

type PostRecord = AppBskyFeedPost.Main;

//// Feed query
const MAX_POSTS = 50;

export const getTimelineKey = (uid: Did, params: TimelineParams, limit = MAX_POSTS) => {
	return ['getTimeline', uid, params, limit] as const;
};
export const getTimeline = wrapInfiniteQuery(
	async (ctx: QC<ReturnType<typeof getTimelineKey>, string | undefined>) => {
		const [, uid, params, limit] = ctx.queryKey;

		const agent = await multiagent.connect(uid);
		const filters = await createTimelineFilters(agent, uid, params, ctx.meta);

		const timeline = await fetchPage(agent, params, limit, ctx.pageParam, ctx);

		const feed = timeline.feed;
		const result = createSlices(uid, feed, filters);

		const page: TimelinePage = {
			cursor: timeline.cursor,
			topUri: feed.length > 0 ? feed[0].post.uri : undefined,
			slices: result,
		};

		return page;
	},
);

/// Latest feed query
export const getTimelineLatestKey = (uid: Did, params: TimelineParams) => {
	return ['getTimelineLatest', uid, params] as const;
};
export const getTimelineLatest = async (
	ctx: QC<ReturnType<typeof getTimelineLatestKey>>,
): Promise<TimelineLatestResult> => {
	const [, uid, params] = ctx.queryKey;

	const agent = await multiagent.connect(uid);

	if (!isFilteredTimeline(params)) {
		const timeline = await fetchPage(agent, params, 1, undefined, ctx);
		const feed = timeline.feed;

		return { topUri: feed.length > 0 ? feed[0].post.uri : undefined };
	}

	// One post may well be one the column hides, so check a whole page against its filters
	const filters = await createTimelineFilters(agent, uid, params, ctx.meta);
	const timeline = await fetchPage(agent, params, MAX_POSTS, undefined, ctx);
	const feed = timeline.feed;

	const shown = new Set<string>();
	for (const slice of createSlices(uid, feed, filters)) {
		for (const item of slice.items) {
			shown.add(item.post.uri);
		}
	}

	return {
		topUri: feed.length > 0 ? feed[0].post.uri : undefined,
		page: feed.map((item) => ({ uri: item.post.uri, shown: shown.has(item.post.uri) })),
	};
};

/** Whether the column only shows some of what it loads, so few posts may show */
export const isFilteredTimeline = (params: TimelineParams): boolean => {
	return ('grid' in params && !!params.grid) || ('postTypes' in params && !!params.postTypes?.length);
};

/// Whether there are posts newer than the ones the timeline is showing
export const isTimelineStale = (
	timelineData: InfiniteData<TimelinePage> | undefined,
	latestData: TimelineLatestResult | undefined,
) => {
	if (!latestData?.topUri || !timelineData) {
		return false;
	}

	const knownTop = timelineData.pages[0].topUri;
	const page = latestData.page;

	if (!page) {
		return latestData.topUri !== knownTop;
	}

	const loaded = new Set<string>();
	for (const { slices } of timelineData.pages) {
		for (const slice of slices) {
			for (const item of slice.items) {
				loaded.add(item.post.uri);
			}
		}
	}

	// Posts below the known top one are older, unless it's no longer there to tell
	const knownIdx = page.findIndex((entry) => entry.uri === knownTop);
	const newer = knownIdx === -1 ? page : page.slice(0, knownIdx);

	return newer.some((entry) => entry.shown && !loaded.has(entry.uri));
};

//// Raw fetch
const fetchPage = async (
	{ rpc }: AgentInstance,
	params: TimelineParams,
	limit: number,
	cursor: string | undefined,
	context: QC,
): Promise<AppBskyFeedGetTimeline.$output> => {
	const type = params.type;
	const signal = context.signal;

	let headers: Record<string, string> | undefined;
	if (context.meta?.language) {
		const prefs = context.meta.language;
		const langs = resolveLanguages(prefs.languages, prefs.useSystemLanguages);

		headers = { ['accept-language']: langs.join(',') };
	}

	if (type === 'home') {
		const data = await ok(
			rpc.get('app.bsky.feed.getTimeline', {
				signal: signal,
				headers: headers,
				params: {
					algorithm: params.algorithm,
					cursor: cursor,
					limit: limit,
				},
			}),
		);

		return data;
	} else if (type === 'feed') {
		const data = await ok(
			rpc.get('app.bsky.feed.getFeed', {
				signal: signal,
				headers: headers,
				params: {
					feed: params.uri as ResourceUri,
					cursor: cursor,
					limit: limit,
				},
			}),
		);

		return data;
	} else if (type === 'list') {
		const data = await ok(
			rpc.get('app.bsky.feed.getListFeed', {
				signal: signal,
				headers: headers,
				params: {
					list: params.uri as ResourceUri,
					cursor: cursor,
					limit: limit,
				},
			}),
		);

		return data;
	} else if (type === 'profile') {
		if (params.tab === 'likes') {
			const data = await ok(
				rpc.get('app.bsky.feed.getActorLikes', {
					signal: signal,
					headers: headers,
					params: {
						actor: params.actor,
						cursor: cursor,
						limit: limit,
					},
				}),
			);

			return data;
		} else {
			const data = await ok(
				rpc.get('app.bsky.feed.getAuthorFeed', {
					signal: signal,
					headers: headers,
					params: {
						actor: params.actor,
						cursor: cursor,
						limit: limit,
						includePins: params.includePins,
						filter:
							params.tab === 'media'
								? 'posts_with_media'
								: params.tab === 'replies'
									? 'posts_with_replies'
									: 'posts_and_author_threads',
					},
				}),
			);

			return data;
		}
	} else if (type === 'search') {
		const data = await searchPosts(rpc, {
			query: params.query,
			sort: params.sort,
			filters: params.filters,
			limit: limit,
			cursor: cursor,
			signal: signal,
		});

		return { cursor: data.cursor, feed: data.posts.map((view) => ({ post: view })) };
	} else if (type === 'quote') {
		const data = await ok(
			rpc.get('app.bsky.feed.getQuotes', {
				signal: signal,
				params: {
					uri: params.uri as ResourceUri,
					cursor: cursor,
					limit: limit,
				},
			}),
		);

		return { cursor: data.cursor, feed: data.posts.map((view) => ({ post: view })) };
	} else if (type === 'bookmarks') {
		const data = await ok(
			rpc.get('app.bsky.bookmark.getBookmarks', {
				signal: signal,
				params: {
					cursor: cursor,
					limit: limit,
				},
			}),
		);

		return {
			cursor: data.cursor,
			feed: mapDefined(data.bookmarks, ({ item }) => {
				// Deleted and blocked posts have nothing to show
				return item.$type === 'app.bsky.feed.defs#postView' ? { post: item } : undefined;
			}),
		};
	} else {
		assert(false, `Unknown type: ${type}`);
	}
};

/// Timeline filters
interface TimelineFilters {
	/** `null` keeps posts apart instead of joining replies to their parents */
	slice: SliceFilter | undefined | null;
	post: PostFilter | undefined;
}

const createTimelineFilters = async (
	agent: AgentInstance,
	uid: Did,
	params: TimelineParams,
	meta: QC['meta'],
): Promise<TimelineFilters> => {
	const { language, moderation } = meta || {};

	const type = params.type;

	let sliceFilter: SliceFilter | undefined | null;
	let postFilter: PostFilter | undefined;

	if (type === 'home') {
		sliceFilter = createHomeSliceFilter(uid, params.showReplies === 'follows');

		postFilter = combine([
			createHiddenRepostFilter(moderation),
			createDuplicatePostFilter(),

			!params.showReplies && createHideRepliesFilter(),
			!params.showQuotes && createHideQuotesFilter(),
			!params.showReposts && createHideRepostsFilter(),
			createPostTypeFilter(params),

			createInvalidReplyFilter(),
			createLabelPostFilter(moderation),
			createTempMutePostFilter(uid, moderation),
		]);
	} else if (type === 'feed' || type === 'list') {
		const followsOnly = params.showReplies === 'follows';

		sliceFilter = createFeedSliceFilter(uid, followsOnly);
		postFilter = combine([
			type === 'feed' && createHiddenRepostFilter(moderation),
			createDuplicatePostFilter(),

			!params.showReplies && createHideRepliesFilter(),
			!params.showQuotes && createHideQuotesFilter(),
			type === 'feed' && !params.showReposts && createHideRepostsFilter(),
			createPostTypeFilter(params),

			followsOnly && createInvalidReplyFilter(),
			createLanguagePostFilter(language),
			createLabelPostFilter(moderation),
			createTempMutePostFilter(uid, moderation),
		]);
	} else if (type === 'profile') {
		const labelFilter = createLabelPostFilter(moderation, params.actor);
		postFilter = labelFilter;

		if (params.tab === 'posts') {
			const did = await _getDid(agent.rpc, params.actor);
			sliceFilter = createProfileSliceFilter(did);
			postFilter = combine([createInvalidReplyFilter(), labelFilter]);
		} else if (params.tab === 'likes' || params.tab === 'media') {
			sliceFilter = null;
		}
	} else if (type === 'bookmarks') {
		// Joining replies to their parents would move them out of the order they were saved in
		sliceFilter = null;
		postFilter = combine([
			createPostTypeFilter(params),
			createLabelPostFilter(moderation),
			createTempMutePostFilter(uid, moderation),
		]);
	} else if (type === 'search') {
		postFilter = combine([createPostTypeFilter(params), createLabelPostFilter(moderation)]);
	} else {
		postFilter = createLabelPostFilter(moderation);
	}

	return { slice: sliceFilter, post: postFilter };
};

const createSlices = (uid: Did, feed: AppBskyFeedDefs.FeedViewPost[], filters: TimelineFilters) => {
	return filters.slice !== null
		? createTimelineSlices(uid, feed, filters.slice, filters.post)
		: createUnjoinedSlices(uid, feed, filters.post);
};

type FilterFn<T> = (data: T) => boolean;

const combine = <T>(filters: Array<undefined | false | FilterFn<T>>): FilterFn<T> | undefined => {
	const filtered = filters.filter((filter): filter is FilterFn<T> => !!filter);
	const len = filtered.length;

	if (len === 1) {
		return filtered[0];
	}

	if (len === 0) {
		return;
	}

	return (data: T) => {
		for (let idx = 0; idx < len; idx++) {
			const filter = filtered[idx];

			if (!filter(data)) {
				return false;
			}
		}

		return true;
	};
};

//// Post filters
const createDuplicatePostFilter = (): PostFilter => {
	const map: Record<string, boolean> = {};

	return (item) => {
		const uri = item.post.uri;

		if (map[uri]) {
			return false;
		}

		return (map[uri] = true);
	};
};

const createInvalidReplyFilter = (): PostFilter => {
	return (item) => {
		// Don't allow posts that isn't being a hydrated with a reply when it should
		return (
			// Allow posts with a timeline reply attached
			item.reply !== undefined ||
			// Allow posts whose record doesn't have the reply object
			(item.post.record as PostRecord).reply === undefined
		);
	};
};

/** The post that's being quoted, if there's one that we can see. */
const getQuotedPost = (
	embed: AppBskyFeedDefs.PostView['embed'],
): AppBskyEmbedRecord.ViewRecord | undefined => {
	const record =
		embed?.$type === 'app.bsky.embed.record#view'
			? embed.record
			: embed?.$type === 'app.bsky.embed.recordWithMedia#view'
				? embed.record.record
				: undefined;

	return record?.$type === 'app.bsky.embed.record#viewRecord' ? record : undefined;
};

/** @param profileDid Whose profile this is, as labels on the account shouldn't leave its own profile empty */
const createLabelPostFilter = (opts?: ModerationOptions, profileDid?: Did): PostFilter | undefined => {
	if (!opts) {
		return;
	}

	return (item) => {
		const post = item.post;

		const author = post.author;
		const record = post.record as PostRecord;

		const isFollowing = !!author.viewer?.following;
		const text = record.text + unwrapPostEmbedText(record.embed);

		const accu: ModerationCause[] = [];
		decideLabelModeration(accu, TargetContent, post.labels, author.did, opts);
		if (author.did !== profileDid) {
			decideProfileLabelModeration(accu, author.labels, author.did, opts);

			// Quoting something doesn't get around its labels, but never hide the user's own posts
			const quote = author.did !== opts.uid ? getQuotedPost(post.embed) : undefined;
			if (quote) {
				decideLabelModeration(accu, TargetContent, quote.labels, quote.author.did, opts);
				decideProfileLabelModeration(accu, quote.author.labels, quote.author.did, opts);
			}
		}
		decideMutedKeywordModeration(accu, text, isFollowing, PreferenceHide, opts);
		decideMutedWordModeration(accu, author.did, { record, embed: post.embed, following: isFollowing }, opts);

		const decision = getModerationUI(accu, ContextContentList);

		return decision.f.length === 0;
	};
};

const createLanguagePostFilter = (prefs?: LanguagePreferences): PostFilter | undefined => {
	if (!prefs) {
		return;
	}

	const allowUnspecified = prefs.allowUnspecified;
	const languages = resolveLanguages(prefs.languages, prefs.useSystemLanguages);

	if (languages.length < 1) {
		return;
	}

	return (item) => {
		const record = item.post.record as PostRecord;
		const langs = record.langs;

		if (!record.text) {
			return true;
		}

		if (!langs || langs.length < 1) {
			return allowUnspecified;
		}

		return langs.some((code) => {
			const idx = code.indexOf('-');
			const lng = idx === -1 ? code : code.slice(0, idx);

			return languages.includes(lng);
		});
	};
};

const createHiddenRepostFilter = (prefs?: ModerationOptions): PostFilter | undefined => {
	if (!prefs) {
		return;
	}

	const hidden = prefs.hideReposts;

	if (hidden.length < 1) {
		return;
	}

	return (item) => {
		const reason = item.reason;

		return !reason || reason.$type !== 'app.bsky.feed.defs#reasonRepost' || !hidden.includes(reason.by.did);
	};
};

const createTempMutePostFilter = (uid: Did, prefs: ModerationOptions | undefined): PostFilter | undefined => {
	if (!prefs) {
		return;
	}

	const mutes = prefs.tempMutes;

	if (Object.keys(mutes).length === 0) {
		return;
	}

	return (item) => {
		const reason = item.reason;

		if (reason?.$type === 'app.bsky.feed.defs#reasonRepost') {
			const did = reason.by.did;

			if (did !== uid && mutes![did]) {
				return false;
			}
		}

		const did = item.post.author.did;

		if (did !== uid && mutes![did]) {
			return false;
		}

		return true;
	};
};

/** Each post is judged on its own, and a repost by the post that was reposted */
const createPostTypeFilter = (params: PostTypeParams): PostFilter | undefined => {
	const types = params.postTypes ?? [];
	const grid = !!params.grid;

	if (types.length === 0 && !grid) {
		return;
	}

	return (item) => {
		const embed = item.post.embed;
		return matchesPostTypes(embed, types) && (!grid || hasGridMedia(embed));
	};
};

const createHideRepliesFilter = (): PostFilter => {
	return (item) => {
		const reason = item.reason;

		return (
			// Allow reposts
			(reason !== undefined && reason.$type === 'app.bsky.feed.defs#reasonRepost') ||
			// Allow posts that aren't a reply
			(item.reply === undefined && (item.post.record as PostRecord).reply === undefined)
		);
	};
};

const createHideRepostsFilter = (): PostFilter => {
	return (item) => {
		const reason = item.reason;

		// Allow posts with no reason, or the reasoning isn't a repost.
		return reason === undefined || reason.$type !== 'app.bsky.feed.defs#reasonRepost';
	};
};

const createHideQuotesFilter = (): PostFilter => {
	return (item) => {
		const record = item.post.record as PostRecord;
		const embed = record.embed;

		return (
			// Allow posts with no embeds
			embed === undefined ||
			// Allow posts whose embeds aren't a record
			(embed.$type !== 'app.bsky.embed.record' && embed.$type !== 'app.bsky.embed.recordWithMedia')
		);
	};
};

//// Slice filters
const createFeedSliceFilter = (uid: Did, followsOnly: boolean): SliceFilter | undefined => {
	const isUnfollowed = (author: SignalizedTimelineItem['post']['author']) => {
		return author.did !== uid && !author.viewer.following.peek();
	};

	return (slice) => {
		const items = slice.items;
		const first = items[0];

		// skip any posts that are in reply to non-followed
		if (first.reply) {
			const root = first.reply.root;
			const parent = first.reply.parent;

			const rAuthor = root.author;
			const pAuthor = parent.author;

			const rViewer = rAuthor.viewer;
			const pViewer = pAuthor.viewer;

			if (rViewer.muted.peek() || pViewer.muted.peek()) {
				return yankReposts(items);
			}

			// The same as on Home, where a reposted reply is left alone
			const isRepost = first.reason?.$type === 'app.bsky.feed.defs#reasonRepost';
			if (followsOnly && !isRepost && (isUnfollowed(rAuthor) || isUnfollowed(pAuthor))) {
				return yankReposts(items);
			}
		}

		return true;
	};
};

const createHomeSliceFilter = (uid: Did, followsOnly: boolean): SliceFilter | undefined => {
	return (slice) => {
		const items = slice.items;
		const first = items[0];

		// skip any posts that are in reply to non-followed
		if (first.reply && (!first.reason || first.reason.$type !== 'app.bsky.feed.defs#reasonRepost')) {
			const root = first.reply.root;
			const parent = first.reply.parent;

			const rAuthor = root.author;
			const pAuthor = parent.author;

			const rViewer = rAuthor.viewer;
			const pViewer = pAuthor.viewer;

			if (
				(rAuthor.did !== uid && ((followsOnly && !rViewer.following.peek()) || rViewer.muted.peek())) ||
				(pAuthor.did !== uid && ((followsOnly && !pViewer.following.peek()) || pViewer.muted.peek()))
			) {
				return yankReposts(items);
			}
		}

		return true;
	};
};

const createProfileSliceFilter = (did: Did): SliceFilter | undefined => {
	return (slice) => {
		const items = slice.items;
		const first = items[0];

		// skip any posts that are in reply to non-followed
		if (first.reply && (!first.reason || first.reason.$type !== 'app.bsky.feed.defs#reasonRepost')) {
			const root = first.reply.root;
			const parent = first.reply.parent;

			const rAuthor = root.author;
			const pAuthor = parent.author;

			if (rAuthor.did !== did || pAuthor.did !== did) {
				return yankReposts(items);
			}
		}

		return true;
	};
};

// Get the reposts out of the gutter
const yankReposts = (items: SignalizedTimelineItem[]): TimelineSlice[] | false => {
	let slices: TimelineSlice[] | false = false;
	let last: SignalizedTimelineItem[] | undefined;

	for (let idx = 0, len = items.length; idx < len; idx++) {
		const item = items[idx];

		if (item.reason && item.reason.$type === 'app.bsky.feed.defs#reasonRepost') {
			if (last) {
				last.push(item);
			} else {
				(slices ||= []).push({ items: (last = [item]) });
			}
		} else {
			last = undefined;
		}
	}

	return slices;
};

//// Miscellaneous
const resolveLanguages = (langs: string[], system: boolean) => {
	return system ? systemLanguages.concat(langs) : langs;
};
