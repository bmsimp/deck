import type { AppBskyActorDefs } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';
import { createQuery } from '@mary/solid-query';

import { getInitialProfile, getProfile, getProfileKey } from '~/api/queries/get-profile';
import {
	VERIFICATION_BADGE_LABELS,
	type VerificationBadgeKind,
	getValidVerifications,
} from '~/api/utils/verification';

import { formatAbsDate } from '~/utils/intl/time';

import LiveRing from '~/com/components/LiveRing';
import ProfileAvatar from '~/com/components/ProfileAvatar';

import { closeModal } from '../../globals/modals';
import CloseIcon from '../../icons/baseline-close';
import { DialogBody, DialogHeader, DialogRoot, DialogTitle } from '../../primitives/dialog';
import { IconButton } from '../../primitives/icon-button';

import DialogOverlay from './DialogOverlay';

export interface VerificationDialogProps {
	/** Expected to be static */
	uid: Did;
	/** Expected to be static */
	kind: VerificationBadgeKind;
	/** Expected to be static */
	verification: AppBskyActorDefs.VerificationState;
}

const VerificationDialog = (props: VerificationDialogProps) => {
	const uid = props.uid;
	const kind = props.kind;
	const verifications = getValidVerifications(props.verification);

	return (
		<DialogOverlay>
			<div class={/* @once */ DialogRoot({ size: 'sm' })}>
				<div class={/* @once */ DialogHeader({ divider: true })}>
					<button title="Close dialog" onClick={closeModal} class={/* @once */ IconButton({ edge: 'left' })}>
						<CloseIcon />
					</button>

					<h1 class={/* @once */ DialogTitle()}>{VERIFICATION_BADGE_LABELS[kind]}</h1>
				</div>

				<div class={/* @once */ DialogBody({ padded: false, scrollable: true, class: 'flex flex-col' })}>
					<p class="px-4 py-3 text-sm text-muted-fg">
						{kind === 'verifier'
							? `This account can verify other accounts on Bluesky.`
							: `This account has been verified by a trusted verifier.`}
					</p>

					{verifications.length !== 0 && (
						<>
							<p class="px-4 pb-1 text-de font-medium text-muted-fg">Verified by</p>

							{verifications.map((verification) => (
								<VerificationIssuer uid={uid} verification={verification} />
							))}
						</>
					)}
				</div>
			</div>
		</DialogOverlay>
	);
};

export default VerificationDialog;

interface VerificationIssuerProps {
	uid: Did;
	verification: AppBskyActorDefs.VerificationView;
}

const VerificationIssuer = (props: VerificationIssuerProps) => {
	const verification = props.verification;
	const issuer = verification.issuer;

	const query = createQuery(() => {
		const key = getProfileKey(props.uid, issuer);

		return {
			queryKey: key,
			queryFn: getProfile,
			initialDataUpdatedAt: 0,
			initialData: () => getInitialProfile(key),
			meta: {
				batched: true,
			},
		};
	});

	return (
		<div class="flex items-center gap-3 px-4 py-2">
			<div class="relative h-9 w-9 shrink-0 overflow-hidden rounded-full bg-muted-fg">
				<ProfileAvatar
					uid={props.uid}
					did={props.verification.issuer}
					src={query.data?.avatar.value}
					labels={query.data?.labels.value}
					class="h-full w-full object-cover"
				/>
				<LiveRing uid={props.uid} did={props.verification.issuer} status={query.data?.status.value} label />
			</div>

			<div class="min-w-0 grow text-sm">
				<p class="overflow-hidden text-ellipsis whitespace-nowrap font-bold empty:hidden">
					{query.data ? query.data.displayName.value : verification.issuerDisplayName}
				</p>
				<p class="overflow-hidden text-ellipsis whitespace-nowrap text-muted-fg">
					{(() => {
						const handle = query.data ? query.data.handle.value : verification.issuerHandle;
						return handle ? '@' + handle : issuer;
					})()}
				</p>
			</div>

			<span class="shrink-0 text-de text-muted-fg">{/* @once */ formatAbsDate(verification.createdAt)}</span>
		</div>
	);
};
