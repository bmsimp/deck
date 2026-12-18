import { beforeAll, describe, expect, it, vi } from 'vitest';

import { type PaneConfig, PaneSize, SpecificPaneSize } from '~/desktop/globals/panes';
import type { PreferencesSchema } from '~/desktop/globals/settings';

// Both load things from the browser on import, which the backup doesn't need here.
vi.mock('~/api/globals/agent', () => ({ multiagent: {} }));
vi.mock('~/desktop/components/settings/settings-views/keyword-filters/KeywordFilterFormView', () => ({
	createRegexMatcher: () => '',
}));

let backup: typeof import('./backup');

beforeAll(async () => {
	backup = await import('./backup');
});

const tagGroups = [
	{ name: 'Art', tags: ['art', 'illustration'] },
	{ name: 'Games', tags: ['gamedev'] },
];

const preferences = {
	$version: 15,
	onboarding: false,
	decks: [],
	ui: {
		theme: 'auto',
		darkTheme: 'dim',
		accent: 'bluesky',
		defaultPaneSize: PaneSize.MEDIUM,
		profileMediaGrid: true,
		threadedReplies: false,
		defaultReplyGate: 'e',
		hideVerificationBadges: true,
	},
	a11y: { warnNoMediaAlt: true },
	composer: { tagGroups },
	moderation: {
		updatedAt: 123,
		labels: { porn: 1 },
		services: [{ did: 'did:plc:oldlabeler', profile: { handle: 'old.test' }, prefs: {}, vals: [], defs: {} }],
		labelerNoticeSeen: ['did:plc:alice'],
		keywords: [],
		hideReposts: ['did:plc:bob'],
		tempMutes: { 'did:plc:carol': 456 },
	},
	language: {
		languages: [],
		useSystemLanguages: true,
		allowUnspecified: true,
		defaultPostLanguage: 'system',
	},
	translation: { to: 'system', exclusions: [] },
} as PreferencesSchema;

/** The exported file, the way an import reads it. */
const exportFile = () => JSON.parse(JSON.stringify(backup.toBackup(preferences)));
const parseFile = (file: unknown) => backup.backupSchema.parse(file, { mode: 'strict' });
const importFile = (file: unknown) => backup.fromBackup(parseFile(file), false, preferences);

describe('hashtag groups in a settings backup', () => {
	it('come back after an export and import', () => {
		const imported = importFile(exportFile());

		expect(imported.$version).toBe(15);
		expect(imported.composer).toEqual({ tagGroups });
	});

	it('are empty when importing a backup made before they existed', () => {
		const { composer: _, ...file } = exportFile();

		expect(importFile(file).composer).toEqual({ tagGroups: [] });
	});

	it.each([
		['two groups with the same name', [tagGroups[0], { name: 'Art', tags: ['x'] }]],
		['a group without a name', [{ name: '', tags: ['x'] }]],
		['a group with a blank name', [{ name: ' ', tags: ['x'] }]],
		['a group without tags', [{ name: 'Art', tags: [] }]],
		['a tag too long to post', [{ name: 'Art', tags: ['a'.repeat(65)] }]],
		['more tags than a post can have', [{ name: 'Art', tags: [...'abcdefghi'] }]],
	])('are refused when the file has %s', (_, groups) => {
		expect(() => importFile({ ...exportFile(), composer: { tagGroups: groups } })).toThrow(
			'.composer.tagGroups',
		);
	});
});

