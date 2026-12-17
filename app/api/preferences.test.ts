import { describe, expect, it } from 'vitest';

import type { InteractionSettings } from './interaction-settings';
import {
	type RawPreference,
	addLabeler,
	addMutedWord,
	parsePreferences,
	parseSavedFeeds,
	removeLabeler,
	removeMutedWord,
	sanitizeMutedWordValue,
	setAdultContentEnabled,
	setHideVerificationBadges,
	setInteractionDefaults,
	setLabelVisibility,
	updateMutedWord,
} from './preferences';

const LABELER = 'did:plc:labelerlabelerlabelerla';
const OTHER_LABELER = 'did:plc:otherotherotherotheroth';

const defs = (name: string, fields: Record<string, unknown>): RawPreference => {
	return { $type: `app.bsky.actor.defs#${name}`, ...fields };
};

const label = (name: string, visibility: string, labelerDid?: string) => {
	return defs('contentLabelPref', { label: name, visibility, ...(labelerDid && { labelerDid }) });
};

/** Members that no edit here is about. */
const UNRELATED: RawPreference[] = [
	defs('savedFeedsPrefV2', { items: [{ id: '1', type: 'timeline', value: 'following', pinned: true }] }),
	defs('bskyAppStatePref', { nuxs: [{ id: 'a', completed: true }] }),
	defs('personalDetailsPref', { birthDate: '1990-01-01T00:00:00.000Z' }),
	defs('somethingNewPref', { nested: { a: [1, 2, { b: null }] } }),
	{ $type: 'com.example.other#pref', value: 1 },
];

describe('parsePreferences', () => {
	it('uses the defaults for an empty list', () => {
		expect(parsePreferences([])).toEqual({
			labelers: [],
			labels: {},
			labelerLabels: {},
			adultContentEnabled: false,
			mutedWords: [],
			hideVerificationBadges: false,
		});
	});

	it('reads every member it uses', () => {
		const word = { id: 'w', value: 'spoilers', targets: ['content', 'tag'], actorTarget: 'all' };

		const prefs = parsePreferences([
			...UNRELATED,
			defs('labelersPref', { labelers: [{ did: LABELER }] }),
			defs('adultContentPref', { enabled: true }),
			defs('mutedWordsPref', { items: [word] }),
			defs('verificationPrefs', { hideBadges: true }),
			label('nudity', 'warn'),
			label('spam', 'hide', LABELER),
		]);

		expect(prefs).toEqual({
			labelers: [LABELER],
			labels: { nudity: 'warn' },
			labelerLabels: { [LABELER]: { spam: 'hide' } },
			adultContentEnabled: true,
			mutedWords: [word],
			hideVerificationBadges: true,
		});
	});

	it('lets the last one win when a member is repeated', () => {
		const prefs = parsePreferences([
			defs('adultContentPref', { enabled: true }),
			defs('adultContentPref', { enabled: false }),
			defs('labelersPref', { labelers: [{ did: LABELER }] }),
			defs('labelersPref', { labelers: [{ did: OTHER_LABELER }] }),
			defs('mutedWordsPref', { items: [{ value: 'old', targets: ['content'] }] }),
			defs('mutedWordsPref', { items: [{ value: 'new', targets: ['content'] }] }),
			defs('verificationPrefs', { hideBadges: true }),
			defs('verificationPrefs', { hideBadges: false }),
			label('nudity', 'hide'),
			label('nudity', 'ignore'),
		]);

		expect(prefs.mutedWords.map((word) => word.value)).toEqual(['new']);
		expect(prefs.hideVerificationBadges).toBe(false);
		expect(prefs.adultContentEnabled).toBe(false);
		expect(prefs.labelers).toEqual([OTHER_LABELER]);
		expect(prefs.labels).toEqual({ nudity: 'ignore' });
	});

	it('reads old label names, which win over the new ones, only for global labels', () => {
		const prefs = parsePreferences([
			label('gore', 'hide'),
			label('nsfw', 'ignore'),
			label('porn', 'hide'),
			label('suggestive', 'show'),
			label('gore', 'warn', LABELER),
		]);

		expect(prefs.labels).toEqual({ 'graphic-media': 'hide', porn: 'ignore', sexual: 'ignore' });
		expect(prefs.labelerLabels).toEqual({ [LABELER]: { gore: 'warn' } });
	});

	it('skips malformed members and unknown visibilities', () => {
		const prefs = parsePreferences([
			defs('adultContentPref', { enabled: true }),
			defs('adultContentPref', { enabled: 'no' }),
			defs('labelersPref', { labelers: [{ did: LABELER }, null, {}] }),
			defs('labelersPref', {}),
			defs('mutedWordsPref', { items: [{ value: 1 }, null] }),
			label('nudity', 'blink'),
		]);

		expect(prefs.adultContentEnabled).toBe(true);
		expect(prefs.labelers).toEqual([LABELER]);
		expect(prefs.mutedWords).toEqual([]);
		expect(prefs.labels).toEqual({});
	});

	it('has no inherited label names', () => {
		const prefs = parsePreferences([label('__proto__', 'hide')]);

		expect(prefs.labels['toString']).toBeUndefined();
		expect(prefs.labels['__proto__']).toBe('hide');
	});
});

