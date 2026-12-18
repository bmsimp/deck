import BadgeCheckIcon from 'lucide-solid/icons/badge-check';
import CircleCheckIcon from 'lucide-solid/icons/circle-check';
import { type JSX, lazy } from 'solid-js';

import type { AppBskyActorDefs } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';

import { accountPreferences } from '~/api/globals/preferences';
import { VERIFICATION_BADGE_LABELS, getVerificationBadge } from '~/api/utils/verification';

import { clsx } from '~/utils/misc';

import { openModal } from '../globals/modals';

const VerificationDialog = lazy(() => import('./dialogs/VerificationDialog'));

export interface VerificationBadgeProps {
	/** Account that loaded this profile, its preferences decide whether badges show */
	uid: Did;
	verification: AppBskyActorDefs.VerificationState | undefined;
	/** Opens who verified this profile. Leave it out inside links and other interactive elements. */
	interactive?: boolean;
	class?: string;
}

const VerificationBadge = (props: VerificationBadgeProps) => {
	return (() => {
		const uid = props.uid;
		const verification = props.verification;
		const kind = getVerificationBadge(verification, !!accountPreferences.get(uid)?.hideVerificationBadges);

		if (kind === null) {
			return;
		}

		const Icon = kind === 'verifier' ? BadgeCheckIcon : CircleCheckIcon;
		const title = VERIFICATION_BADGE_LABELS[kind];
		const className = clsx([`shrink-0 text-link`, props.class]);

		if (!props.interactive) {
			return (
				<span title={title} class={className}>
					<Icon />
				</span>
			);
		}

		return (
			<button
				title={title}
				onClick={() => {
					openModal(() => <VerificationDialog uid={uid} kind={kind} verification={verification!} />);
				}}
				class={clsx([className, `rounded-full hover:opacity-80`])}
			>
				<Icon />
			</button>
		);
	}) as unknown as JSX.Element;
};

export default VerificationBadge;
