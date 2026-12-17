import { type PreliminarySegment, parseRt } from './composer';
import { safeUrlParse } from './renderer';

const SURROUNDING_WS_RE = /^(\s*)(.*?)(\s*)$/s;

const isWebUrl = (text: string): boolean => {
	return !/\s/.test(text) && safeUrlParse(text) !== null;
};

const getRaw = (segment: PreliminarySegment): string => {
	return segment.type === 'mdlink' ? segment.raw.join('') : segment.raw;
};

interface LocatedSegment {
	type: PreliminarySegment['type'];
	raw: string;
	start: number;
	end: number;
}

/** Returns the segments of the composer's text, with where each one starts and ends. */
const locateSegments = (text: string): LocatedSegment[] => {
	let offset = 0;

	return parseRt(text).segments.map((segment) => {
		const raw = getRaw(segment);
		const start = offset;
		offset += raw.length;

		return { type: segment.type, raw, start, end: offset };
	});
};

const isMentionOrTag = (segment: LocatedSegment): boolean => {
	return segment.type === 'mention' || segment.type === 'tag';
};

/**
 * Returns the Markdown link that should replace the selection in `text` when
 * `pasted` is a single http(s) URL, or undefined if the paste should go through
 * as usual. Linking never adds a mention or hashtag to the text around the link.
 */
export const linkSelection = (
	text: string,
	start: number,
	end: number,
	pasted: string,
): string | undefined => {
	const url = pasted.trim();
	const [, before, source, after] = SURROUNDING_WS_RE.exec(text.slice(start, end))!;

	// Pasting a URL over another URL is meant to replace it.
	if (source === '' || !isWebUrl(url) || isWebUrl(source)) {
		return;
	}

	const segments = locateSegments(text);

	// Links can't be nested
	if (segments.some((segment) => segment.type === 'mdlink' && segment.start < end && segment.end > start)) {
		return;
	}

	// The link has its own escaping, so drop the backslashes that escape syntax outside of one
	const label = parseRt(source)
		.segments.filter((segment) => segment.type !== 'escape')
		.map(getRaw)
		.join('');

	const link = `[${label.replace(/[\\\]]/g, '\\$&')}](${url.replace(/[\\)]/g, '\\$&')})`;

	const linkStart = start + before.length;
	const linkEnd = linkStart + link.length;

	// Linking part of a word can turn the rest into a mention or hashtag, so escape it if needed
	for (const suffix of ['', '\\']) {
		const replacement = before + link + after + suffix;
		const next = locateSegments(text.slice(0, start) + replacement + text.slice(end));
		const shift = replacement.length - (end - start);

		// What comes before can change how the link is read, such as a backslash or an unclosed bracket
		const isLinkRead = next.some((segment) => {
			return segment.type === 'mdlink' && segment.start === linkStart && segment.end === linkEnd;
		});

		const addsMentionOrTag = next.filter(isMentionOrTag).some((segment) => {
			// Text after the selection has moved, so map it back to where it was
			const oldStart = segment.start < linkStart ? segment.start : segment.start - shift;
			return !segments.some((old) => {
				return isMentionOrTag(old) && old.start === oldStart && old.raw === segment.raw;
			});
		});

		if (isLinkRead && !addsMentionOrTag) {
			return replacement;
		}
	}

	return;
};
