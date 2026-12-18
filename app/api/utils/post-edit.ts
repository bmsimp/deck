import type { AppBskyFeedPost } from '@atcute/bluesky';

import { getUtf8Length, parseRt } from '../richtext/composer';
import { graphemeLen } from '../richtext/intl';
import type { Facet } from '../richtext/types';

type PostRecord = AppBskyFeedPost.Main;

/** How long after a post is indexed Bluesky accepts an edit to it. */
export const EDIT_WINDOW_MS = 5 * 60_000;

/** The same limits as the composer */
export const MAX_POST_LENGTH = 300;
/** The lexicon's limit on the text, in UTF-8 bytes */
const MAX_POST_BYTES = 3000;
export const MAX_ALT_LENGTH = 5000;

/** The content warnings the composer offers */
export const CONTENT_WARNINGS = ['sexual', 'nudity', 'porn', 'graphic-media'] as const;

/**
 * How long is left to edit a post, in milliseconds. Zero once the edit window
 * has closed, or if the post has already been edited: Bluesky takes one edit.
 */
export const getEditTimeLeft = (
	post: { indexedAt: string; editedAt: string | undefined },
	now: number = Date.now(),
): number => {
	if (post.editedAt !== undefined) {
		return 0;
	}

	const left = new Date(post.indexedAt).getTime() + EDIT_WINDOW_MS - now;
	return left > 0 ? left : 0;
};

