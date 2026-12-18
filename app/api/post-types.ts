import type { AppBskyEmbedExternal, AppBskyFeedDefs } from '@atcute/bluesky';

import { SnippetType, detectSnippet } from '~/com/lib/snippet';

/** A kind of post that a column's post type filter can ask for */
export type PostType = 'photo' | 'video' | 'link' | 'quote';

/** In the order they're offered, which is also the order they're kept in */
export const POST_TYPES: readonly PostType[] = ['photo', 'video', 'link', 'quote'];

type Embed = AppBskyFeedDefs.PostView['embed'];
type Media = { $type?: string; external?: AppBskyEmbedExternal.ViewExternal };

const addMediaType = (types: Set<PostType>, media: Media) => {
	switch (media.$type) {
		case 'app.bsky.embed.images#view':
		case 'app.bsky.embed.gallery#view': {
			types.add('photo');
			break;
		}
		case 'app.bsky.embed.video#view': {
			types.add('video');
			break;
		}
		case 'app.bsky.embed.external#view': {
			const isGif = detectSnippet(media.external!).t === SnippetType.BLUESKY_GIF;
			types.add(isGif ? 'photo' : 'link');
			break;
		}
	}
};

const addRecordType = (types: Set<PostType>, record: { $type?: string }) => {
	switch (record.$type) {
		case 'app.bsky.embed.record#viewRecord':
		case 'app.bsky.embed.record#viewNotFound':
		case 'app.bsky.embed.record#viewBlocked':
		case 'app.bsky.embed.record#viewDetached': {
			types.add('quote');
			break;
		}
		case 'app.bsky.feed.defs#generatorView':
		case 'app.bsky.graph.defs#listView':
		case 'app.bsky.graph.defs#starterPackViewBasic':
		case 'app.bsky.labeler.defs#labelerView': {
			types.add('link');
			break;
		}
	}
};

/** Which kinds of post this embed makes a post. A quote with media is both. */
export const getPostTypes = (embed: Embed): Set<PostType> => {
	const types = new Set<PostType>();

	if (embed) {
		if (embed.$type === 'app.bsky.embed.record#view') {
			addRecordType(types, embed.record);
		} else if (embed.$type === 'app.bsky.embed.recordWithMedia#view') {
			addRecordType(types, embed.record.record);
			addMediaType(types, embed.media);
		} else {
			addMediaType(types, embed);
		}
	}

	return types;
};

/** Whether a post matches any of the ticked kinds. With none ticked, everything does. */
export const matchesPostTypes = (embed: Embed, wanted: readonly PostType[]): boolean => {
	if (wanted.length === 0) {
		return true;
	}

	const types = getPostTypes(embed);
	return wanted.some((type) => types.has(type));
};

/** Whether a post has a photo, video or GIF to show in a grid view */
export const hasGridMedia = (embed: Embed): boolean => {
	const types = getPostTypes(embed);
	return types.has('photo') || types.has('video');
};

/** Links mean nothing in a grid, and quotes can't match while they're hidden */
export const isPostTypeIgnored = (type: PostType, opts: { grid: boolean; showQuotes: boolean }): boolean => {
	return (type === 'link' && opts.grid) || (type === 'quote' && !opts.showQuotes);
};

/**
 * The kinds of post a column asks for, as its timeline should load them.
 * Left out when nothing is left, so the column loads as it did before.
 */
export const resolvePostTypes = (
	ticked: readonly PostType[] | undefined,
	opts: { grid: boolean; showQuotes: boolean },
): PostType[] | undefined => {
	if (!ticked) {
		return;
	}

	const types = POST_TYPES.filter((type) => ticked.includes(type) && !isPostTypeIgnored(type, opts));

	return types.length > 0 ? types : undefined;
};
