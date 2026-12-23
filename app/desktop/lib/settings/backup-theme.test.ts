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

const preferencesWith = (ui: Partial<PreferencesSchema['ui']>) => {
	return {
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

const exportFile = (preferences: PreferencesSchema) =>
	JSON.parse(JSON.stringify(backup.toBackup(preferences)));

const importFile = (file: unknown, current: PreferencesSchema) => {
	return backup.fromBackup(backup.backupSchema.parse(file, { mode: 'strict' }), false, current);
};

describe('theme settings in a settings backup', () => {
	it('are exported as the colour mode, dark theme and accent', () => {
		const file = exportFile(preferencesWith({ theme: 'light', darkTheme: 'dark', accent: 'orange' }));

		expect(file.ui).toMatchObject({ theme: 'light', darkTheme: 'dark', accent: 'orange' });
	});

	it('come back the same after an export and import', () => {
		const chosen = preferencesWith({ theme: 'dark', darkTheme: 'dark', accent: 'pink' });

		const imported = importFile(exportFile(chosen), preferencesWith({}));

		expect(imported.$version).toBe(15);
		expect(imported.ui).toMatchObject({ theme: 'dark', darkTheme: 'dark', accent: 'pink' });
	});

	it('default to Dim and Bluesky blue for a backup made before they existed', () => {
		const file = exportFile(preferencesWith({ theme: 'dark' }));
		delete file.ui.darkTheme;
		delete file.ui.accent;

		const imported = importFile(file, preferencesWith({ darkTheme: 'dark', accent: 'green' }));

		expect(imported.ui).toMatchObject({ theme: 'dark', darkTheme: 'dim', accent: 'bluesky' });
	});

	it('reject an unknown dark theme or accent', () => {
		const file = exportFile(preferencesWith({}));

		expect(() =>
			importFile({ ...file, ui: { ...file.ui, darkTheme: 'sepia' } }, preferencesWith({})),
		).toThrow('darkTheme');
		expect(() => importFile({ ...file, ui: { ...file.ui, accent: 'teal' } }, preferencesWith({}))).toThrow(
			'accent',
		);
	});

	it('include the theme, along with the Bluesky dark theme and accent it may not use', () => {
		for (const look of ['bluesky', 'golden-hour'] as const) {
			const file = exportFile(preferencesWith({ look, darkTheme: 'dark', accent: 'pink' }));

			expect(importFile(file, preferencesWith({})).ui).toMatchObject({
				look,
				darkTheme: 'dark',
				accent: 'pink',
			});
		}
	});

	it('use Golden hour for a backup made before it existed, and reject an unknown theme', () => {
		const file = exportFile(preferencesWith({}));

		expect(file.ui).not.toHaveProperty('look');
		expect(importFile(file, preferencesWith({ look: 'bluesky' })).ui.look).toBe('golden-hour');
		expect(() => importFile({ ...file, ui: { ...file.ui, look: 'sepia' } }, preferencesWith({}))).toThrow(
			'look',
		);
	});
});
