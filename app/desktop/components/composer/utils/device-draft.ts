import type { GateState } from '~/api/interaction-settings';

import { signal } from '~/utils/signals';

import type { SerializedComposerState, SerializedPostState } from './draft-db';
import type { ComposerState, MissingMedia, PostState } from './state';

/** Converts between what's in the composer and what device drafts store. */

const copyGate = (gate: GateState | undefined): GateState | undefined => {
	return gate?.type === 'c' ? { ...gate, lists: [...gate.lists] } : gate && { type: gate.type };
};

const copyMissing = (missing: MissingMedia[]): MissingMedia[] => {
	return missing.map(({ kind, index, item, device }) => ({
		kind: kind,
		index: index,
		item: JSON.parse(JSON.stringify(item)),
		device: device && { ...device },
	}));
};

const serializePost = (post: PostState): SerializedPostState => {
	const { gif, video, missing } = post;

	return {
		text: post.text,
		external: post.external,
		gif: gif && { uri: gif.uri, title: gif.title, preview: gif.preview, alt: gif.alt.peek() },
		video: video && {
			file: video.file,
			ratio: video.ratio && { ...video.ratio },
			alt: video.alt.peek(),
			captions: video.captions.map(({ lang, file }) => ({ lang, file })),
		},
		record: post.record,
		images: post.images.map((img) => ({ blob: img.blob, ratio: { ...img.ratio }, alt: img.alt.peek() })),
		tags: [...post.tags],
		labels: [...post.labels],
		languages: [...post.languages],
		...(missing.length > 0 && { missing: copyMissing(missing) }),
	};
};

export const serializeState = (state: ComposerState): SerializedComposerState => {
	return {
		reply: state.reply,
		posts: state.posts.map(serializePost),
		gate: copyGate(state.gate),
		quotesDisabled: state.quotesDisabled,
	};
};

const hydratePost = (post: SerializedPostState): PostState => {
	return {
		text: post.text,
		external: post.external,
		gif: post.gif && { ...post.gif, alt: signal(post.gif.alt) },
		video: post.video && {
			...post.video,
			alt: signal(post.video.alt),
			captions: post.video.captions.map((caption) => ({ ...caption })),
		},
		record: post.record,
		images: post.images.map((img) => ({ blob: img.blob, ratio: { ...img.ratio }, alt: signal(img.alt) })),
		tags: [...post.tags],
		labels: [...post.labels],
		languages: [...post.languages],
		missing: copyMissing(post.missing ?? []),
		extra: undefined,

		_parsed: null,
	};
};

/** None of the draft's own objects are reused, as the composer changes what it's given. */
export const hydrateState = (
	state: SerializedComposerState,
	/** See `getDraftGate` */
	gate: GateState | undefined,
): Pick<ComposerState, 'reply' | 'posts' | 'gate' | 'quotesDisabled'> => {
	return {
		reply: state.reply,
		posts: state.posts.map(hydratePost),
		gate: copyGate(gate),
		quotesDisabled: state.quotesDisabled,
	};
};
