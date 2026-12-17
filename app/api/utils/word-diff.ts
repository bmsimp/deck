/** A part of a text, as UTF-16 offsets. */
export interface TextRange {
	start: number;
	end: number;
}

export interface WordDiff {
	/** What the older text has that the newer one doesn't */
	removed: TextRange[];
	/** What the newer text has that the older one doesn't */
	added: TextRange[];
}

interface Token {
	text: string;
	start: number;
	end: number;
	/** Spaces and line breaks, which are never marked by themselves */
	space: boolean;
}

const SPACE_RE = /^\s+$/;

let segmenter: Intl.Segmenter | undefined;

/**
 * Splits text into words, spaces and punctuation. The segmenter knows where
 * words end in languages that don't put spaces between them, such as Japanese,
 * and keeps emoji whole.
 */
const tokenize = (text: string): Token[] => {
	segmenter ??= new Intl.Segmenter(undefined, { granularity: 'word' });

	const tokens: Token[] = [];

	for (const { segment, index } of segmenter.segment(text)) {
		tokens.push({ text: segment, start: index, end: index + segment.length, space: SPACE_RE.test(segment) });
	}

	return tokens;
};

/** Which tokens of each side are part of their longest common sequence. */
const findCommon = (a: Token[], b: Token[]): [keptOlder: boolean[], keptNewer: boolean[]] => {
	const n = a.length;
	const m = b.length;
	const width = m + 1;

	// lengths[i * width + j] is the length of the longest common sequence of a[i..] and b[j..]
	const lengths = new Uint32Array((n + 1) * width);

	for (let i = n - 1; i >= 0; i--) {
		for (let j = m - 1; j >= 0; j--) {
			lengths[i * width + j] =
				a[i].text === b[j].text
					? lengths[(i + 1) * width + j + 1] + 1
					: Math.max(lengths[(i + 1) * width + j], lengths[i * width + j + 1]);
		}
	}

	const keptA = new Array<boolean>(n).fill(false);
	const keptB = new Array<boolean>(m).fill(false);

	let i = 0;
	let j = 0;

	while (i < n && j < m) {
		if (a[i].text === b[j].text) {
			keptA[i++] = true;
			keptB[j++] = true;
		} else if (lengths[(i + 1) * width + j] >= lengths[i * width + j + 1]) {
			i++;
		} else {
			j++;
		}
	}

	return [keptA, keptB];
};

/**
 * Turns the tokens that aren't kept into ranges. Spaces are only marked
 * between two changed words on the same line, so neighboring words read as one change.
 */
const toRanges = (tokens: Token[], kept: boolean[]): TextRange[] => {
	const ranges: TextRange[] = [];
	let last: TextRange | undefined;
	let canJoin = false;

	for (let idx = 0, len = tokens.length; idx < len; idx++) {
		const token = tokens[idx];

		if (token.space) {
			canJoin = canJoin && !token.text.includes('\n');
			continue;
		}

		if (kept[idx]) {
			last = undefined;
			canJoin = false;
			continue;
		}

		if (last !== undefined && canJoin) {
			last.end = token.end;
		} else {
			ranges.push((last = { start: token.start, end: token.end }));
		}

		canJoin = true;
	}

	return ranges;
};

/** Compares two texts word by word. */
export const diffWords = (older: string, newer: string): WordDiff => {
	const a = tokenize(older);
	const b = tokenize(newer);

	const [keptA, keptB] = findCommon(a, b);

	return { removed: toRanges(a, keptA), added: toRanges(b, keptB) };
};
