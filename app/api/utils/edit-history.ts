import type { AppBskyFeedDefs, AppBskyFeedPost } from '@atcute/bluesky';

import { segmentRichText } from '../richtext/segmentize';
import type { FacetFeature } from '../richtext/types';

import { type TextRange, diffWords } from './word-diff';

type PostView = AppBskyFeedDefs.PostView;
type PostRecord = AppBskyFeedPost.Main;

/** A piece of a version's text. */
export interface EditHistorySegment {
	text: string;
	feature: FacetFeature | undefined;
	/**
	 * For a piece of a link, the link's whole text. A change can split a link in
	 * pieces, while whether a link looks misleading goes by all of its text.
	 */
	linkText: string | undefined;
	/** Not in the version before this one */
	added: boolean;
	/** Not in the version after this one */
	removed: boolean;
}

export interface EditHistoryCount {
	kind: 'replies' | 'reposts' | 'quotes' | 'likes';
	count: number;
}

export interface EditHistoryAltText {
	/** Which image, counting from 1 */
	number: number;
	alt: string;
}

/** One version of a post, ready to be shown in its edit history. */
export interface EditHistoryVersion {
	cid: string;
	label: 'Edited' | 'Previous edit' | 'Original';
	/** When the version was made */
	time: string;
	record: PostRecord;
	segments: EditHistorySegment[];
	/** Changes that the text itself doesn't show, such as a link's new target */
	notes: string[];
	/** Images whose alt text differs from the version before or after this one */
	altTexts: EditHistoryAltText[];
	/** This version's own counts, the ones that aren't zero */
	counts: EditHistoryCount[];
}

/**
 * Builds the edit history of a post from `app.bsky.feed.getPostVersions`,
 * whose versions are newest first.
 */
export const buildEditHistory = (versions: PostView[]): EditHistoryVersion[] => {
	const records = versions.map((view) => view.record as PostRecord);
	const last = versions.length - 1;

	// What each version added, compared with the one before it, and what the next one removed from it
	const added: TextRange[][] = versions.map(() => []);
	const removed: TextRange[][] = versions.map(() => []);

	for (let idx = 0; idx < last; idx++) {
		const diff = diffWords(records[idx + 1].text, records[idx].text);

		added[idx] = diff.added;
		removed[idx + 1] = diff.removed;
	}

	return versions.map((view, idx): EditHistoryVersion => {
		const record = records[idx];
		const older = idx < last ? records[idx + 1] : undefined;
		const newer = idx > 0 ? records[idx - 1] : undefined;

		return {
			cid: view.cid,
			label: idx === last ? 'Original' : idx === 0 ? 'Edited' : 'Previous edit',
			// `indexedAt` is the original's time on every version, `editedAt` is absent on the original
			time: view.editedAt ?? view.indexedAt,
			record: record,
			segments: segmentVersion(record, added[idx], removed[idx]),
			notes: older ? describeChanges(older, record) : [],
			altTexts: getChangedAltTexts(record, older, newer),
			counts: getCounts(view),
		};
	});
};

// #region Text

/** Splits a version's text where its facets and its changes begin and end. */
const segmentVersion = (
	record: PostRecord,
	added: TextRange[],
	removed: TextRange[],
): EditHistorySegment[] => {
	const text = record.text;
	let pieces = segmentRichText(text, record.facets);

	// Facets with bad offsets can make the pieces not add up to the text, it's shown without them then
	if (pieces.map((piece) => piece.text).join('') !== text) {
		pieces = segmentRichText(text, undefined);
	}

	const cuts = new Set<number>();
	for (const { start, end } of [...added, ...removed]) {
		cuts.add(start);
		cuts.add(end);
	}

	const isInRanges = (ranges: TextRange[], offset: number) => {
		return ranges.some(({ start, end }) => start <= offset && offset < end);
	};

	const segments: EditHistorySegment[] = [];
	let offset = 0;

	for (const piece of pieces) {
		const end = offset + piece.text.length;
		let start = offset;

		for (let at = offset + 1; at <= end; at++) {
			if (at === end || cuts.has(at)) {
				segments.push({
					text: text.slice(start, at),
					feature: piece.feature,
					linkText: piece.feature?.$type === 'app.bsky.richtext.facet#link' ? piece.text : undefined,
					added: isInRanges(added, start),
					removed: isInRanges(removed, start),
				});

				start = at;
			}
		}

		offset = end;
	}

	return segments;
};

