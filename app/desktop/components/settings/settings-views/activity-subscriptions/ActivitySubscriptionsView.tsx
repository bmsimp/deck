import { createSignal } from 'solid-js';

import type { Did } from '@atcute/lexicons';
import { createInfiniteQuery } from '@mary/solid-query';

import { getAccountHandle } from '~/api/globals/agent';
import {
	ACTIVITY_SUBSCRIPTION_LABELS,
	canSubscribeToActivity,
	getActivitySubscriptionLevel,
} from '~/api/mutations/update-activity-subscription';
import {
	getActivitySubscriptions,
	getActivitySubscriptionsKey,
} from '~/api/queries/get-activity-subscriptions';
import type { SignalizedProfile } from '~/api/stores/profiles';

import { IconButton } from '~/com/primitives/icon-button';

import List from '~/com/components/List';
import { VirtualContainer } from '~/com/components/VirtualContainer';
import ProfileItem, { type ProfileItemAccessory } from '~/com/components/items/ProfileItem';
import ActivitySubscriptionAction from '~/com/components/views/profiles/ActivitySubscriptionAction';

import ArrowLeftIcon from '~/com/icons/baseline-arrow-left';

import { type VIEW_ACTIVITY_SUBSCRIPTIONS, type ViewParams, useViewRouter } from '../_router';

const ActivitySubscriptionsView = () => {
	const router = useViewRouter();
	const { uid } = router.current as ViewParams<typeof VIEW_ACTIVITY_SUBSCRIPTIONS>;

	const [removed, setRemoved] = createSignal<Did[]>([]);

	const subscriptions = createInfiniteQuery(() => {
		return {
			queryKey: getActivitySubscriptionsKey(uid),
			queryFn: getActivitySubscriptions,
			initialPageParam: undefined,
			getNextPageParam: (last) => last.cursor,
			// Always start from what Bluesky has, as `removed` is gone once this is closed
			gcTime: 0,
		};
	});

	const profiles = () => {
		const $removed = removed();

		return subscriptions.data?.pages
			.flatMap((page) => page.profiles)
			.filter((profile) => !$removed.includes(profile.did));
	};

	const aside: ProfileItemAccessory = {
		render: (profile) => (
			<ActivitySubscriptionAction
				profile={profile}
				onUnsubscribe={() => setRemoved((prev) => prev.concat(profile.did))}
			/>
		),
	};

	const footer: ProfileItemAccessory = {
		render: (profile) => <p class="text-de text-muted-fg">{describeSubscription(profile)}</p>,
	};

	return (
		<div class="contents">
			<div class="flex h-13 shrink-0 items-center gap-2 border-b border-divider px-4">
				<button
					title="Return to previous screen"
					onClick={router.back}
					class={/* @once */ IconButton({ edge: 'left' })}
				>
					<ArrowLeftIcon />
				</button>

				<div class="flex min-w-0 grow flex-col gap-0.5">
					<h2 class="text-base font-bold leading-5">Activity subscriptions</h2>
					<p class="overflow-hidden text-ellipsis whitespace-nowrap text-xs text-muted-fg">
						@{getAccountHandle(uid)}
					</p>
				</div>
			</div>

			<div class="flex grow flex-col overflow-y-auto">
				<p class="p-4 text-de text-muted-fg">
					You get notifications for new posts from these accounts. To add one, press the bell on the profile
					of someone you follow.
				</p>

				<List
					data={profiles()}
					error={subscriptions.error}
					render={(profile) => (
						<VirtualContainer class="shrink-0" estimateHeight={88}>
							<ProfileItem small profile={profile} aside={aside} footer={footer} />
						</VirtualContainer>
					)}
					hasNextPage={subscriptions.hasNextPage}
					isFetchingNextPage={subscriptions.isFetching}
					onEndReached={() => subscriptions.fetchNextPage()}
					onRefresh={() => subscriptions.refetch()}
				/>
			</div>
		</div>
	);
};

export default ActivitySubscriptionsView;

const describeSubscription = (profile: SignalizedProfile): string => {
	if (!canSubscribeToActivity(profile)) {
		return `Paused, because you don't follow them or they limit who can subscribe`;
	}

	return ACTIVITY_SUBSCRIPTION_LABELS[getActivitySubscriptionLevel(profile)];
};
