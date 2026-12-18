import { describe, expect, it } from 'vitest';

import type { AppBskyActorDefs } from '@atcute/bluesky';

import { DEFAULT_MODERATION_LABELER } from '../globals/defaults';
import { createModerationOptions } from '../moderation/options';
import { type RawPreference, parsePreferences } from '../preferences';

import { getLiveStream } from './live-status';

const VIEWER = 'did:plc:viewerviewerviewerviewer';
const STREAMER = 'did:plc:streamerstreamerstreamer';

const NOW = Date.parse('2026-12-17T12:00:00.000Z');

const STREAM = {
	uri: 'https://www.twitch.tv/alice',
	title: 'Alice plays chess',
	description: 'Join in',
	thumb: 'https://cdn.example.com/thumb.jpg',
} as const;

const live = (extra?: Partial<AppBskyActorDefs.StatusView>): AppBskyActorDefs.StatusView => ({
	status: 'app.bsky.actor.status#live',
	record: {},
	embed: { $type: 'app.bsky.embed.external#view', external: STREAM },
	expiresAt: '2026-12-17T13:00:00.000Z',
	isActive: true,
	...extra,
});

const stream = (status: AppBskyActorDefs.StatusView | undefined, viewer: RawPreference[] = [], now = NOW) => {
	const device = { keywords: [], hideReposts: [], tempMutes: {} };
	const opts = createModerationOptions(VIEWER, parsePreferences(viewer), device, () => undefined);

	return getLiveStream(status, STREAMER, opts, now);
};

describe('getLiveStream', () => {
	it('gives the stream of someone who is live', () => {
		expect(stream(live())).toEqual(STREAM);
	});

	it.each([
		['no status', undefined],
		['another kind of status', live({ status: 'app.bsky.actor.status#away' })],
		['a status the server says is over', live({ isActive: false })],
		['a status that is not said to be active', live({ isActive: undefined })],
		['a status disabled by a moderator', live({ isDisabled: true })],
		['no stream to link to', live({ embed: undefined })],
		[
			'a link that is not a website',
			live({
				embed: {
					$type: 'app.bsky.embed.external#view',
					external: { ...STREAM, uri: 'javascript:alert(1)' as any },
				},
			}),
		],
	])('is nothing for %s', (_name, status) => {
		expect(stream(status)).toBeNull();
	});

	it('ends when the status expires, even if it was active when it loaded', () => {
		const status = live({ expiresAt: '2026-12-17T12:30:00.000Z' });

		expect(stream(status, [], Date.parse('2026-12-17T12:29:59.000Z'))).toEqual(STREAM);
		expect(stream(status, [], Date.parse('2026-12-17T12:30:00.000Z'))).toBeNull();
	});
});

describe('getLiveStream with a labeled status', () => {
	const labeled = (val: string) =>
		live({
			labels: [
				{
					src: DEFAULT_MODERATION_LABELER,
					uri: `at://${STREAMER}/app.bsky.actor.status/self`,
					val,
					cts: '2026-12-17T11:00:00.000Z',
				},
			],
		});

	const prefs = (visibility: string): RawPreference[] => [
		{ $type: 'app.bsky.actor.defs#adultContentPref', enabled: true },
		{ $type: 'app.bsky.actor.defs#contentLabelPref', label: 'porn', visibility },
	];

	it('follows what the viewing account chose for that label', () => {
		expect(stream(labeled('porn'), prefs('hide'))).toBeNull();
		expect(stream(labeled('porn'), prefs('ignore'))).toEqual(STREAM);
	});

	it('leaves the picture out when the label warns about media', () => {
		expect(stream(labeled('porn'), prefs('warn'))).toEqual({ ...STREAM, thumb: undefined });
	});

	it('is nothing when the label warns about all of it, as there is nowhere to show the warning', () => {
		expect(stream(labeled('!warn'))).toBeNull();
	});
});
