import { describe, expect, it } from 'vitest';

import {
	CauseLabel,
	type LabelModerationCause,
	type LabelSeverity,
	type ModerationUI,
	SeverityAlert,
	SeverityInform,
} from '~/api/moderation';

import { alertChips } from './alert-chips';

// How label chips look on posts, from the triage of bmsimp/deck#163.

const cause = (id: string, severity: LabelSeverity): LabelModerationCause =>
	({
		t: CauseLabel,
		p: 5,
		g: false,
		d: { i: id, d: 1, b: 0, s: severity, f: 0, l: [{ i: 'en', n: id, d: '' }] },
	}) as unknown as LabelModerationCause;

const ui = (alerts: LabelModerationCause[], informs: LabelModerationCause[]): ModerationUI => ({
	o: true,
	f: [],
	b: [],
	a: alerts,
	i: informs,
});

describe('alertChips, compact (posts)', () => {
	it('shows an informational label as plain text, without an icon or background', () => {
		const [chip] = alertChips(ui([], [cause('devops', SeverityInform)]), true);

		expect(chip.name).toBe('devops');
		expect(chip.icon).toBe(null);
		expect(chip.class).not.toMatch(/\bbg-/);
	});

	it('keeps the warning icon and a tinted background on an alert label', () => {
		const [chip] = alertChips(ui([cause('rude', SeverityAlert)], []), true);

		expect(chip.icon).toBe('alert');
		expect(chip.class).toMatch(/\bbg-/);
	});

	it('uses a smaller text size than the full chips, from the scaled theme sizes', () => {
		const [compact] = alertChips(ui([], [cause('devops', SeverityInform)]), true);
		const [full] = alertChips(ui([], [cause('devops', SeverityInform)]), false);

		expect(compact.class).toMatch(/\btext-xs\b/);
		expect(full.class).toMatch(/\btext-de\b/);
		expect(compact.class).not.toMatch(/\[\d+px\]/);
	});

	it('shows a visible focus style on every compact label', () => {
		const chips = alertChips(ui([cause('rude', SeverityAlert)], [cause('devops', SeverityInform)]), true);

		for (const chip of chips) {
			expect(chip.class).toMatch(/focus-visible:/);
		}
	});
});

describe('alertChips', () => {
	it('puts alert labels before informational ones, one chip per label', () => {
		const chips = alertChips(
			ui([cause('rude', SeverityAlert)], [cause('devops', SeverityInform), cause('blues', SeverityInform)]),
			true,
		);

		expect(chips.map((c) => c.name)).toEqual(['rude', 'devops', 'blues']);
	});

	it('keeps the full chips, with an icon on every label, when not compact (profile header)', () => {
		const chips = alertChips(ui([cause('rude', SeverityAlert)], [cause('devops', SeverityInform)]), false);

		expect(chips.map((c) => c.icon)).toEqual(['alert', 'info']);
		expect(chips[1].class).toBe(
			'flex items-center gap-2 rounded-md bg-secondary/30 px-2 text-de leading-6 text-primary/85 hover:bg-secondary/40 hover:text-primary',
		);
	});

	it('skips causes that are not labels', () => {
		const muted = { t: 1, p: 6 } as any;

		expect(alertChips(ui([], [muted]), true)).toEqual([]);
	});
});
