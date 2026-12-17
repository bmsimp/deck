import { describe, expect, it } from 'vitest';

import { diffWords } from './word-diff';

/** Shows each text with its changed parts in brackets, which is easier to read than offsets. */
const show = (older: string, newer: string) => {
	const { removed, added } = diffWords(older, newer);

	const mark = (text: string, ranges: { start: number; end: number }[]) => {
		let out = '';
		let cursor = 0;

		for (const { start, end } of ranges) {
			out += text.slice(cursor, start) + '[' + text.slice(start, end) + ']';
			cursor = end;
		}

		return out + text.slice(cursor);
	};

	return { older: mark(older, removed), newer: mark(newer, added) };
};

describe('diffWords', () => {
	it('marks nothing when the text is the same', () => {
		expect(show('the cat sat', 'the cat sat')).toEqual({ older: 'the cat sat', newer: 'the cat sat' });
	});

	it('marks an added word in the newer text only', () => {
		expect(show('the cat sat', 'the black cat sat')).toEqual({
			older: 'the cat sat',
			newer: 'the [black] cat sat',
		});
	});

	it('marks a removed word in the older text only', () => {
		expect(show('the black cat sat', 'the cat sat')).toEqual({
			older: 'the [black] cat sat',
			newer: 'the cat sat',
		});
	});

	it('marks a replaced word in both texts, as whole words', () => {
		expect(show('the cat sat', 'the cart sat')).toEqual({
			older: 'the [cat] sat',
			newer: 'the [cart] sat',
		});
	});

	it('joins neighboring changed words into one mark', () => {
		expect(show('I like it', 'I really do like it a lot')).toEqual({
			older: 'I like it',
			newer: 'I [really do] like it [a lot]',
		});
	});

	it('marks everything in a full rewrite', () => {
		expect(show('good morning', 'see you later')).toEqual({
			older: '[good morning]',
			newer: '[see you later]',
		});
	});

	it('keeps line breaks, and marks a word moved to a new line by itself', () => {
		expect(show('first line\nsecond line', 'first line\n\nsecond line\nthird')).toEqual({
			older: 'first line\nsecond line',
			newer: 'first line\n\nsecond line\n[third]',
		});
	});

	it('treats an emoji as a word, without splitting it', () => {
		expect(show('nice 👍🏽', 'nice 👨‍👩‍👧 day')).toEqual({
			older: 'nice [👍🏽]',
			newer: 'nice [👨‍👩‍👧 day]',
		});
	});

	it('marks words in Japanese, which has no spaces between them', () => {
		const { older, newer } = show('今日は良い天気です', '今日は悪い天気です');

		expect(older).toContain('今日は');
		expect(older).toContain('天気です');
		expect(newer).toContain('今日は');
		expect(newer).toContain('天気です');
		expect(older).toMatch(/\[[^\]]*良[^\]]*\]/);
		expect(newer).toMatch(/\[[^\]]*悪[^\]]*\]/);
		// Not the whole sentence
		expect(newer).not.toBe('[今日は悪い天気です]');
	});

	it('handles empty text on either side', () => {
		expect(show('', 'hello there')).toEqual({ older: '', newer: '[hello there]' });
		expect(show('hello there', '')).toEqual({ older: '[hello there]', newer: '' });
	});
});
