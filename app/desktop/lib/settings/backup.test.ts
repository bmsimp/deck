import { beforeAll, describe, expect, it, vi } from 'vitest';

import { PaneSize } from '~/desktop/globals/panes';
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
	$version: 14,
	onboarding: false,
	decks: [],
	ui: {
		theme: 'auto',
		defaultPaneSize: PaneSize.MEDIUM,
		profileMediaGrid: true,
		threadedReplies: false,
		defaultReplyGate: 'e',
	},
	a11y: { warnNoMediaAlt: true },
	composer: { tagGroups },
	moderation: { updatedAt: 0, labels: {}, services: [], keywords: [], hideReposts: [], tempMutes: {} },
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
const importFile = (file: unknown) =>
	backup.fromBackup(backup.backupSchema.parse(file, { mode: 'strict' }), false);

describe('hashtag groups in a settings backup', () => {
	it('come back after an export and import', () => {
		const imported = importFile(exportFile());

		expect(imported.$version).toBe(14);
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
