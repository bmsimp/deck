import { unwrap } from 'solid-js/store';

import type { AppBskyDraftDefs } from '@atcute/bluesky';
import type { Did, ResourceUri } from '@atcute/lexicons';

import { systemLanguages } from '~/api/globals/platform';
import type { GateState } from '~/api/interaction-settings';
import { type PreliminaryRichText, getRtLength, parseRt } from '~/api/richtext/composer';

import type { PreferencesSchema } from '~/desktop/globals/settings';

import type { ComposedImage } from '~/utils/image';
import type { Signal } from '~/utils/signals';
import type { ComposedVideo } from '~/utils/video';

export interface ParsedPost {
	t: string;
	r: PreliminaryRichText;
}

export interface ComposedGif {
	uri: string;
	title: string;
	/** Still image, a URL if it came from a search */
	preview: Blob | string | undefined;
	/** Written by the user, the title is used if it's empty */
	alt: Signal<string>;
}

/** Media of a synced draft that this browser doesn't have */
export interface MissingMedia {
	kind: 'image' | 'video';
	/** Where it goes among the images of the post */
	index: number;
	/** What the draft says about it, to be saved as is */
	item: AppBskyDraftDefs.DraftEmbedImage | AppBskyDraftDefs.DraftEmbedVideo;
	/** Where it might be, `undefined` if it's gone from this browser */
	device: { id?: string; name?: string } | undefined;
}

/** A draft kept only in this browser */
export interface OpenDeviceDraft {
	type: 'device';
	id: string;
	/** Which account it's for, if any */
	author: Did | undefined;
}

/** A draft stored on Bluesky for one account */
export interface OpenSyncedDraft {
	type: 'synced';
	id: string;
	author: Did;
	/** What it was when it was opened */
	draft: AppBskyDraftDefs.Draft;
	/** Where this browser keeps the media of the draft */
	paths: ReadonlyMap<Blob, string>;
}

export type OpenDraft = OpenDeviceDraft | OpenSyncedDraft;

export interface PostState {
	text: string;
	external: string | undefined;
	/** Can't be combined with images or an external link */
	gif: ComposedGif | undefined;
	/** Can't be combined with images, a GIF or an external link */
	video: ComposedVideo | undefined;
	record: ResourceUri | undefined;
	images: ComposedImage[];
	tags: string[];
	labels: string[];
	languages: string[];
	/** Only if it's from a draft */
	missing: MissingMedia[];
	/** Fields of a synced draft that this app has no use for */
	extra: Record<string, unknown> | undefined;

	_parsed: ParsedPost | null;
}

export interface ComposerState {
	/** Which account we're posting from */
	author: Did | undefined;
	/** Which draft is being edited, it's only updated or removed if it's for the account we're posting from */
	draft: OpenDraft | undefined;
	/** What it's replying to */
	reply: string | undefined;
	/** Posts to send, up to a max of 9 posts */
	posts: PostState[];
	/** Who can reply to the thread, `undefined` uses the default of the account we're posting from */
	gate: GateState | undefined;
	/** Whether nobody can quote the posts, `undefined` uses that account's default too */
	quotesDisabled: boolean | undefined;
}

export const getComposerLanguage = (preferences: PreferencesSchema) => {
	const prefs = preferences.language;
	const lang = prefs.defaultPostLanguage;

	if (lang === 'none') {
		return [];
	}
	if (lang === 'system') {
		return [systemLanguages[0]];
	}

	return [lang];
};

export const createPostState = (preferences: PreferencesSchema): PostState => {
	return {
		text: '',
		external: undefined,
		gif: undefined,
		video: undefined,
		record: undefined,
		images: [],
		tags: [],
		labels: [],
		languages: getComposerLanguage(preferences),
		missing: [],
		extra: undefined,

		_parsed: null,
	};
};

export const createComposerState = (preferences: PreferencesSchema): ComposerState => {
	return {
		author: undefined,
		draft: undefined,
		reply: undefined,
		gate: undefined,
		quotesDisabled: undefined,
		posts: [createPostState(preferences)],
	};
};

export const getPostRt = (post: PostState): PreliminaryRichText => {
	const unwrapped = unwrap(post);

	const text = post.text;
	const existing = unwrapped._parsed;

	if (existing === null || existing.t !== text) {
		return (unwrapped._parsed = { t: text, r: parseRt(text) }).r;
	}

	return existing.r;
};

export const isStateFilled = (state: ComposerState) => {
	const posts = state.posts;

	for (let i = 0, il = posts.length; i < il; i++) {
		const draft = posts[i];

		const hasMedia = draft.images.length > 0 || draft.missing.length > 0 || draft.gif || draft.video;
		if (hasMedia || getRtLength(getPostRt(draft)) > 0) {
			return true;
		}
	}

	return false;
};
