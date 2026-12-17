import { createMemo } from 'solid-js';

import type { ComAtprotoLabelDefs } from '@atcute/atproto';
import type { Did } from '@atcute/lexicons';

import {
	ContextProfileMedia,
	type ModerationCause,
	decideProfileLabelModeration,
	getModerationUI,
} from '~/api/moderation';

import { clsx } from '~/utils/misc';

import DefaultAvatar from '../assets/default-user-avatar.svg?url';
import { getModerationOptions } from '../globals/shared';

export interface ProfileAvatarProps {
	/** Account that loaded this profile */
	uid: Did;
	did: Did;
	src: string | undefined;
	labels: ComAtprotoLabelDefs.Label[] | undefined;
	class?: string;
}

/** Someone's profile picture, blurred if their labels call for it. */
const ProfileAvatar = (props: ProfileAvatarProps) => {
	const shouldBlur = createMemo(() => {
		const causes: ModerationCause[] = [];
		decideProfileLabelModeration(causes, props.labels, props.did, getModerationOptions(props.uid));

		return getModerationUI(causes, ContextProfileMedia).b.length > 0;
	});

	return (
		<img
			src={props.src || DefaultAvatar}
			class={clsx([props.class, !!props.src && shouldBlur() && `blur`])}
		/>
	);
};

export default ProfileAvatar;
