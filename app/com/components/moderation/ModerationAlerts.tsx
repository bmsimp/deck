import InfoIcon from 'lucide-solid/icons/info';
import TriangleExclamationPointIcon from 'lucide-solid/icons/triangle-exclamation-point';
import { type JSX, lazy } from 'solid-js';

import type { ModerationUI } from '~/api/moderation';

import { openModal } from '~/com/globals/modals';

import { alertChips } from './alert-chips';

const LabelDetailsDialog = lazy(() => import('../dialogs/LabelDetailsDialog'));

export interface ModerationAlertsProps {
	ui: ModerationUI;
	/** Small chips for posts; the full ones are for the profile header */
	compact?: boolean;
	class?: string;
}

const ModerationAlerts = (props: ModerationAlertsProps) => {
	return (() => {
		const compact = !!props.compact;
		const chips = alertChips(props.ui, compact);

		if (chips.length === 0) {
			return;
		}

		return (
			<div class={props.class}>
				<div class={compact ? `flex flex-wrap gap-x-2 gap-y-1` : `flex flex-wrap gap-2`}>
					{
						/* @once */ chips.map((chip) => {
							return (
								<button
									type="button"
									onClick={() => {
										openModal(() => <LabelDetailsDialog cause={chip.cause} />);
									}}
									class={chip.class}
								>
									{chip.icon === 'alert' ? (
										<TriangleExclamationPointIcon />
									) : chip.icon === 'info' ? (
										<InfoIcon />
									) : null}
									<span>{chip.name}</span>
								</button>
							);
						})
					}
				</div>
			</div>
		);
	}) as unknown as JSX.Element;
};

export default ModerationAlerts;
