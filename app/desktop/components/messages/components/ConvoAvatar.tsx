import type { SignalizedConvo } from '~/api/stores/convo';
import type { SignalizedProfile } from '~/api/stores/profiles';

import LiveRing from '~/com/components/LiveRing';
import ProfileAvatar from '~/com/components/ProfileAvatar';

import DefaultUserAvatar from '~/com/assets/default-user-avatar.svg?url';

export interface ConvoAvatarProps {
	/** Expected to be static */
	convo: SignalizedConvo;
	/** Where to put it, and how big it is */
	class: string;
}

/** Picture of the other person, or of two members of a group. */
const ConvoAvatar = (props: ConvoAvatarProps) => {
	const convo = props.convo;

	const renderMember = (profile: SignalizedProfile, className: string) => (
		<div class={`overflow-hidden rounded-full ` + className}>
			<ProfileAvatar
				uid={profile.uid}
				did={profile.did}
				src={profile.avatar.value}
				labels={profile.labels.value}
				class="h-full w-full"
			/>
			<LiveRing uid={profile.uid} did={profile.did} status={profile.status.value} />
		</div>
	);

	return (
		<div class={`relative shrink-0 ` + props.class}>
			{(() => {
				const [first, second] = convo.recipients.value;

				if (convo.isGroup && second) {
					return (
						<>
							{renderMember(second, `absolute right-0 top-0 h-2/3 w-2/3`)}
							{renderMember(first, `absolute bottom-0 left-0 h-2/3 w-2/3 ring-2 ring-background`)}
						</>
					);
				}

				if (first) {
					return renderMember(first, `relative h-full w-full`);
				}

				return <img src={DefaultUserAvatar} class="h-full w-full rounded-full" />;
			})()}
		</div>
	);
};

export default ConvoAvatar;
