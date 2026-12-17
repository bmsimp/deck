import { describe, expect, it } from 'vitest';

import type { Did } from '@atcute/lexicons';

import { DEFAULT_MODERATION_LABELER } from '../globals/defaults';
import { type RawPreference, parsePreferences } from '../preferences';
import { mergePost } from '../stores/posts';

import {
	ContextContentList,
	ContextContentMedia,
	ContextContentView,
	ContextProfileMedia,
	type DeviceModerationOptions,
	FlagsAdultOnly,
	FlagsNone,
	type LabelTarget,
	type ModerationContext,
	type ModerationOptions,
	type ModerationService,
	PreferenceWarn,
	TargetContent,
	TargetProfile,
	decideLabelModeration,
	getModerationUI,
} from '.';
import { moderatePost, moderatePostVersion } from './entities/post';
import { decideQuote } from './entities/quote';
import {
	MAX_LABELERS,
	createModerationOptions,
	getAccountLabelers,
	getMissingLabelers,
	isLabelerLimitReached,
} from './options';
import { interpretServiceDefinition } from './service';

const ALICE = 'did:plc:alicealicealicealicealic';
const BOB = 'did:plc:bobbobbobbobbobbobbobbob';
const AUTHOR = 'did:plc:authorauthorauthorauthor';
const LABELER = 'did:plc:labelerlabelerlabelerla';
const OTHER_LABELER = 'did:plc:otherotherotherotherothe';

const ADULT_ON: RawPreference = { $type: 'app.bsky.actor.defs#adultContentPref', enabled: true };

const subscribe = (...dids: Did[]): RawPreference => {
	return { $type: 'app.bsky.actor.defs#labelersPref', labelers: dids.map((did) => ({ did })) };
};

const setLabel = (label: string, visibility: string, labelerDid?: Did): RawPreference => {
	return {
		$type: 'app.bsky.actor.defs#contentLabelPref',
		label,
		visibility,
		...(labelerDid && { labelerDid }),
	};
};

const device: DeviceModerationOptions = { keywords: [], hideReposts: [], tempMutes: {} };

const definition = (identifier: string, extra: object) => ({
	identifier,
	severity: 'inform',
	blurs: 'media',
	locales: [{ lang: 'en', name: identifier, description: '' }],
	...extra,
});

const labeler: ModerationService = interpretServiceDefinition({
	uri: `at://${LABELER}/app.bsky.labeler.service/self`,
	cid: 'cid',
	creator: { did: LABELER, handle: 'labeler.test' },
	indexedAt: '2026-12-16T10:00:00.000Z',
	policies: {
		labelValues: ['rude', 'lewd', 'gone', 'odd'],
		labelValueDefinitions: [
			definition('rude', { defaultSetting: 'warn' }),
			definition('lewd', { defaultSetting: 'ignore', adultOnly: true }),
			definition('gone', { defaultSetting: 'hide' }),
			definition('odd', { defaultSetting: 'something-new' }),
		],
	},
} as any);

const createOptions = (uid: Did, prefs: RawPreference[] | undefined): ModerationOptions => {
	return createModerationOptions(uid, prefs && parsePreferences(prefs), device, (did) =>
		did === LABELER ? labeler : undefined,
	);
};

interface LookOptions {
	src?: Did;
	author?: Did;
	target?: LabelTarget;
	context?: ModerationContext;
}

/** How a labeled post looks: `forced` is hidden with no way to see it. */
const look = (opts: ModerationOptions, val: string, options: LookOptions = {}) => {
	const { src = DEFAULT_MODERATION_LABELER, author = AUTHOR, target = TargetContent } = options;

	const causes: Parameters<typeof decideLabelModeration>[0] = [];
	const label = {
		src,
		uri: `at://${author}/app.bsky.feed.post/a`,
		val,
		cts: '2026-12-16T10:00:00.000Z',
	} as const;

	decideLabelModeration(causes, target, [label], author, opts);

	const list = getModerationUI(causes, ContextContentList);
	const media = getModerationUI(causes, options.context ?? ContextContentMedia);

	return {
		filtered: list.f.length > 0,
		blurred: media.b.length > 0,
		forced: !media.o,
	};
};

const SHOWN = { filtered: false, blurred: false, forced: false };
const WARNED = { filtered: false, blurred: true, forced: false };
const HIDDEN = { filtered: true, blurred: true, forced: false };
const FORCED = { filtered: true, blurred: true, forced: true };