// #endregion

// #region Notes

let languageNames: Intl.DisplayNames | undefined;

const describeLanguages = (langs: string[] | undefined): string => {
	if (!langs || langs.length === 0) {
		return 'none';
	}

	languageNames ??= new Intl.DisplayNames('en', { type: 'language', fallback: 'code' });

	return langs
		.map((code) => {
			try {
				return languageNames!.of(code) ?? code;
			} catch {
				return code;
			}
		})
		.join(', ');
};

/** Link texts and where they go. */
const getLinks = (record: PostRecord): { text: string; uri: string }[] => {
	return segmentRichText(record.text, record.facets).flatMap(({ text, feature }) => {
		return feature?.$type === 'app.bsky.richtext.facet#link' ? [{ text, uri: feature.uri }] : [];
	});
};

/** What changed between two versions that their texts don't show. */
const describeChanges = (older: PostRecord, newer: PostRecord): string[] => {
	const notes: string[] = [];

	const olderLangs = describeLanguages(older.langs);
	const newerLangs = describeLanguages(newer.langs);

	if (olderLangs !== newerLangs) {
		notes.push(`Language changed from ${olderLangs} to ${newerLangs}`);
	}

	const olderLinks = getLinks(older);

	for (const { text, uri } of getLinks(newer)) {
		const sameText = olderLinks.filter((link) => link.text === text);

		if (sameText.length > 0 && !sameText.some((link) => link.uri === uri)) {
			notes.push(`The link "${text}" now goes to ${uri}`);
		}
	}

	return notes;
};

// #endregion

// #region Alt text

/** The alt text of each image in the record, in order. */
const getAltTexts = (record: PostRecord): string[] => {
	let embed: unknown = record.embed;

	if (record.embed?.$type === 'app.bsky.embed.recordWithMedia') {
		embed = record.embed.media;
	}

	const media = embed as
		| { $type?: string; images?: { alt?: string }[]; items?: { alt?: string }[] }
		| undefined;

	switch (media?.$type) {
		case 'app.bsky.embed.images':
			return (media.images ?? []).map((image) => image.alt ?? '');
		case 'app.bsky.embed.gallery':
			return (media.items ?? []).map((image) => image.alt ?? '');
	}

	return [];
};

const getChangedAltTexts = (
	record: PostRecord,
	older: PostRecord | undefined,
	newer: PostRecord | undefined,
): EditHistoryAltText[] => {
	const alts = getAltTexts(record);
	const olderAlts = older && getAltTexts(older);
	const newerAlts = newer && getAltTexts(newer);

	const changed: EditHistoryAltText[] = [];

	alts.forEach((alt, idx) => {
		if ((olderAlts && olderAlts[idx] !== alt) || (newerAlts && newerAlts[idx] !== alt)) {
			changed.push({ number: idx + 1, alt });
		}
	});

	return changed;
};

// #endregion

const getCounts = (view: PostView): EditHistoryCount[] => {
	const counts: EditHistoryCount[] = [
		{ kind: 'replies', count: view.replyCount ?? 0 },
		{ kind: 'reposts', count: view.repostCount ?? 0 },
		{ kind: 'quotes', count: view.quoteCount ?? 0 },
		{ kind: 'likes', count: view.likeCount ?? 0 },
	];

	return counts.filter(({ count }) => count > 0);
};
