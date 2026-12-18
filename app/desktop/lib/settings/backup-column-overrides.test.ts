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

const preferencesWith = (ui: Partial<PreferencesSchema['ui']>, panes: object[] = []) => {
	return {
		$version: 15,
		onboarding: false,
		decks: [{ id: '3mabcdefghijm', name: 'Personal', emoji: '⭐', panes: panes as PaneConfig[] }],
		ui: {
			theme: 'auto',
			darkTheme: 'dim',
			accent: 'bluesky',
			defaultPaneSize: PaneSize.MEDIUM,
			profileMediaGrid: true,
			threadedReplies: false,
			defaultReplyGate: 'e',
			...ui,
		},
		a11y: { warnNoMediaAlt: true },
		composer: { tagGroups: [] },
		moderation: { updatedAt: 0, labels: {}, services: [], keywords: [], hideReposts: [], tempMutes: {} },
		language: {
			languages: [],
			useSystemLanguages: true,
			allowUnspecified: true,
			defaultPostLanguage: 'system',
		},
		translation: { to: 'system', exclusions: [] },
	} as PreferencesSchema;
};

const exportFile = (preferences: PreferencesSchema) => JSON.parse(JSON.stringify(backup.toBackup(preferences)));

const importFile = (file: unknown, current: PreferencesSchema = preferencesWith({})) => {
	return backup.fromBackup(backup.backupSchema.parse(file, { mode: 'strict' }), false, current);
};

const base = {
	title: null,
	size: SpecificPaneSize.INHERIT,
	uid: 'did:plc:alice' as const,
};
const home = {
	...base,
	type: 'home',
	id: '3mabcdefghijk',
	showReplies: 'follows',
	showReposts: true,
	showQuotes: true,
};
const trends = { ...base, type: 'trends', id: '3mabcdefghijl' };

describe('font size and density in a settings backup', () => {
	it('export the app settings', () => {
		const file = exportFile(preferencesWith({ fontSize: 'larger', density: 'compact' }));

		expect(file.ui).toMatchObject({ fontSize: 'larger', density: 'compact' });
	});

	it('come back the same after an export and import', () => {
		const chosen = preferencesWith({ fontSize: 'smaller', density: 'compact' });

		expect(importFile(exportFile(chosen)).ui).toMatchObject({ fontSize: 'smaller', density: 'compact' });
	});

	it('default to Default and Comfortable for a backup made before they existed', () => {
		const file = exportFile(preferencesWith({}));
		delete file.ui.fontSize;
		delete file.ui.density;

		const imported = importFile(file, preferencesWith({ fontSize: 'larger', density: 'compact' }));

		expect(imported.ui).toMatchObject({ fontSize: 'default', density: 'comfortable' });
	});

	it("keep each column's overrides", () => {
		const panes = [
			{ ...home, fontSize: 'larger', density: 'compact' },
			{ ...trends, fontSize: 'smaller' },
		];

		expect(importFile(exportFile(preferencesWith({}, panes))).decks[0].panes).toEqual(panes);
	});

	it('leave a column that follows the app as it was backed up before', () => {
		const file = exportFile(preferencesWith({}, [home]));

		expect(file.decks[0].panes[0]).not.toHaveProperty('fontSize');
		expect(file.decks[0].panes[0]).not.toHaveProperty('density');
		expect(importFile(file).decks[0].panes[0]).not.toHaveProperty('fontSize');
		expect(importFile(file).decks[0].panes[0]).not.toHaveProperty('density');
	});

	it('reject an unknown font size or density', () => {
		const file = exportFile(preferencesWith({}, [home]));

		expect(() => importFile({ ...file, ui: { ...file.ui, fontSize: 'huge' } })).toThrow('fontSize');
		expect(() => importFile({ ...file, ui: { ...file.ui, density: 'cozy' } })).toThrow('density');

		file.decks[0].panes[0].density = 'cozy';
		expect(() => importFile(file)).toThrow('density');
	});
});