describe('labels without a preference', () => {
	it.each([
		['porn', HIDDEN],
		['sexual', WARNED],
		['graphic-media', WARNED],
		['gore', WARNED],
		['nudity', SHOWN],
	])('%s follows the default of Bluesky', (label, expected) => {
		expect(look(createOptions(ALICE, [ADULT_ON]), label)).toEqual(expected);
	});

	it.each([
		['rude', WARNED],
		['lewd', SHOWN],
		['gone', HIDDEN],
		['odd', WARNED],
	])('%s follows the default set by its labeler', (label, expected) => {
		expect(look(createOptions(ALICE, [ADULT_ON, subscribe(LABELER)]), label, { src: LABELER })).toEqual(
			expected,
		);
	});
});

describe('the adult content switch', () => {
	const ignoreAll = ['porn', 'sexual', 'graphic-media', 'nudity'].map((label) => setLabel(label, 'ignore'));

	it.each([
		['was never set', undefined],
		['is off', [{ ...ADULT_ON, enabled: false }]],
	])('hides adult-only labels for good when it %s', (_, prefs) => {
		const opts = createOptions(ALICE, prefs && [...prefs, ...ignoreAll]);

		expect(look(opts, 'porn')).toEqual(FORCED);
		expect(look(opts, 'sexual')).toEqual(FORCED);
		expect(look(opts, 'graphic-media')).toEqual(FORCED);
		expect(look(opts, 'gore')).toEqual(FORCED);
		expect(look(opts, 'nudity')).toEqual(SHOWN);
	});

	it('also hides adult-only labels defined by a labeler', () => {
		const prefs = [subscribe(LABELER), setLabel('lewd', 'ignore', LABELER)];

		expect(look(createOptions(ALICE, prefs), 'lewd', { src: LABELER })).toEqual(FORCED);
		expect(look(createOptions(ALICE, [...prefs, ADULT_ON]), 'lewd', { src: LABELER })).toEqual(SHOWN);
	});

	it('also covers profile pictures', () => {
		const avatar = { target: TargetProfile, context: ContextProfileMedia } as const;

		expect(look(createOptions(ALICE, []), 'porn', avatar)).toMatchObject({ blurred: true, forced: true });
		expect(look(createOptions(ALICE, [ADULT_ON]), 'porn', avatar)).toMatchObject({ forced: false });
	});

	it('covers labels that authors put on their own posts', () => {
		expect(look(createOptions(ALICE, []), 'porn', { src: AUTHOR })).toEqual(FORCED);
	});

	it('leaves the preferences to decide when it is on', () => {
		const opts = createOptions(ALICE, [ADULT_ON, setLabel('porn', 'ignore'), setLabel('sexual', 'hide')]);

		expect(look(opts, 'porn')).toEqual(SHOWN);
		expect(look(opts, 'sexual')).toEqual(HIDDEN);
	});

	it.each([
		['ignore', SHOWN],
		['hide', HIDDEN],
	])('has gore follow graphic-media when that is set to %s', (visibility, expected) => {
		const opts = createOptions(ALICE, [ADULT_ON, setLabel('graphic-media', visibility)]);

		expect(look(opts, 'gore')).toEqual(expected);
	});

	it('never keeps people from their own posts', () => {
		expect(look(createOptions(AUTHOR, []), 'porn')).toEqual(WARNED);
	});
});

describe('accounts with different preferences', () => {
	const alice = createOptions(ALICE, [subscribe(LABELER), setLabel('rude', 'hide', LABELER)]);
	const bob = createOptions(BOB, [subscribe(OTHER_LABELER), setLabel('nudity', 'hide')]);

	it('only see labels from labelers they subscribe to', () => {
		expect(look(alice, 'rude', { src: LABELER })).toEqual(HIDDEN);
		expect(look(bob, 'rude', { src: LABELER })).toEqual(SHOWN);

		expect(look(alice, 'nudity', { src: OTHER_LABELER })).toEqual(SHOWN);
		expect(look(bob, 'nudity', { src: OTHER_LABELER })).toEqual(HIDDEN);
	});

	it('each follow their own visibility for a label', () => {
		expect(look(alice, 'nudity')).toEqual(SHOWN);
		expect(look(bob, 'nudity')).toEqual(HIDDEN);
	});

	it('share the settings of this device', () => {
		expect(alice.keywords).toBe(device.keywords);
		expect(bob.keywords).toBe(device.keywords);
		expect(alice.tempMutes).toBe(bob.tempMutes);
		expect(alice.hideReposts).toBe(bob.hideReposts);
	});
});

describe('a labeler using a global label', () => {
	it('goes by the preference for that labeler first', () => {
		const opts = createOptions(ALICE, [
			subscribe(LABELER),
			setLabel('nudity', 'hide'),
			setLabel('nudity', 'ignore', LABELER),
		]);

		expect(look(opts, 'nudity', { src: LABELER })).toEqual(SHOWN);
		expect(look(opts, 'nudity')).toEqual(HIDDEN);
	});
});