/** Formats the time left as `m:ss`. */
export const formatEditTimeLeft = (ms: number): string => {
	const total = Math.ceil(ms / 1_000);
	const minutes = Math.floor(total / 60);
	const seconds = total % 60;

	return `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
};

/** An image or video whose alt text can be edited. */
export interface EditableMedia {
	kind: 'image' | 'video';
	alt: string;
}

/** What an edit can change. */
export interface PostEdit {
	text: string;
	langs: string[];
	/** The alt text of each item in `getEditableMedia`, in the same order */
	alts: string[];
	/** Self-labels, which can only be added */
	labels: string[];
}

type AltHolder = { alt?: string };

/** The objects in a post's embed that hold alt text, in the order they're shown. */
const getAltHolders = (embed: PostRecord['embed'] | object | undefined): [AltHolder, 'image' | 'video'][] => {
	if (!embed || !('$type' in embed)) {
		return [];
	}

	const media = embed as any;

	switch (media.$type) {
		case 'app.bsky.embed.images': {
			return (media.images as AltHolder[]).map((image) => [image, 'image']);
		}
		case 'app.bsky.embed.gallery': {
			return (media.items as AltHolder[]).map((item) => [item, 'image']);
		}
		case 'app.bsky.embed.video': {
			return [[media as AltHolder, 'video']];
		}
		case 'app.bsky.embed.recordWithMedia': {
			return getAltHolders(media.media);
		}
	}

	return [];
};

export const getEditableMedia = (record: PostRecord): EditableMedia[] => {
	return getAltHolders(record.embed).map(([holder, kind]) => ({ kind, alt: holder.alt ?? '' }));
};

export const getSelfLabels = (record: PostRecord): string[] => {
	const labels = record.labels;

	if (labels?.$type !== 'com.atproto.label.defs#selfLabels') {
		return [];
	}

	return labels.values.map((label) => label.val);
};

/** The edit that changes nothing, to start from. */
export const getPostEdit = (record: PostRecord): PostEdit => {
	return {
		text: record.text,
		langs: record.langs?.slice() ?? [],
		alts: getEditableMedia(record).map((media) => media.alt),
		labels: getSelfLabels(record),
	};
};

const isHighSurrogate = (code: number) => code >= 0xd800 && code <= 0xdbff;

/** A facet's range as UTF-16 offsets into the text. */
interface FacetRange {
	start: number;
	end: number;
	facet: Facet;
	/** Where the facet is in the record's list */
	index: number;
}

/** Undefined if a facet doesn't start and end between characters, or overlaps another. */
const toFacetRanges = (text: string, facets: Facet[]): FacetRange[] | undefined => {
	// UTF-16 offset of each UTF-8 byte offset that falls between two characters
	const offsets = new Map<number, number>();
	let byte = 0;

	for (let idx = 0; idx <= text.length; ) {
		offsets.set(byte, idx);

		if (idx === text.length) {
			break;
		}

		const code = text.codePointAt(idx)!;
		const units = code > 0xffff ? 2 : 1;

		byte += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
		idx += units;
	}

	const ranges: FacetRange[] = [];

	for (const [index, facet] of facets.entries()) {
		const start = offsets.get(facet.index.byteStart);
		const end = offsets.get(facet.index.byteEnd);

		if (start === undefined || end === undefined || end <= start) {
			return undefined;
		}

		ranges.push({ start, end, facet, index });
	}

	ranges.sort((a, b) => a.start - b.start);

	for (let idx = 1; idx < ranges.length; idx++) {
		if (ranges[idx].start < ranges[idx - 1].end) {
			return undefined;
		}
	}

	return ranges;
};

/** How the old text lines up with the new one. */
interface Alignment {
	/** Where each facet is in the new text, in UTF-16 offsets, in the order of the facet ranges */
	facets: { start: number; end: number }[];
	/**
	 * Offsets in the new text that touch a change: both sides of anything added,
	 * and where anything was removed.
	 */
	dirty: boolean[];
}

/**
 * Lines up two texts, keeping as much of the old text as it can, with each
 * facet's text kept whole or not at all. Undefined if a facet's text isn't kept.
 */
const alignText = (prev: string, next: string, ranges: FacetRange[]): Alignment | undefined => {
	const max = Math.min(prev.length, next.length);

	// Only the part between the common start and end needs to be compared
	let prefix = 0;
	while (prefix < max && prev.charCodeAt(prefix) === next.charCodeAt(prefix)) {
		prefix++;
	}
	if (prefix > 0 && isHighSurrogate(prev.charCodeAt(prefix - 1))) {
		prefix--;
	}
	for (const range of ranges) {
		if (range.start < prefix && prefix < range.end) {
			prefix = range.start;
		}
	}

	let suffix = 0;
	while (
		suffix < max - prefix &&
		prev.charCodeAt(prev.length - 1 - suffix) === next.charCodeAt(next.length - 1 - suffix)
	) {
		suffix++;
	}
	if (suffix > 0 && isHighSurrogate(prev.charCodeAt(prev.length - suffix - 1))) {
		suffix--;
	}
	for (const range of ranges) {
		const at = prev.length - suffix;
		if (range.start < at && at < range.end) {
			suffix = prev.length - range.end;
		}
	}

	const prevEnd = prev.length - suffix;
	const nextEnd = next.length - suffix;
	const shift = next.length - prev.length;

	// The old middle as tokens: one per UTF-16 unit, or one for a whole facet
	const tokens: { start: number; end: number; range: number }[] = [];
	for (let idx = prefix, r = 0; idx < prevEnd; ) {
		while (r < ranges.length && ranges[r].end <= idx) {
			r++;
		}

		// The start and end are never inside a facet, so neither is idx
		const range = ranges[r];
		if (range && range.start === idx) {
			tokens.push({ start: idx, end: range.end, range: r });
			idx = range.end;
			r++;
		} else {
			tokens.push({ start: idx, end: idx + 1, range: -1 });
			idx++;
		}
	}

	const n = tokens.length;
	const m = nextEnd - prefix;
	const width = m + 1;

	const matchLength = (i: number, j: number): number => {
		const token = tokens[i];
		const len = token.end - token.start;

		if (token.range === -1) {
			return prev.charCodeAt(token.start) === next.charCodeAt(prefix + j) ? 1 : 0;
		}

		return j + len <= m && next.startsWith(prev.slice(token.start, token.end), prefix + j) ? len : 0;
	};

	// kept[i * width + j]: the most old text that can be kept from tokens[i..] and the new middle from j
	const kept = new Uint16Array((n + 1) * width);
	for (let i = n - 1; i >= 0; i--) {
		for (let j = m - 1; j >= 0; j--) {
			const len = matchLength(i, j);
			const skip = Math.max(kept[(i + 1) * width + j], kept[i * width + j + 1]);

			kept[i * width + j] = len !== 0 ? Math.max(skip, len + kept[(i + 1) * width + j + len]) : skip;
		}
	}

	const dirty = new Array<boolean>(next.length + 1).fill(false);
	const placed = new Map<number, { start: number; end: number }>();

	let i = 0;
	let j = 0;
	while (i < n || j < m) {
		const len = i < n && j < m ? matchLength(i, j) : 0;

		if (len !== 0 && kept[i * width + j] === len + kept[(i + 1) * width + j + len]) {
			if (tokens[i].range !== -1) {
				placed.set(tokens[i].range, { start: prefix + j, end: prefix + j + len });
			}
			i++;
			j += len;
		} else if (i < n && (j === m || kept[(i + 1) * width + j] >= kept[i * width + j + 1])) {
			// Removed from the old text
			if (tokens[i].range !== -1) {
				return undefined;
			}
			dirty[prefix + j] = true;
			i++;
		} else {
			// Added in the new text
			dirty[prefix + j] = dirty[prefix + j + 1] = true;
			j++;
		}
	}

	const facets = ranges.map((range, r) => {
		if (range.end <= prefix) {
			return { start: range.start, end: range.end };
		}
		if (range.start >= prevEnd) {
			return { start: range.start + shift, end: range.end + shift };
		}
		return placed.get(r)!;
	});

	return { facets, dirty };
};

/** The UTF-16 ranges of the links, mentions and hashtags that the composer would find in a text. */
const findRichText = (text: string): [start: number, end: number][] => {
	const ranges: [number, number][] = [];
	let offset = 0;

	for (const segment of parseRt(text).segments) {
		const raw = typeof segment.raw === 'string' ? segment.raw : segment.raw.join('');
		const start = offset;

		offset += raw.length;

		if (segment.type !== 'text' && segment.type !== 'escape') {
			ranges.push([start, offset]);
		}
	}

	return ranges;
};

/**
 * Moves the facets of the old text to where the same text is in the new one.
 * Undefined if the edit adds, removes or changes a link, mention or hashtag.
 */
const moveFacets = (prev: string, next: string, facets: Facet[]): Facet[] | undefined => {
	const ranges = toFacetRanges(prev, facets);
	if (!ranges) {
		return undefined;
	}

	const alignment = alignText(prev, next, ranges);
	if (!alignment) {
		return undefined;
	}

	const moved = alignment.facets;

	// Anything the composer would make a facet of, at a change, has to be one of the kept facets.
	// Text away from the changes was there before, and so was anything found in it.
	for (const [start, end] of findRichText(next)) {
		let touched = false;
		for (let at = start; at <= end && !touched; at++) {
			touched = alignment.dirty[at];
		}

		if (touched && !moved.some((range) => range.start <= start && end <= range.end)) {
			return undefined;
		}
	}

	const result = facets.slice();

	ranges.forEach(({ facet, index }, r) => {
		const byteStart = getUtf8Length(next.slice(0, moved[r].start));
		const byteEnd = byteStart + getUtf8Length(next.slice(moved[r].start, moved[r].end));

		if (byteStart !== facet.index.byteStart || byteEnd !== facet.index.byteEnd) {
			result[index] = { ...facet, index: { ...facet.index, byteStart, byteEnd } };
		}
	});

	return result;
};

export type EditProblem = 'unchanged' | 'empty' | 'too-long' | 'alt-too-long' | 'rich-text' | 'labels-removed';

export type EditResult = { ok: true; record: PostRecord } | { ok: false; problem: EditProblem };

/** Why an edit can't be saved, for showing under the form. Undefined when there's nothing to say. */
export const describeEditProblem = (problem: EditProblem): string | undefined => {
	switch (problem) {
		case 'unchanged':
			return undefined;
		case 'empty':
			return `A post without an image or video needs some text.`;
		case 'too-long':
			return `The text is longer than ${MAX_POST_LENGTH} characters.`;
		case 'alt-too-long':
			return `Alt text can't be longer than ${MAX_ALT_LENGTH} characters.`;
		case 'rich-text':
			return `Links, mentions and hashtags can't be added, removed or changed in an edit.`;
		case 'labels-removed':
			return `Content warnings can be added, but not removed.`;
	}
};

