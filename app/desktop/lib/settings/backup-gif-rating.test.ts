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

const roundTrip = (gifRating: unknown) => {
	const preferences = {
		onboarding: false,
		decks: [],
		ui: {
			theme: 'auto',
			defaultPaneSize: PaneSize.MEDIUM,
			profileMediaGrid: true,
			threadedReplies: false,
			defaultReplyGate: 'e',
			gifRating,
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
	} as unknown as PreferencesSchema;

	const file = JSON.parse(JSON.stringify(backup.toBackup(preferences)));
	return backup.fromBackup(backup.backupSchema.parse(file, { mode: 'strict' }), false, preferences).ui
		.gifRating;
};

it('keeps the GIF search rating in a settings backup', () => {
	expect(roundTrip('g')).toBe('g');
	expect(roundTrip(undefined)).toBeUndefined();
	expect(() => roundTrip('x')).toThrow('gifRating');
});