describe('preference edits', () => {
	it.each([
		['setAdultContentEnabled', setAdultContentEnabled(true)],
		['setHideVerificationBadges', setHideVerificationBadges(true)],
		['addLabeler', addLabeler(LABELER)],
		['removeLabeler', removeLabeler(OTHER_LABELER)],
		['setLabelVisibility', setLabelVisibility('porn', 'warn')],
		['addMutedWord', addMutedWord({ value: 'new', tagsOnly: false, excludeFollowing: false })],
		['updateMutedWord', updateMutedWord({ value: 'old', targets: ['tag'] }, { value: 'new' })],
		['removeMutedWord', removeMutedWord({ value: 'old', targets: ['tag'] })],
	])('%s keeps every other member unchanged and leaves its input alone', (_name, edit) => {
		const list = [
			...UNRELATED,
			defs('labelersPref', { labelers: [{ did: OTHER_LABELER }] }),
			label('spam', 'hide', LABELER),
			label('porn', 'hide', LABELER),
			defs('mutedWordsPref', { items: [{ value: 'old', targets: ['tag'] }] }),
		];
		const before = structuredClone(list);

		const next = edit(list);

		expect(next).not.toBe(list);
		expect(list).toEqual(before);
		expect(next).toEqual(expect.arrayContaining(UNRELATED));
		expect(next).toEqual(expect.arrayContaining([label('spam', 'hide', LABELER)]));
		expect(next).toEqual(expect.arrayContaining([label('porn', 'hide', LABELER)]));
	});

	it('keeps extra fields on the member and its items', () => {
		const list = [
			defs('labelersPref', { future: 1, labelers: [{ did: OTHER_LABELER, future: 2 }] }),
			defs('contentLabelPref', { label: 'nudity', visibility: 'hide', future: 3 }),
		];

		const next = setLabelVisibility('nudity', 'warn')(addLabeler(LABELER)(list));

		expect(next).toEqual([
			defs('labelersPref', { future: 1, labelers: [{ did: OTHER_LABELER, future: 2 }, { did: LABELER }] }),
			defs('contentLabelPref', { label: 'nudity', visibility: 'warn', future: 3 }),
		]);
	});

	it('leaves one member where there were several', () => {
		const list = [
			defs('adultContentPref', { enabled: true }),
			defs('adultContentPref', { enabled: false }),
			label('nudity', 'hide'),
			label('nudity', 'ignore'),
		];

		expect(setLabelVisibility('nudity', 'warn')(setAdultContentEnabled(true)(list))).toEqual([
			defs('adultContentPref', { enabled: true }),
			label('nudity', 'warn'),
		]);
	});

	it('writes the old label name along with the new one, for global labels only', () => {
		expect(setLabelVisibility('porn', 'warn')([label('nsfw', 'hide')])).toEqual([
			label('porn', 'warn'),
			label('nsfw', 'warn'),
		]);

		expect(setLabelVisibility('porn', 'warn', LABELER)([])).toEqual([label('porn', 'warn', LABELER)]);
	});

	it('goes back to the default by removing the label, old name included', () => {
		const list = [label('porn', 'warn'), label('nsfw', 'warn'), label('porn', 'hide', LABELER)];

		expect(setLabelVisibility('porn', undefined)(list)).toEqual([label('porn', 'hide', LABELER)]);
	});

	it('returns the same list when there is nothing to change', () => {
		const list = [
			defs('adultContentPref', { enabled: true }),
			defs('labelersPref', { labelers: [{ did: LABELER }] }),
			label('nudity', 'warn'),
		];

		expect(setAdultContentEnabled(true)(list)).toBe(list);
		expect(setHideVerificationBadges(false)(list)).toBe(list);
		expect(addLabeler(LABELER)(list)).toBe(list);
		expect(removeLabeler(OTHER_LABELER)(list)).toBe(list);
		expect(setLabelVisibility('nudity', 'warn')(list)).toBe(list);
		expect(setLabelVisibility('spam', undefined, LABELER)(list)).toBe(list);
	});
});

