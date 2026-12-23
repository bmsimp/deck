import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PaneConfig } from './panes';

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

		expect(preferences.$version).toBe(15);
		expect(preferences.composer).toEqual({ tagGroups: [] });
	});

	it('starts a new user on the system colour mode, the Dim dark theme and Bluesky blue', async () => {
		const { ui } = await loadPreferences();

		expect(ui).toMatchObject({ theme: 'auto', darkTheme: 'dim', accent: 'bluesky' });
	});

	it('adds hashtag groups and theme settings to version 13 settings and keeps everything else', async () => {
		const preferences = await loadPreferences(version13);

		expect(preferences).toEqual({
			...version13,
			$version: 15,
			ui: { ...version13.ui, darkTheme: 'dim', accent: 'bluesky' },
			composer: { tagGroups: [] },
		});
	});

	it.each(['auto', 'light', 'dark'])(
		'keeps the %s colour mode of version 14 settings and gives them Dim and Bluesky blue',
		async (theme) => {
			const saved = {
				...version13,
				$version: 14,
				ui: { ...version13.ui, theme },
				composer: { tagGroups: [] },
			};

			expect(await loadPreferences(saved)).toEqual({
				...saved,
				$version: 15,
				ui: { ...saved.ui, darkTheme: 'dim', accent: 'bluesky' },
			});
		},
	);

	it('keeps a chosen dark theme and accent', async () => {
		const saved = {
			...version13,
			$version: 15,
			ui: { ...version13.ui, darkTheme: 'dark', accent: 'violet' },
			composer: { tagGroups: [] },
		};

		expect(await loadPreferences(saved)).toEqual(saved);
	});

	it('keeps a chosen theme, without a new version that the previous app would start over from', async () => {
		const saved = {
			...version13,
			$version: 15,
			ui: { ...version13.ui, look: 'bluesky', darkTheme: 'dark', accent: 'violet' },
			composer: { tagGroups: [] },
		};

		expect(await loadPreferences(saved)).toEqual(saved);
	});

	it('keeps the shared labels, labelers and badge setting that the previous version reads', async () => {
		const saved = {
			...version13,
			$version: 15,
			ui: { ...version13.ui, darkTheme: 'dim', accent: 'bluesky' },
			composer: { tagGroups: [] },
			moderation: {
				...version13.moderation,
				labels: { porn: 1, nudity: 2 },
				services: [
					{
						did: 'did:plc:labeler',
						redact: true,
						profile: { handle: 'labeler.test' },
						prefs: { spam: 3 },
						vals: ['spam'],
						defs: {},
					},
				],
			},
		};

		// The version has to stay the same too, or the previous one would start over
		expect(await loadPreferences(saved)).toEqual(saved);
	});

	it('starts a new user with what the previous version needs', async () => {
		const { moderation } = await loadPreferences();

		expect(moderation.labels).toEqual({});
		expect(moderation.services).toMatchObject([{ did: 'did:plc:ar7c4by46qjdydhdevvrndac', redact: true }]);
	});

	it('keeps saved hashtag groups', async () => {
		const saved = {
			...version13,
			$version: 15,
			ui: { ...version13.ui, darkTheme: 'dim', accent: 'bluesky' },
			composer: { tagGroups: [{ name: 'Art', tags: ['art', 'illustration'] }] },
		};

		expect(await loadPreferences(saved)).toEqual(saved);
	});
});

describe('addPane', () => {
	const addTo = async (pane: object) => {
		vi.resetModules();
		const { addPane } = await import('./settings');
		const deck = { id: '3lbqo3zjxck2a', name: 'Main', emoji: '🦋', panes: [] };

		addPane(deck, pane as any);
		return deck.panes[0] as PaneConfig;
	};

	it('saves the title that a new column comes with', async () => {
		const pane = await addTo({ type: 'notifications', uid: 'did:plc:alice', title: 'Mentions', mask: 3 });

		expect(pane).toMatchObject({ title: 'Mentions', mask: 3 });
	});

	it('leaves other new columns with their normal title', async () => {
		const pane = await addTo({ type: 'bookmarks', uid: 'did:plc:alice' });

		expect(pane.title).toBe(null);
	});
});
