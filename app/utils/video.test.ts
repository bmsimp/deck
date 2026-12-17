import { describe, expect, it } from 'vitest';

import { getCaptionError, getVideoFileError } from './video';

const createFile = (size: number, type: string) => ({ size, type }) as File;

describe('picking a video', () => {
	it.each(['video/mp4', 'video/quicktime', 'video/webm', 'video/mpeg'])('accepts %s up to 300 MB', (type) => {
		expect(getVideoFileError(createFile(300_000_000, type))).toBeUndefined();
		expect(getVideoFileError(createFile(300_000_001, type))).toBe(`Videos can't be larger than 300 MB`);
	});

	it('turns down other formats and empty files', () => {
		expect(getVideoFileError(createFile(1_000, 'video/x-matroska'))).toMatch(/format/);
		expect(getVideoFileError(createFile(0, 'video/mp4'))).toMatch(/empty/);
	});
});

describe('picking captions', () => {
	it('accepts WebVTT files up to 20 kB', async () => {
		const pad = (length: number) => 'WEBVTT'.padEnd(length, '\n');

		expect(await getCaptionError(new File([pad(20_000)], 'a.vtt'))).toBeUndefined();
		expect(await getCaptionError(new File(['\uFEFFWEBVTT\n'], 'a.vtt'))).toBeUndefined();
		expect(await getCaptionError(new File([pad(20_001)], 'a.vtt'))).toMatch(/20 kB/);
	});

	it('turns down other files', async () => {
		expect(await getCaptionError(new File(['1\n00:00:01,000 --> 00:00:02,000'], 'a.srt'))).toMatch(/WebVTT/);
	});
});