describe('muted word edits', () => {
	const words = (...items: unknown[]) => defs('mutedWordsPref', { items });

	const ONE = { id: '1', value: 'one', targets: ['tag', 'content'], actorTarget: 'all', future: { a: [1] } };
	const TWO = { id: '2', value: 'two', targets: ['tag', 'somewhere'], actorTarget: 'some-people', future: 2 };
	const LEGACY = { value: 'legacy', targets: ['content'], future: 3 };

	/** Things in the list that we can't read, but that aren't ours to throw away. */
	const ODD = [{ text: 'from the future' }, null, 'what'];

	it('adds a word in the form that Bluesky uses', () => {
		const add = addMutedWord({ value: ' #Spoilers ', tagsOnly: false, excludeFollowing: false });
		const [pref] = add([]);

		expect(pref).toEqual(
			words({ id: expect.any(String), value: 'Spoilers', targets: ['tag', 'content'], actorTarget: 'all' }),
		);
		expect((pref.items as any[])[0].id).not.toBe('');

		const expiresAt = '2027-01-01T00:00:00.000Z';
		expect(addMutedWord({ value: 'a', tagsOnly: true, excludeFollowing: true, expiresAt })([])).toEqual([
			words({
				id: expect.any(String),
				value: 'a',
				targets: ['tag'],
				actorTarget: 'exclude-following',
				expiresAt,
			}),
		]);
	});

	it('adds to the end and leaves what is there unchanged', () => {
		const pref = { ...words(ONE, ...ODD, LEGACY), future: 4 };
		const [next] = addMutedWord({ value: 'new', tagsOnly: false, excludeFollowing: false })([pref]);

		expect(next).toEqual({
			...pref,
			items: [ONE, ...ODD, LEGACY, expect.objectContaining({ value: 'new' })],
		});
	});

	it('adds next to an older word with the same value, rather than changing it', () => {
		const add = addMutedWord({ value: 'legacy', tagsOnly: true, excludeFollowing: true });

		expect(add([words(LEGACY)])).toEqual([
			words(LEGACY, {
				id: expect.any(String),
				value: 'legacy',
				targets: ['tag'],
				actorTarget: 'exclude-following',
			}),
		]);
	});

	it('removes an older word by the ID that an earlier change may have given it', () => {
		const renamed = updateMutedWord(LEGACY, { value: 'renamed' }, 'new-id')([words(ONE, LEGACY)]);

		expect(removeMutedWord(LEGACY, 'new-id')(renamed)).toEqual([words(ONE)]);
		expect(removeMutedWord(LEGACY, 'new-id')([words(ONE, LEGACY)])).toEqual([words(ONE)]);
	});

	it('gives the same result each time it is applied', () => {
		const add = addMutedWord({ value: 'new', tagsOnly: false, excludeFollowing: false });

		expect(add([])).toEqual(add([]));
		expect(add(add([]))).toEqual(add([]));

		const update = updateMutedWord(LEGACY, { value: 'renamed' });
		const once = update([words(LEGACY)]);

		expect(update(once)).toEqual(once);
	});

	it('changes only what was asked for', () => {
		const list = [...UNRELATED, { ...words(ONE, ...ODD, TWO, LEGACY), future: 4 }];
		const edit = (changes: Parameters<typeof updateMutedWord>[1]) => {
			const next = updateMutedWord(TWO, changes)(list);

			expect(next.slice(0, -1)).toEqual(UNRELATED);
			expect(next.at(-1)).toEqual({
				...words(ONE, ...ODD, expect.anything(), LEGACY),
				future: 4,
			});

			return (next.at(-1)!.items as any[])[1 + ODD.length];
		};

		const expiresAt = '2027-01-01T00:00:00.000Z';

		expect(edit({ value: 'three' })).toEqual({ ...TWO, value: 'three' });
		expect(edit({ excludeFollowing: true })).toEqual({ ...TWO, actorTarget: 'exclude-following' });
		expect(edit({ expiresAt })).toEqual({ ...TWO, expiresAt });
		expect(edit({ tagsOnly: false })).toEqual({ ...TWO, targets: ['somewhere', 'tag', 'content'] });
	});

	it('can take the expiry off again, and go back to tags only', () => {
		const word = { ...ONE, expiresAt: '2027-01-01T00:00:00.000Z' };

		expect(updateMutedWord(word, { expiresAt: undefined })([words(word)])).toEqual([words(ONE)]);
		expect(updateMutedWord(ONE, { tagsOnly: true })([words(ONE)])).toEqual([
			words({ ...ONE, targets: ['tag'] }),
		]);
	});

	it('keeps the old value when the new one has nothing in it', () => {
		const list = [words(ONE)];
		expect(updateMutedWord(ONE, { value: ' # ' })(list)).toBe(list);
	});

	it('goes by the ID, also when the word was changed elsewhere', () => {
		const list = [words({ ...ONE, value: 'changed' }, { ...TWO, value: 'one' })];

		expect(updateMutedWord(ONE, { excludeFollowing: true })(list)).toEqual([
			words({ ...ONE, value: 'changed', actorTarget: 'exclude-following' }, { ...TWO, value: 'one' }),
		]);
		expect(removeMutedWord(ONE)(list)).toEqual([words({ ...TWO, value: 'one' })]);
	});

	it('goes by the value for older words, which get an ID once they are edited', () => {
		const other = { ...LEGACY, value: 'other' };

		expect(updateMutedWord(LEGACY, { value: 'renamed' })([words(other, LEGACY)])).toEqual([
			words(other, { ...LEGACY, id: expect.any(String), value: 'renamed' }),
		]);
		expect(removeMutedWord(LEGACY)([words(other, LEGACY)])).toEqual([words(other)]);
	});

	it('finds an older word that another app gave an ID in the meantime', () => {
		const list = [words({ ...LEGACY, id: 'given' })];

		expect(updateMutedWord(LEGACY, { excludeFollowing: true })(list)).toEqual([
			words({ ...LEGACY, id: 'given', actorTarget: 'exclude-following' }),
		]);
		expect(removeMutedWord(LEGACY)(list)).toEqual([words()]);
	});

	it('tells older words with the same value apart', () => {
		const tag = { value: 'legacy', targets: ['tag'] };

		expect(removeMutedWord(tag)([words(LEGACY, tag)])).toEqual([words(LEGACY)]);
		expect(updateMutedWord(tag, { excludeFollowing: true })([words(LEGACY, tag)])).toEqual([
			words(LEGACY, { ...tag, id: expect.any(String), actorTarget: 'exclude-following' }),
		]);
	});

	it('still tells them apart after another app gave them IDs', () => {
		const tag = { value: 'legacy', targets: ['tag'] };
		const a = { ...LEGACY, id: 'a' };
		const b = { ...tag, id: 'b' };

		expect(removeMutedWord(tag)([words(a, b)])).toEqual([words(a)]);
		expect(updateMutedWord(tag, { excludeFollowing: true })([words(a, b)])).toEqual([
			words(a, { ...b, actorTarget: 'exclude-following' }),
		]);

		// This one was removed or changed there, which doesn't make the other one it
		const list = [words(a)];
		expect(removeMutedWord(tag)(list)).toBe(list);
	});

	it('never takes another word with the same value for one that has an ID', () => {
		const { id: _id, ...older } = ONE;
		const list = [words({ ...ONE, id: 'other' }, older)];

		expect(removeMutedWord(ONE)(list)).toBe(list);
	});

	it('saves an edited word even if it was removed elsewhere', () => {
		expect(updateMutedWord(ONE, { excludeFollowing: true })([words(TWO)])).toEqual([
			words(TWO, { ...ONE, actorTarget: 'exclude-following' }),
		]);
	});

	it('returns the same list when there is nothing to change', () => {
		const list = [words(ONE, LEGACY)];

		expect(updateMutedWord(ONE, {})(list)).toBe(list);
		expect(updateMutedWord(LEGACY, {})(list)).toBe(list);
		expect(updateMutedWord(ONE, { value: 'one', tagsOnly: false, excludeFollowing: false })(list)).toBe(list);
		expect(removeMutedWord(TWO)(list)).toBe(list);
		expect(addMutedWord({ value: '#', tagsOnly: false, excludeFollowing: false })(list)).toBe(list);
	});
});

