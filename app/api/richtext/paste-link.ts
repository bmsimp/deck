import { parseRt } from './composer';
import { safeUrlParse } from './renderer';

const SURROUNDING_WS_RE = /^(\s*)(.*?)(\s*)$/s;

const isWebUrl = (text: string): boolean => {
	return !/\s/.test(text) && safeUrlParse(text) !== null;
};

/**
 * Returns the Markdown link that should replace `selected` when `pasted` is a
 * single http(s) URL, or undefined if the paste should go through as usual.
 */
export const linkSelection = (selected: string, pasted: string): string | undefined => {
	const url = pasted.trim();
	const [, before, source, after] = SURROUNDING_WS_RE.exec(selected)!;

	// Pasting a URL over another URL is meant to replace it.
	if (source === '' || !isWebUrl(url) || isWebUrl(source)) {
		return;
	}

	let label = '';

	for (const segment of parseRt(source).segments) {
		// Links can't be nested
		if (segment.type === 'mdlink') {
			return;
		}

		// Nothing but brackets and backslashes needs escaping within a link
		if (segment.type !== 'escape') {
			label += segment.raw;
		}
	}

	return `${before}[${label.replace(/[\\\]]/g, '\\$&')}](${url.replace(/[\\)]/g, '\\$&')})${after}`;
};
