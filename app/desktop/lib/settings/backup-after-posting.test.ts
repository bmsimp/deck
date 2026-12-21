import { beforeAll, expect, it, vi } from 'vitest';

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

const roundTrip = (afterPosting: unknown) => {
	const preferences = {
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
		composer: { tagGroups: [], afterPosting },
		moderation: { updatedAt: 0, labels: {}, services: [], keywords: [], hideReposts: [], tempMutes: {} },
		language: {
			languages: [],
			useSystemLanguages: true,
			allowUnspecified: true,
			defaultPostLanguage: 'system',
		},
		translation: { to: 'system', exclusions: [] },
	} as unknown as PreferencesSchema;

	const file = JSON.parse(JSON.stringify(backup.toBackup(preferences)));
	return backup.fromBackup(backup.backupSchema.parse(file, { mode: 'strict' }), false, preferences).composer
		.afterPosting;
};

it('keeps the after-posting choice in a settings backup', () => {
	expect(roundTrip('close')).toBe('close');
	expect(roundTrip('keep-open')).toBe('keep-open');
});

it('imports a backup without the after-posting choice as unset', () => {
	expect(roundTrip(undefined)).toBeUndefined();
});

it('refuses an unknown after-posting choice', () => {
	expect(() => roundTrip('x')).toThrow('afterPosting');
});
