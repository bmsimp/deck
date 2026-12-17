import { describe, expect, it, vi } from 'vitest';

import { parseRt } from './composer';
import { linkSelection } from './paste-link';

// The composer module loads the signed-in accounts from `localStorage` on import.
vi.mock('~/api/globals/agent', () => ({ multiagent: {} }));

describe('linkSelection', () => {
	it('turns the selected text into a Markdown link to the pasted URL', () => {
		expect(linkSelection('my site', 'https://example.com/a?b=c#d')).toBe(
			'[my site](https://example.com/a?b=c#d)',
		);
		expect(linkSelection('my site', ' http://example.com\n')).toBe('[my site](http://example.com)');
	});

	it.each(['', 'hello', 'example.com', 'https://', 'mailto:a@example.com', 'javascript:alert(1)'])(
		'leaves pasting %j alone, as it is not a web URL',
		(pasted) => {
			expect(linkSelection('my site', pasted)).toBeUndefined();
		},
	);

	it('leaves pasting more than one URL alone', () => {
		expect(linkSelection('my site', 'https://a.example https://b.example')).toBeUndefined();
		expect(linkSelection('my site', 'https://a.example\nhttps://b.example')).toBeUndefined();
	});

	it('leaves pasting alone when no text is selected', () => {
		expect(linkSelection('', 'https://example.com')).toBeUndefined();
		expect(linkSelection(' \n', 'https://example.com')).toBeUndefined();
	});

	it('lets a pasted URL replace a selected URL', () => {
		expect(linkSelection('https://old.example', 'https://new.example')).toBeUndefined();
	});

	it('pastes as usual over a selection that already has a Markdown link', () => {
		expect(linkSelection('[text](https://old.example)', 'https://new.example')).toBeUndefined();
		expect(linkSelection('see [text](https://old.example) here', 'https://new.example')).toBeUndefined();
	});

	it('links escaped text as it would be posted', () => {
		expect(linkSelection('\\#foo', 'https://example.com')).toBe('[#foo](https://example.com)');
	});

	it('keeps whitespace around the selection out of the link', () => {
		expect(linkSelection(' word ', 'https://example.com')).toBe(' [word](https://example.com) ');
	});

	it('escapes brackets and backslashes so the composer reads back the same text and URL', () => {
		const markdown = linkSelection('a [b] \\ c', 'https://example.com/wiki/Foo_(bar)');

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
