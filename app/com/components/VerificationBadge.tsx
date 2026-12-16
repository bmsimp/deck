import { type JSX, lazy } from 'solid-js';

import type { AppBskyActorDefs } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';

import { getVerificationBadge } from '~/api/utils/verification';

import { clsx } from '~/utils/misc';

import { openModal } from '../globals/modals';
import { getDisplayPreferences } from '../globals/shared';
import CheckCircleIcon from '../icons/baseline-check-circle';
import VerifiedIcon from '../icons/baseline-verified';

const VerificationDialog = lazy(() => import('./dialogs/VerificationDialog'));

export interface VerificationBadgeProps {
	/**
	 * Account used to look up who verified this profile. Omit it to render a
	 * plain icon, for use inside links and other interactive elements.
	 */
	uid?: Did;
	verification: AppBskyActorDefs.VerificationState | undefined;
	class?: string;
}

const VerificationBadge = (props: VerificationBadgeProps) => {
	return (() => {
		const verification = props.verification;
		const kind = getVerificationBadge(verification, !!getDisplayPreferences().hideVerificationBadges);

		if (kind === null) {
			return;
		}

		const Icon = kind === 'verifier' ? VerifiedIcon : CheckCircleIcon;
		const title = kind === 'verifier' ? `Trusted verifier` : `Verified account`;
		const className = clsx([`shrink-0 text-accent`, props.class]);

		const uid = props.uid;

		if (!uid) {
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
