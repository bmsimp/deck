import { describe, expect, it, vi } from 'vitest';

import { getRtText, parseRt } from './composer';
import { linkSelection } from './paste-link';

// The composer module loads the signed-in accounts from `localStorage` on import.
vi.mock('~/api/globals/agent', () => ({ multiagent: {} }));

/** Pastes over the part of the text between « and », and returns the new text. */
const paste = (marked: string, pasted: string): string | undefined => {
	const start = marked.indexOf('«');
	const end = marked.indexOf('»') - 1;
	const text = marked.replace(/[«»]/g, '');

	const link = linkSelection(text, start, end, pasted);
	return link !== undefined ? text.slice(0, start) + link + text.slice(end) : undefined;
};

describe('linkSelection', () => {
	it('turns the selected text into a Markdown link to the pasted URL', () => {
		expect(paste('Read the «docs» now', 'https://example.com/a?b=c#d')).toBe(
			'Read the [docs](https://example.com/a?b=c#d) now',
		);
		expect(paste('«my site»', ' http://example.com\n')).toBe('[my site](http://example.com)');
	});

	it.each(['', 'hello', 'example.com', 'https://', 'mailto:a@example.com', 'javascript:alert(1)'])(
		'leaves pasting %j alone, as it is not a web URL',
		(pasted) => {
			expect(paste('«my site»', pasted)).toBeUndefined();
		},
	);

	it('leaves pasting more than one URL alone', () => {
		expect(paste('«my site»', 'https://a.example https://b.example')).toBeUndefined();
		expect(paste('«my site»', 'https://a.example\nhttps://b.example')).toBeUndefined();
	});

	it('leaves pasting alone when no text is selected', () => {
		expect(paste('my«» site', 'https://example.com')).toBeUndefined();
		expect(paste('my« \n»site', 'https://example.com')).toBeUndefined();
	});

	it('lets a pasted URL replace a selected URL', () => {
		expect(paste('«https://old.example»', 'https://new.example')).toBeUndefined();
		expect(paste('[text](«https://old.example»)', 'https://new.example')).toBeUndefined();
	});

	it.each([
		'«[text](https://old.example)»',
		'«see [text](https://old.example) here»',
		'[«text»](https://old.example)',
		'«[text»](https://old.example)',
		'[text](https://«old».example)',
	])('pastes as usual over %s, as links cannot be nested', (marked) => {
		expect(paste(marked, 'https://new.example')).toBeUndefined();
	});

	it.each(['https://«example».com', '[see «docs»', '\\«#foo»', '#foo«bar»'])(
		'pastes as usual over %s, as the text before it would break the link',
		(marked) => {
			expect(paste(marked, 'https://new.example')).toBeUndefined();
		},
	);

	it('links next to an existing link', () => {
		expect(paste('[a](https://a.example) «b»', 'https://b.example')).toBe(
			'[a](https://a.example) [b](https://b.example)',
		);
	});

	it('links escaped text as it would be posted', () => {
		expect(paste('«\\#foo»', 'https://example.com')).toBe('[#foo](https://example.com)');
	});

	it('does not turn the rest of a word into a mention', () => {
		const markdown = paste('«user»@example.com', 'https://example.org');

		expect(markdown).toBe('[user](https://example.org)\\@example.com');
		expect(getRtText(parseRt(markdown!))).toBe('user@example.com');
		expect(parseRt(markdown!).segments.map((segment) => segment.type)).not.toContain('mention');
	});

	it('does not turn the rest of a word into a hashtag', () => {
		const markdown = paste('Learn «C»#now', 'https://example.org');

		expect(markdown).toBe('Learn [C](https://example.org)\\#now');
		expect(getRtText(parseRt(markdown!))).toBe('Learn C#now');
		expect(parseRt(markdown!).segments.map((segment) => segment.type)).not.toContain('tag');
	});

	it('pastes as usual when linking the end of a handle would mention a different one', () => {
		expect(paste('@alice.example.x«yz»', 'https://example.org')).toBeUndefined();
	});

	it.each([
		['«hi» @alice.example #foo', '[hi](https://example.org) @alice.example #foo'],
		['@alice.example #foo «hi»', '@alice.example #foo [hi](https://example.org)'],
		['#foo «hi »@alice.example', '#foo [hi](https://example.org) @alice.example'],
		['@alice.example «hi»\n#foo', '@alice.example [hi](https://example.org)\n#foo'],
		['«@alice.example» #foo', '[@alice.example](https://example.org) #foo'],
		// Already a hashtag before linking, so it stays one
		['«\\\\»#foo', '[\\\\](https://example.org)#foo'],
	])('links whole words next to mentions and hashtags in %j', (marked, expected) => {
		expect(paste(marked, 'https://example.org')).toBe(expected);
	});

	it('links part of a word without escaping when the rest is plain text', () => {
		expect(paste('«user»@example', 'https://example.org')).toBe('[user](https://example.org)@example');
		expect(paste('«C»# now', 'https://example.org')).toBe('[C](https://example.org)# now');
	});

	it('keeps whitespace around the selection out of the link', () => {
		expect(paste('a« word »b', 'https://example.com')).toBe('a [word](https://example.com) b');
	});

	it('escapes brackets and backslashes so the composer reads back the same text and URL', () => {
		const markdown = paste('«a [b] \\ c»', 'https://example.com/wiki/Foo_(bar)');

		expect(parseRt(markdown!).segments).toEqual([
			expect.objectContaining({
				type: 'mdlink',
				text: 'a [b] \\ c',
				uri: 'https://example.com/wiki/Foo_(bar)',
				valid: true,
			}),
		]);
	});
});
