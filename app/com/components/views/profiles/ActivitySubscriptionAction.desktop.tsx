import type { JSX } from 'solid-js';

import {
	ACTIVITY_SUBSCRIPTION_LABELS,
	type ActivitySubscriptionLevel,
	canSubscribeToActivity,
	getActivitySubscriptionLevel,
	updateActivitySubscription,
} from '~/api/mutations/update-activity-subscription';
import type { SignalizedProfile } from '~/api/stores/profiles';

import SelectAction, { type SelectOption } from '~/desktop/components/flyouts/SelectAction';

import NotificationsIcon from '../../../icons/baseline-notifications';
import NotificationsOutlinedIcon from '../../../icons/outline-notifications';
import { BoxedIconButton } from '../../../primitives/boxed-icon-button';

const toOption = (level: ActivitySubscriptionLevel): SelectOption<ActivitySubscriptionLevel> => {
	return { value: level, label: ACTIVITY_SUBSCRIPTION_LABELS[level] };
};

const OPTIONS = [toOption('posts'), toOption('posts-and-replies'), toOption('off')];
const PAUSED_OPTIONS = [toOption('off')];

export interface ActivitySubscriptionActionProps {
	/** Expected to be static */
	profile: SignalizedProfile;
	/** Called once the subscription has been turned off */
	onUnsubscribe?: () => void;
}

const ActivitySubscriptionAction = (props: ActivitySubscriptionActionProps) => {
	const profile = props.profile;

	const level = () => getActivitySubscriptionLevel(profile);

	// What a subscription that's not in effect was for isn't known, and all that can be done is remove it
	const isInEffect = () => canSubscribeToActivity(profile);

	return (
		<SelectAction
			value={isInEffect() ? level() : undefined}
			options={isInEffect() ? OPTIONS : PAUSED_OPTIONS}
			onChange={async (next) => {
				await updateActivitySubscription(profile, next);

				// It may have been turned on again in the meantime
				if (next === 'off' && level() === 'off') {
					props.onUnsubscribe?.();
				}
			}}
		>
			<button
				type="button"
				title={`Notify me of new posts from @${profile.handle.value}`}
				class={/* @once */ BoxedIconButton()}
			>
				{
					(() => {
						const Icon = level() === 'off' ? NotificationsOutlinedIcon : NotificationsIcon;
						return <Icon />;
					}) as unknown as JSX.Element
				}
			</button>
		</SelectAction>
	);
};

export default ActivitySubscriptionAction;
