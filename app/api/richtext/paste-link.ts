import { type PreliminarySegment, parseRt } from './composer';
import { safeUrlParse } from './renderer';

const SURROUNDING_WS_RE = /^(\s*)(.*?)(\s*)$/s;

const isWebUrl = (text: string): boolean => {
	return !/\s/.test(text) && safeUrlParse(text) !== null;
};

const getRaw = (segment: PreliminarySegment): string => {
	return segment.type === 'mdlink' ? segment.raw.join('') : segment.raw;
};

/** Returns where each Markdown link in the composer's text starts and ends. */
const findMarkdownLinks = (text: string): { start: number; end: number }[] => {
	const links: { start: number; end: number }[] = [];
	let offset = 0;

	for (const segment of parseRt(text).segments) {
		const start = offset;
		offset += getRaw(segment).length;

		if (segment.type === 'mdlink') {
			links.push({ start, end: offset });
		}
	}

	return links;
};

/**
 * Returns the Markdown link that should replace the selection in `text` when
 * `pasted` is a single http(s) URL, or undefined if the paste should go through
 * as usual.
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

	// Links can't be nested
	if (findMarkdownLinks(text).some((link) => link.start < end && link.end > start)) {
		return;
	}

	// The link has its own escaping, so drop the backslashes that escape syntax outside of one
	const label = parseRt(source)
		.segments.filter((segment) => segment.type !== 'escape')
		.map(getRaw)
		.join('');

	const link = `[${label.replace(/[\\\]]/g, '\\$&')}](${url.replace(/[\\)]/g, '\\$&')})`;

	// What comes before can change how the link is read, such as a backslash or an unclosed bracket
	const linkStart = start + before.length;
	const linkEnd = linkStart + link.length;
	const next = text.slice(0, linkStart) + link + after + text.slice(end);

	if (!findMarkdownLinks(next).some((found) => found.start === linkStart && found.end === linkEnd)) {
		return;
	}

	return before + link + after;
};
