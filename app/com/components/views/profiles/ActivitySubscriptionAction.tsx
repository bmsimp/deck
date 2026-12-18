import type { SignalizedProfile } from '~/api/stores/profiles';

export interface ActivitySubscriptionActionProps {
	/** Expected to be static */
	profile: SignalizedProfile;
	/** Called once the subscription has been turned off */
	onUnsubscribe?: () => void;
}

const ActivitySubscriptionAction = ({}: ActivitySubscriptionActionProps) => {
	return null;
};

export default ActivitySubscriptionAction;