describe('columns in a settings backup', () => {
	it('include Bookmarks', () => {
		const bookmarks = {
			type: 'bookmarks' as const,
			id: '3mabcdefghijk',
			title: null,
			size: SpecificPaneSize.INHERIT,
			uid: 'did:plc:alice' as const,
		};
		const decks = [{ id: '3mabcdefghijm', name: 'Personal', emoji: '⭐', panes: [bookmarks] }];

		const file = JSON.parse(JSON.stringify(backup.toBackup({ ...preferences, decks })));

		expect(importFile(file).decks).toEqual(decks);
	});

	const base = {
		id: '3mabcdefghijk',
		title: null,
		size: SpecificPaneSize.INHERIT,
		uid: 'did:plc:alice' as const,
	};
	const exportPane = (pane: object) => {
		const decks = [{ id: '3mabcdefghijm', name: 'Personal', emoji: '⭐', panes: [pane as PaneConfig] }];
		return JSON.parse(JSON.stringify(backup.toBackup({ ...preferences, decks })));
	};

	it('include Trending topics', () => {
		const pane = { ...base, type: 'trends' };

		expect(importFile(exportPane(pane)).decks[0].panes).toEqual([pane]);
	});

	it('include user searches', () => {
		const pane = { ...base, type: 'user-search', query: 'cat people' };

		expect(importFile(exportPane(pane)).decks[0].panes).toEqual([pane]);
	});

	it('include starter pack searches', () => {
		const pane = { ...base, type: 'starter-pack-search', query: 'cat people' };

		expect(importFile(exportPane(pane)).decks[0].panes).toEqual([pane]);
	});

	it('include the filters of a post search', () => {
		const pane = {
			...base,
			type: 'search',
			query: 'cats',
			sort: 'top',
			filters: {
				authors: ['alice.test', 'did:plc:bob'],
				mentions: ['carol.test'],
				domains: ['example.com'],
				since: '2026-01-01',
				until: '2026-02-01',
				languages: ['en'],
				hasMedia: true,
				hasVideo: true,
				following: true,
			},
		};

		expect(importFile(exportPane(pane)).decks[0].panes).toEqual([pane]);
	});

	it('can be a post search from before it had filters', () => {
		const pane = { ...base, type: 'search', query: 'cats', sort: 'top' };
		const file = exportPane(pane);

		expect(file.decks[0].panes[0]).not.toHaveProperty('filters');
		expect(importFile(file).decks[0].panes).toEqual([pane]);
	});

	it.each([
		{
			type: 'home',
			showReplies: true,
			showReposts: true,
			showQuotes: true,
			postTypes: ['photo', 'quote'],
			grid: true,
		},
		{
			type: 'feed',
			feed: { uri: 'at://did:plc:alice/app.bsky.feed.generator/cats', name: 'Cats' },
			showReplies: 'follows',
			showReposts: true,
			showQuotes: false,
			infoVisible: false,
			postTypes: ['video'],
		},
		{
			type: 'list',
			list: { uri: 'at://did:plc:alice/app.bsky.graph.list/friends', name: 'Friends' },
			showReplies: 'follows',
			showQuotes: true,
			infoVisible: true,
			grid: true,
		},
		{ type: 'search', query: 'cats', sort: 'top', grid: true },
		{ type: 'bookmarks', grid: true },
	])('keep the post type filter and grid view of a $type column', (extra) => {
		const pane = { ...base, ...extra };

		expect(importFile(exportPane(pane)).decks[0].panes).toEqual([pane]);
	});

	it('leave the new column settings out while they are off', () => {
		const pane = { ...base, type: 'bookmarks' };
		const file = exportPane(pane);

		expect(file.decks[0].panes[0]).not.toHaveProperty('grid');
		expect(importFile(file).decks[0].panes).toEqual([pane]);
	});

	it.each([
		['an author who is not a handle or DID', { authors: ['alice'] }],
		['a date that is not a day', { since: 'yesterday' }],
		['a date that does not exist', { until: '2026-02-31' }],
	])('are refused when a post search has %s', (_, filters) => {
		const pane = { ...base, type: 'search', query: 'cats', sort: 'top', filters };

		expect(() => importFile(exportPane(pane))).toThrow('filters');
	});
});

describe('account preferences in a settings backup', () => {
	// What version 14 exported before accounts had their own labels and labelers
	const olderFile = () => {
		const file = exportFile();

		return {
			...file,
			ui: { ...file.ui, hideVerificationBadges: false },
			moderation: {
				...file.moderation,
				global: { prefs: { '3': 'hide' } },
				services: [
					{
						did: 'did:plc:backedup',
						profile: { handle: 'backedup.test', displayName: 'Backed up' },
						redact: true,
						prefs: { '2': 'warn' },
					},
				],
			},
		};
	};

	it('are not exported', () => {
		const file = exportFile();

		expect(Object.keys(file.moderation).sort()).toEqual(['hideReposts', 'keywords', 'tempMutes']);
		expect(file.ui).not.toHaveProperty('hideVerificationBadges');
		expect(backup.hasSkippedSettings(parseFile(file))).toBe(false);
	});

	it('are skipped when importing an older backup, which has everything else imported', () => {
		const file = olderFile();
		file.moderation.hideReposts = [{ did: 'did:plc:dave' }];
		file.ui.theme = 'dark';

		const imported = importFile(file);

		expect(backup.hasSkippedSettings(parseFile(file))).toBe(true);
		expect(imported.ui.theme).toBe('dark');
		expect(imported.moderation.hideReposts).toEqual(['did:plc:dave']);
		expect(imported.moderation.tempMutes).toEqual({ 'did:plc:carol': 456 });
		expect(JSON.stringify(imported)).not.toContain('did:plc:backedup');
	});

	it('leave what an older version of the app needs as it was', () => {
		const { moderation, ui } = importFile(olderFile());

		expect(ui.hideVerificationBadges).toBe(true);
		expect(moderation.updatedAt).toBe(preferences.moderation.updatedAt);
		expect(moderation.labels).toEqual(preferences.moderation.labels);
		expect(moderation.services).toEqual(preferences.moderation.services);
		expect(moderation.labelerNoticeSeen).toEqual(['did:plc:alice']);
	});
});