describe('system labels', () => {
	it('can not be changed by a preference', () => {
		const opts = createOptions(ALICE, [ADULT_ON, setLabel('!hide', 'ignore')]);
		const causes: Parameters<typeof decideLabelModeration>[0] = [];

		decideLabelModeration(
			causes,
			TargetContent,
			[{ src: DEFAULT_MODERATION_LABELER, uri: 'at://a', val: '!hide', cts: '' } as any],
			AUTHOR,
			opts,
		);

		const ui = getModerationUI(causes, ContextContentList);
		expect(ui.f).toHaveLength(1);
		expect(ui.o).toBe(false);
	});
});

describe('labels on an account', () => {
	const label = (val: string) =>
		({ src: DEFAULT_MODERATION_LABELER, uri: AUTHOR, val, cts: '2026-12-16T10:00:00.000Z' }) as const;

	const quoteFrom = (...labels: string[]): any => ({
		author: { did: AUTHOR, handle: 'author.test', labels: labels.map(label) },
		value: { text: 'hello' },
	});

	it('hide quotes and the profile picture', () => {
		const causes = decideQuote(quoteFrom('!hide'), createOptions(ALICE, [ADULT_ON]));

		expect(getModerationUI(causes, ContextContentList)).toMatchObject({ o: false, b: [{}], f: [{}] });
		expect(getModerationUI(causes, ContextProfileMedia)).toMatchObject({ o: false, b: [{}] });
	});

	it('only concern the profile picture of a quote if they are about media', () => {
		const causes = decideQuote(quoteFrom('sexual'), createOptions(ALICE, [ADULT_ON]));

		expect(getModerationUI(causes, ContextContentList).b).toEqual([]);
		expect(getModerationUI(causes, ContextProfileMedia)).toMatchObject({ o: true, b: [{}] });
	});
});

describe('muted words', () => {
	const muted: RawPreference = {
		$type: 'app.bsky.actor.defs#mutedWordsPref',
		items: [{ value: 'spoilers', targets: ['tag', 'content'] }],
	};

	const author = { did: AUTHOR, handle: 'author.test' } as const;
	const COVERED = [{ n: 'Muted word: spoilers' }];

	const coversOf = (causes: ReturnType<typeof decideQuote>) => getModerationUI(causes, ContextContentList).b;

	it('cover posts that are already on screen, for that account only', () => {
		const moderate = (uid: Did, prefs: RawPreference[]) => {
			const post = mergePost(uid, {
				uri: `at://${AUTHOR}/app.bsky.feed.post/${uid}`,
				cid: 'cid',
				author,
				record: { $type: 'app.bsky.feed.post', text: 'no spoilers', createdAt: '2026-12-16T10:00:00.000Z' },
				indexedAt: '2026-12-16T10:00:00.000Z',
			} as any);

			return moderatePost(post, createOptions(uid, prefs));
		};

		expect(coversOf(moderate(ALICE, [muted]))).toMatchObject(COVERED);
		expect(coversOf(moderate(BOB, []))).toEqual([]);
		expect(coversOf(moderate(AUTHOR, [muted]))).toEqual([]);

		// Someone who opens a post wants to read it, same as for keyword filters
		expect(getModerationUI(moderate(ALICE, [muted]), ContextContentView).b).toEqual([]);
	});

	it('cover an earlier version of an edited post by its own text and alt text', () => {
		const record = (text: string, alt = '') => ({
			$type: 'app.bsky.feed.post',
			text,
			createdAt: '2026-12-16T10:00:00.000Z',
			embed: {
				$type: 'app.bsky.embed.images',
				images: [
					{ alt, image: { $type: 'blob', ref: { $link: 'bafkreib' }, mimeType: 'image/png', size: 1 } },
				],
			},
		});

		const post = mergePost(ALICE, {
			uri: `at://${AUTHOR}/app.bsky.feed.post/edited`,
			cid: 'cid',
			author,
			record: record('no more of that'),
			indexedAt: '2026-12-16T10:00:00.000Z',
			editedAt: '2026-12-16T10:02:00.000Z',
		} as any);

		const opts = createOptions(ALICE, [muted]);

		expect(coversOf(moderatePost(post, opts))).toEqual([]);
		expect(coversOf(moderatePostVersion(post, record('huge spoilers') as any, opts))).toMatchObject(COVERED);
		expect(coversOf(moderatePostVersion(post, record('a picture', 'spoilers') as any, opts))).toMatchObject(
			COVERED,
		);
		expect(coversOf(moderatePostVersion(post, record('no more of that') as any, opts))).toEqual([]);
		// The current version wasn't touched
		expect(post.record.value.text).toBe('no more of that');
	});

	it('cover quotes, going by everything that is in them', () => {
		const opts = createOptions(ALICE, [muted]);
		const quote = (value: object, embeds?: object[]): any => ({ author, value, embeds });

		expect(coversOf(decideQuote(quote({ text: 'spoilers!' }), opts))).toMatchObject(COVERED);
		expect(coversOf(decideQuote(quote({ text: '', tags: ['spoilers'] }), opts))).toMatchObject(COVERED);
		expect(coversOf(decideQuote(quote({ text: 'nothing' }), opts))).toEqual([]);

		const link = {
			$type: 'app.bsky.embed.external#view',
			external: { uri: 'https://example.com', title: 'Spoilers', description: '' },
		};
		expect(coversOf(decideQuote(quote({ text: '' }, [link]), opts))).toMatchObject(COVERED);

		expect(coversOf(decideQuote(quote({ text: 'spoilers' }), createOptions(AUTHOR, [muted])))).toEqual([]);
	});

	it('go by whether the author is followed, also if the quote itself does not tell', () => {
		const strangers = { ...muted, items: [{ ...(muted.items as any)[0], actorTarget: 'exclude-following' }] };
		const opts = createOptions(ALICE, [strangers]);
		const quote: any = { author, value: { text: 'spoilers' } };

		expect(coversOf(decideQuote(quote, opts))).toMatchObject(COVERED);
		expect(coversOf(decideQuote(quote, opts, true))).toEqual([]);

		const viewer = { following: 'at://follow' };
		expect(coversOf(decideQuote({ ...quote, author: { ...author, viewer } }, opts))).toEqual([]);
	});

	it('are not applied without preferences', () => {
		expect(createOptions(ALICE, undefined).mutedWords).toEqual([]);
	});
});

