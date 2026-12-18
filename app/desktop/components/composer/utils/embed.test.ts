import { describe, expect, it } from 'vitest';

import type { Blob as AtBlob } from '@atcute/lexicons';

import { signal } from '~/utils/signals';

import { createVideoEmbed, withRecordEmbed } from './embed';

const createBlob = (mimeType: string): AtBlob => ({
	$type: 'blob',
	ref: { $link: 'bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku' },
	mimeType,
	size: 10,
});

const VIDEO = createBlob('video/mp4');
const CAPTIONS = createBlob('text/vtt');

const QUOTE = {
	$type: 'app.bsky.embed.record',
	record: {
		uri: 'at://did:plc:alicealicealicealicealic/app.bsky.feed.post/3l',
		cid: 'bafyreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku',
	},
} as const;

describe('embed of a post with a video', () => {
	it('has the alt text, captions and aspect ratio', () => {
		const file = new File(['WEBVTT'], 'cat.vtt');
		const embed = createVideoEmbed(
			{
				file: new File([], 'cat.mov'),
				ratio: { width: 1920, height: 1080 },
				alt: signal('A cat. '.repeat(2_000)),
				captions: [{ lang: 'en', file }],
			},
			VIDEO,
			(blob) => (blob === file ? CAPTIONS : undefined),
		);

		expect(embed).toEqual({
			$type: 'app.bsky.embed.video',
			video: VIDEO,
			alt: 'A cat. '.repeat(2_000),
			aspectRatio: { width: 1920, height: 1080 },
			captions: [{ lang: 'en', file: CAPTIONS }],
		});
	});

	it('leaves out what is not known', () => {
		const embed = createVideoEmbed(
			{ file: new File([], 'cat.mov'), ratio: undefined, alt: signal(''), captions: [] },
			VIDEO,
			() => undefined,
		);

		expect(embed).toStrictEqual({ $type: 'app.bsky.embed.video', video: VIDEO });
	});

	it('goes next to the quoted post', () => {
		const media = { $type: 'app.bsky.embed.video', video: VIDEO } as const;

		expect(withRecordEmbed(media, QUOTE)).toEqual({
			$type: 'app.bsky.embed.recordWithMedia',
			media,
			record: QUOTE,
		});
		expect(withRecordEmbed(undefined, QUOTE)).toEqual(QUOTE);
	});
});