// Cases and outcomes from the tests of Bluesky's SDK:
// https://github.com/bluesky-social/atproto/blob/main/packages/api/src/agent-muted-words.test.ts
describe('sanitizeMutedWordValue', () => {
	it.each([
		['#', ''],
		['##', '#'],
		['##hashtag', '#hashtag'],
		['#\ufe0f\u20e3', '#\ufe0f\u20e3'],
		['##\ufe0f\u20e3', '#\ufe0f\u20e3'],
		["Bluesky's", "Bluesky's"],
		['#\u200b', ''],
		['#\u200bab', 'ab'],
		['test value\n\r with newline', 'test value with newline'],
		[' ', ''],
		[' trim ', 'trim'],
	])('turns %j into %j', (value, expected) => {
		expect(sanitizeMutedWordValue(value)).toBe(expected);
	});
});

describe('default interaction settings', () => {
	const followerRule = { $type: 'app.bsky.feed.threadgate#followerRule' };
	const disableRule = { $type: 'app.bsky.feed.postgate#disableRule' };

	const followersOnly: InteractionSettings = {
		gate: { type: 'c', mentions: false, follows: false, followers: true, lists: [] },
		quotesDisabled: true,
	};

	const everyone: InteractionSettings = { gate: { type: 'e' }, quotesDisabled: false };

	it('tells an account that never chose from one that lets everyone interact', () => {
		expect(parsePreferences(UNRELATED).interactionDefaults).toBeUndefined();

		expect(parsePreferences([defs('postInteractionSettingsPref', {})]).interactionDefaults).toEqual({
			gate: { type: 'e' },
			quotesDisabled: false,
		});
	});

	it('reads them', () => {
		const pref = defs('postInteractionSettingsPref', {
			threadgateAllowRules: [followerRule],
			postgateEmbeddingRules: [disableRule],
		});

		expect(parsePreferences([pref]).interactionDefaults).toEqual(followersOnly);
	});

	it('saves them, leaving everything else as it was', () => {
		const old = defs('postInteractionSettingsPref', { threadgateAllowRules: [], somethingNew: 1 });
		const next = setInteractionDefaults(followersOnly, everyone)([...UNRELATED, old]);

		expect(next).toEqual([
			...UNRELATED,
			defs('postInteractionSettingsPref', {
				threadgateAllowRules: [followerRule],
				postgateEmbeddingRules: [disableRule],
				somethingNew: 1,
			}),
		]);
	});

	it('changes only what was chosen, keeping rules it does not know', () => {
		const rules = [followerRule, { $type: 'com.example.other#rule' }];
		const old = defs('postInteractionSettingsPref', { threadgateAllowRules: rules });

		// What was on screen when choosing can be out of date
		expect(setInteractionDefaults({ quotesDisabled: true }, everyone)([old])).toEqual([
			defs('postInteractionSettingsPref', {
				threadgateAllowRules: rules,
				postgateEmbeddingRules: [disableRule],
			}),
		]);
	});

	it('starts from what was on screen for an account that never chose', () => {
		const [next] = setInteractionDefaults({ quotesDisabled: true }, { ...everyone, gate: { type: 'm' } })([]);

		expect(next).toMatchObject({
			threadgateAllowRules: [{ $type: 'app.bsky.feed.threadgate#mentionRule' }],
			postgateEmbeddingRules: [disableRule],
		});
	});

	it('leaves the reply rules out when everyone can reply', () => {
		const old = defs('postInteractionSettingsPref', { threadgateAllowRules: [] });
		const [next] = setInteractionDefaults(everyone, followersOnly)([old]);

		expect(next).not.toHaveProperty('threadgateAllowRules');
	});

	it('saves nothing when they are the same', () => {
		const prefs = setInteractionDefaults(followersOnly, everyone)([]);

		expect(setInteractionDefaults(followersOnly, everyone)(prefs)).toBe(prefs);
	});
});

