import {
	CauseLabel,
	type LabelModerationCause,
	type ModerationCause,
	type ModerationUI,
	SeverityAlert,
	getLocalizedLabel,
} from '~/api/moderation';

export interface AlertChip {
	cause: LabelModerationCause;
	/** The label's localized name */
	name: string;
	/** Which icon to show before the name, if any */
	icon: 'alert' | 'info' | null;
	class: string;
}

// Full chips: the profile header, which has room for them
const FULL = `flex items-center gap-2 rounded-md bg-secondary/30 px-2 text-de leading-6 text-primary/85 hover:bg-secondary/40 hover:text-primary`;

// Compact chips: posts (bmsimp/deck#163). Alerts keep the icon and a tint so
// they still stand out; informational labels are only small muted text.
const COMPACT = `flex items-center rounded text-xs outline-2 outline-offset-1 outline-primary focus-visible:outline`;
const COMPACT_ALERT = `${COMPACT} gap-1 bg-secondary/30 px-1.5 text-primary/85 hover:bg-secondary/40 hover:text-primary`;
const COMPACT_INFORM = `${COMPACT} text-muted-fg hover:text-primary hover:underline`;

/**
 * The label chips to show for a post or profile: alert labels first, then
 * informational ones, one chip per label.
 */
export const alertChips = (ui: ModerationUI, compact: boolean): AlertChip[] => {
	return ui.a
		.concat(ui.i)
		.filter(isLabelCause)
		.map((cause): AlertChip => {
			const alert = cause.d.s === SeverityAlert;

			return {
				cause,
				name: getLocalizedLabel(cause.d).n,
				icon: alert ? 'alert' : compact ? null : 'info',
				class: !compact ? FULL : alert ? COMPACT_ALERT : COMPACT_INFORM,
			};
		});
};

const isLabelCause = (c: ModerationCause): c is LabelModerationCause => {
	return c.t === CauseLabel;
};