/**
 * Applies an edit to a post's record, changing only what Bluesky accepts in
 * an edit: the text and its facets' positions, the languages, alt text, and
 * added self-labels. Everything else stays as it is.
 */
export const applyPostEdit = (original: PostRecord, edit: PostEdit): EditResult => {
	const record: PostRecord = structuredClone(original);
	let changed = false;

	// Text
	if (edit.text !== original.text) {
		if (edit.text.trim() === '' && getEditableMedia(original).length === 0) {
			return { ok: false, problem: 'empty' };
		}
		if (graphemeLen(edit.text) > MAX_POST_LENGTH || getUtf8Length(edit.text) > MAX_POST_BYTES) {
			return { ok: false, problem: 'too-long' };
		}

		const facets = moveFacets(original.text, edit.text, original.facets ?? []);

		if (!facets) {
			return { ok: false, problem: 'rich-text' };
		}

		record.text = edit.text;
		if (original.facets) {
			record.facets = facets;
		}

		changed = true;
	}

	// Languages
	const langs = original.langs ?? [];
	if (edit.langs.length !== langs.length || edit.langs.some((lang, idx) => lang !== langs[idx])) {
		if (edit.langs.length !== 0) {
			record.langs = edit.langs.slice() as PostRecord['langs'];
		} else {
			delete record.langs;
		}

		changed = true;
	}

	// Alt text
	const holders = getAltHolders(record.embed);
	for (let idx = 0; idx < holders.length; idx++) {
		const [holder] = holders[idx];
		const alt = edit.alts[idx];

		if (alt === undefined || alt === (holder.alt ?? '')) {
			continue;
		}
		if (graphemeLen(alt) > MAX_ALT_LENGTH) {
			return { ok: false, problem: 'alt-too-long' };
		}

		holder.alt = alt;
		changed = true;
	}

	// Content warnings
	const labels = getSelfLabels(original);
	if (labels.some((label) => !edit.labels.includes(label))) {
		return { ok: false, problem: 'labels-removed' };
	}

	const added = edit.labels.filter((label, idx) => !labels.includes(label) && edit.labels.indexOf(label) === idx);
	if (added.length !== 0) {
		const existing = original.labels?.$type === 'com.atproto.label.defs#selfLabels' ? original.labels.values : [];

		record.labels = {
			$type: 'com.atproto.label.defs#selfLabels',
			values: [...existing, ...added.map((val) => ({ val }))],
		};

		changed = true;
	}

	if (!changed) {
		return { ok: false, problem: 'unchanged' };
	}

	return { ok: true, record };
};