describe('parseSavedFeeds', () => {
	const FEED = 'at://did:plc:feedfeedfeedfeedfeedfeed/app.bsky.feed.generator/cats';
	const LIST = 'at://did:plc:listlistlistlistlistlist/app.bsky.graph.list/3kcats';

	const item = (type: string, value: string, pinned: boolean, id = `${type}-${value}`) => {
		return { $type: 'app.bsky.actor.defs#savedFeed', id, type, value, pinned };
	};

	it('reads pinned and saved items in their order', () => {
		const prefs = [
			defs('savedFeedsPrefV2', {
				items: [item('timeline', 'following', true), item('feed', FEED, false), item('list', LIST, true)],
			}),
		];

		expect(parseSavedFeeds(prefs)).toEqual([
			{ type: 'timeline', value: 'following', pinned: true },
			{ type: 'feed', value: FEED, pinned: false },
			{ type: 'list', value: LIST, pinned: true },
		]);
	});

	it('is empty when the member is missing or malformed', () => {
		expect(parseSavedFeeds([])).toEqual([]);
		expect(parseSavedFeeds([defs('savedFeedsPrefV2', {})])).toEqual([]);
		expect(parseSavedFeeds([defs('savedFeedsPrefV2', { items: 'nope' })])).toEqual([]);
	});

	it('uses the last valid member when it appears more than once', () => {
		const prefs = [
			defs('savedFeedsPrefV2', { items: [item('feed', FEED, true)] }),
			defs('savedFeedsPrefV2', { items: [item('list', LIST, true)] }),
			defs('savedFeedsPrefV2', { items: null }),
		];

		expect(parseSavedFeeds(prefs)).toEqual([{ type: 'list', value: LIST, pinned: true }]);
	});

	it('leaves out unknown types and malformed items', () => {
		const prefs = [
			defs('savedFeedsPrefV2', {
				items: [
					item('search', 'cats', true),
					item('timeline', 'discover', true),
					{ type: 'feed', value: FEED },
					{ type: 'feed', value: 42, pinned: true },
					item('feed', 'https://example.com', true),
					item('feed', 'at://creator.test/app.bsky.feed.generator/cats', true),
					item('list', 'at://did:plc:listlistlistlistlistlist', true),
					null,
					item('feed', FEED, true),
				],
			}),
		];

		expect(parseSavedFeeds(prefs)).toEqual([{ type: 'feed', value: FEED, pinned: true }]);
	});

	it('keeps the first of items that repeat', () => {
		const prefs = [
			defs('savedFeedsPrefV2', {
				items: [item('feed', FEED, false, 'a'), item('feed', FEED, true, 'b'), item('list', FEED, true)],
			}),
		];

		expect(parseSavedFeeds(prefs)).toEqual([
			{ type: 'feed', value: FEED, pinned: false },
			{ type: 'list', value: FEED, pinned: true },
		]);
	});

	it('ignores the older savedFeedsPref', () => {
		expect(parseSavedFeeds([defs('savedFeedsPref', { pinned: [FEED], saved: [FEED] })])).toEqual([]);
	});
});
