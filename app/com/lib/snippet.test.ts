import { describe, expect, it } from 'vitest';

import { type GifSource, SnippetType, detectSnippet, orderGifSources } from './snippet';

const KLIPY_BASE = 'https://static.klipy.com/ii/9294a2e836d178ddc22430dd7765727e/97/68';
const KLIPY_GIF = `${KLIPY_BASE}/dAnsdMF9BPI1SSoJ1x.gif`;

const WEBM = { u: `${KLIPY_BASE}/XelxXatW6HOM7dS.webm`, t: 'video/webm' };
const MP4 = { u: `${KLIPY_BASE}/yJANp8SmUel1Be.mp4`, t: 'video/mp4' };

const detect = (uri: string, description = '') =>
	detectSnippet({ uri: uri as `${string}:${string}`, description });

describe('orderGifSources', () => {
	const sources = [WEBM, MP4] as GifSource[];

	const IOS =
		'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
	const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)';
	const CHROMIUM = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0';

	it.each([
		['Safari on macOS', `${MAC} Version/26.0 Safari/605.1.15`],
		['Safari on iOS', `${IOS} Version/26.0 Mobile/15E148 Safari/604.1`],
		['Chrome on iOS', `${IOS} CriOS/140.0.0.0 Mobile/15E148 Safari/604.1`],
		['an app on the iPhone home screen', `${IOS} Mobile/15E148`],
		['an app on the iPad home screen', MAC],
	])('puts MP4 first for %s', (_name, userAgent) => {
		expect(orderGifSources(sources, userAgent)).toEqual([MP4, WEBM]);
	});

	it.each([
		['Chrome', `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROMIUM} Safari/537.36`],
		['Edge', `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROMIUM} Safari/537.36 Edg/140.0.0.0`],
		['Chrome on Android', `Mozilla/5.0 (Linux; Android 10; K) ${CHROMIUM} Mobile Safari/537.36`],
		['Firefox', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:143.0) Gecko/20100101 Firefox/143.0'],
	])('keeps WebM first for %s', (_name, userAgent) => {
		expect(orderGifSources(sources, userAgent)).toEqual([WEBM, MP4]);
	});
});

describe('detectSnippet', () => {
	describe('KLIPY', () => {
		it('plays a GIF posted from the official app, straight from KLIPY', () => {
			const uri = `${KLIPY_GIF}?hh=348&ww=498&mp4=yJANp8SmUel1Be&webm=XelxXatW6HOM7dS`;

			expect(detect(uri, 'Alt: a hand rolling')).toEqual({
				t: SnippetType.BLUESKY_GIF,
				s: [WEBM, MP4],
				r: '498/348',
				d: 'a hand rolling',
			});
		});

		it.each([
			['webm', 'webm=XelxXatW6HOM7dS', WEBM],
			['mp4', 'mp4=yJANp8SmUel1Be', MP4],
		])('plays with only the %s file', (_name, query, source) => {
			expect(detect(`${KLIPY_GIF}?hh=348&ww=498&${query}`)).toMatchObject({
				t: SnippetType.BLUESKY_GIF,
				s: [source],
			});
		});

		it.each([
			['no video files', `${KLIPY_GIF}?hh=348&ww=498`],
			['no size', `${KLIPY_GIF}?mp4=yJANp8SmUel1Be`],
			['a zero size', `${KLIPY_GIF}?hh=0&ww=498&mp4=yJANp8SmUel1Be`],
			['a size that is not a number', `${KLIPY_GIF}?hh=1;x&ww=498&mp4=yJANp8SmUel1Be`],
			['a file name that leaves the folder', `${KLIPY_GIF}?hh=348&ww=498&mp4=..%2Fother`],
			['an unknown path', 'https://static.klipy.com/other/a.gif?hh=348&ww=498&mp4=yJANp8SmUel1Be'],
		])('stays a link card with %s', (_name, uri) => {
			expect(detect(uri)).toEqual({ t: SnippetType.LINK, d: 'static.klipy.com' });
		});
	});

	describe('Tenor', () => {
		const uri = 'https://media.tenor.com/abc123AAAAC/cat-hello.gif?hh=200&ww=300';

		it('plays from the Bluesky CDN', () => {
			expect(detect(uri, 'ALT: Cat Hello')).toEqual({
				t: SnippetType.BLUESKY_GIF,
				s: [
					{ u: 'https://t.gifs.bsky.app/abc123AAAP3/cat-hello.webm', t: 'video/webm' },
					{ u: 'https://t.gifs.bsky.app/abc123AAAP1/cat-hello.mp4', t: 'video/mp4' },
				],
				r: '300/200',
				d: 'Cat Hello',
			});
		});

		it.each([
			['ALT: default text', 'default text'],
			['Alt: written text', 'written text'],
			['no prefix', 'no prefix'],
		])('reads %j as %j', (description, expected) => {
			expect(detect(uri, description)).toMatchObject({ d: expected });
		});
	});
});
