import { describe, expect, it } from 'vitest';

import {
	type RawPreference,
	addLabeler,
	parsePreferences,
	removeLabeler,
	setAdultContentEnabled,
	setHideVerificationBadges,
	setLabelVisibility,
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
	])('%s keeps every other member unchanged and leaves its input alone', (_name, edit) => {
		const list = [
			...UNRELATED,
			defs('labelersPref', { labelers: [{ did: OTHER_LABELER }] }),
			label('spam', 'hide', LABELER),
			label('porn', 'hide', LABELER),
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