describe('keyword filters', () => {
	const quote: any = { author: { did: AUTHOR, handle: 'author.test' }, value: { text: 'spoilers' } };
	const followed = { ...quote, author: { ...quote.author, viewer: { following: 'at://follow' } } };

	const COVERED = [{ n: 'Plot' }];

	const coversOf = (noFollows: boolean, record: any, following?: boolean) => {
		const opts = createOptions(ALICE, []);

		opts.keywords = [
			{
				id: 'plot',
				name: 'Plot',
				pref: PreferenceWarn,
				match: 'spoilers',
				noFollows,
				expires: undefined,
				matchers: [],
			},
		];

		return getModerationUI(decideQuote(record, opts, following), ContextContentList).b;
	};

	it('for people you do not follow leave out followed authors, if the quote itself does not tell', () => {
		expect(coversOf(true, quote, true)).toEqual([]);
		expect(coversOf(true, quote, false)).toMatchObject(COVERED);
	});

	it('go by what the quote itself tells otherwise', () => {
		expect(coversOf(true, followed)).toEqual([]);
		expect(coversOf(true, quote)).toMatchObject(COVERED);
	});

	it('for everyone cover followed authors too', () => {
		expect(coversOf(false, quote, true)).toMatchObject(COVERED);
		expect(coversOf(false, followed)).toMatchObject(COVERED);
	});
});

describe('labelers of an account', () => {
	const prefsOf = (...dids: Did[]) => parsePreferences([subscribe(...dids)]);

	it('always include the one from Bluesky, once', () => {
		expect(getAccountLabelers(undefined)).toEqual([DEFAULT_MODERATION_LABELER]);
		expect(getAccountLabelers(prefsOf(LABELER))).toEqual([DEFAULT_MODERATION_LABELER, LABELER]);
		expect(getAccountLabelers(prefsOf(LABELER, DEFAULT_MODERATION_LABELER))).toEqual([
			DEFAULT_MODERATION_LABELER,
			LABELER,
		]);
	});

	it('are limited, not counting the one from Bluesky', () => {
		const dids = Array.from({ length: MAX_LABELERS }, (_, i): Did => `did:plc:${i}`);

		expect(MAX_LABELERS).toBe(20);
		expect(isLabelerLimitReached(prefsOf(DEFAULT_MODERATION_LABELER, ...dids.slice(1)))).toBe(false);
		expect(isLabelerLimitReached(prefsOf(...dids))).toBe(true);
	});

	it('can be compared with the ones that used to be shared', () => {
		const shared = [DEFAULT_MODERATION_LABELER, LABELER, OTHER_LABELER].map((did) => ({ did }) as any);

		expect(getMissingLabelers(shared, prefsOf(LABELER)).map((x) => x.did)).toEqual([OTHER_LABELER]);
		expect(getMissingLabelers(shared, prefsOf(LABELER, OTHER_LABELER))).toEqual([]);
	});
});

describe('label definitions', () => {
	it('keep the default and the adult flag of the labeler', () => {
		expect(labeler.defs.lewd.f).toBe(FlagsAdultOnly);
		expect(labeler.defs.gone.f).toBe(FlagsNone);
	});
});
