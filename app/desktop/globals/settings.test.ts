import { beforeEach, describe, expect, it, vi } from 'vitest';

const PREF_KEY = 'rantai_prefs';

let stored: Record<string, string>;

/** Loads a fresh copy of the module, the way a page load with `saved` in storage would. */
const loadPreferences = async (saved?: object) => {
	vi.resetModules();
	stored = saved ? { [PREF_KEY]: JSON.stringify(saved) } : {};

	const { preferences } = await import('./settings');
	return JSON.parse(JSON.stringify(preferences));
};

beforeEach(() => {
	vi.stubGlobal('window', { addEventListener: () => {} });
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => stored[key] ?? null,
		setItem: (key: string, value: string) => {
			stored[key] = value;
		},
	});

	return () => vi.unstubAllGlobals();
});

// Written out in full rather than built from the current defaults, so it stays
// what version 13 of the app really saved.
const version13 = {
	$version: 13,
	onboarding: false,
	decks: [
		{
			id: '3lbqo3zjxck2a',
			name: 'Main',
			emoji: '🦋',
			panes: [
				{
					type: 'notifications',
					id: '3lbqo3zjxck2b',
					uid: 'did:plc:alice',
					title: null,
					size: 0,
					mask: 3,
				},
			],
		},
	],
	ui: {
		theme: 'dark',
		defaultPaneSize: 2,
		profileMediaGrid: false,
		threadedReplies: true,
		defaultReplyGate: 'f',
		hideVerificationBadges: true,
	},
	a11y: { warnNoMediaAlt: false },
	moderation: {
		updatedAt: 123,
		labels: { spam: 3 },
		services: [],
		keywords: [
			{
				id: '1',
				name: 'Spoilers',
				pref: 2,
				match: 'spoiler',
				noFollows: false,
				matchers: [['spoiler', true]],
			},
		],
		hideReposts: ['did:plc:bob'],
		tempMutes: { 'did:plc:carol': 456 },
	},
	language: {
		languages: ['ja'],
		useSystemLanguages: false,
		allowUnspecified: false,
		defaultPostLanguage: 'ja',
	},
	translation: { to: 'en', exclusions: ['de'] },
};

describe('preferences', () => {
	it('starts a new user with no hashtag groups', async () => {
		const preferences = await loadPreferences();

		expect(preferences.$version).toBe(14);
		expect(preferences.composer).toEqual({ tagGroups: [] });
	});

	it('adds hashtag groups to version 13 settings and keeps everything else', async () => {
		const preferences = await loadPreferences(version13);

		expect(preferences).toEqual({
			...version13,
			$version: 14,
			composer: { tagGroups: [] },
		});
	});

	it('keeps saved hashtag groups', async () => {
		const saved = {
			...version13,
			$version: 14,
			composer: { tagGroups: [{ name: 'Art', tags: ['art', 'illustration'] }] },
		};

		expect(await loadPreferences(saved)).toEqual(saved);
	});
});
