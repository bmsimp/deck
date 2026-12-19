import CheckCheckIcon from 'lucide-solid/icons/check-check';
import SettingsIcon from 'lucide-solid/icons/settings';
import { type JSX, createSignal, lazy } from 'solid-js';

import { createInfiniteQuery, createMutation, useQueryClient } from '@mary/solid-query';

import { updateNotificationsSeen } from '~/api/mutations/update-notifications-seen';
import {
	filterNotificationSlices,
	getNotifications,
	getNotificationsKey,
} from '~/api/queries/get-notifications';
import { keepItemsQueryOptions, resetInfiniteData } from '~/api/utils/query';

import { IconButton } from '~/com/primitives/icon-button';

import List from '~/com/components/List';
import Notification from '~/com/components/items/Notification';
import { createNotificationsAutoLoad } from '~/com/components/lists/auto-load';

import type { NotificationsPaneConfig } from '../../../globals/panes';
import Pane from '../Pane';
import PaneAside from '../PaneAside';
import PaneBody from '../PaneBody';
import { usePaneContext } from '../PaneContext';

const GenericPaneSettings = lazy(() => import('../settings/GenericPaneSettings'));
const NotificationsPaneSettings = lazy(() => import('../settings/NotificationsPaneSettings'));

const NotificationsPane = () => {
	const [isSettingsOpen, setIsSettingsOpen] = createSignal(false);

	const { pane } = usePaneContext<NotificationsPaneConfig>();
	let bodyEl: HTMLElement;

	const queryClient = useQueryClient();

	const notifications = createInfiniteQuery(() => {
		return {
			queryKey: getNotificationsKey(pane.uid),
			queryFn: getNotifications,
			...keepItemsQueryOptions,
			initialPageParam: undefined,
			getNextPageParam: (last) => last.cursor,
		};
	});

	let listEl: HTMLElement | undefined;

	createNotificationsAutoLoad({
		queryClient,
		uid: () => pane.uid,
		container: () => listEl,
	});

	const refetchNotifications = () => {
		resetInfiniteData(queryClient, getNotificationsKey(pane.uid));
		notifications.refetch();
	};

	const read = createMutation(() => {
		return {
			mutationKey: ['updateNotificationsSeen', pane.uid],
			async mutationFn() {
				const date = notifications.data?.pages[0].date;

				if (!date) {
					return;
				}

				// AppView v2 changed the unread logic slightly, it's no longer <=seenAt
				// but rather <seenAt, so we'll set the seenAt to +1
				const seen = new Date(date);
				seen.setMilliseconds(seen.getMilliseconds() + 1);

				await updateNotificationsSeen(pane.uid, seen);
			},
			onMutate() {
				bodyEl.scrollTo({ top: 0, behavior: 'auto' });
			},
			onSuccess() {
				refetchNotifications();
			},
		};
	});

	return [
		<Pane
			title="Notifications"
			actions={
				<>
					<button
						title="Mark notifications as read"
						onClick={() => read.mutate()}
						disabled={
							read.isPending ||
							notifications.isLoading ||
							notifications.isRefetching ||
							!notifications.data?.pages[0].date
						}
						class={/* @once */ IconButton({ color: 'muted' })}
					>
						<CheckCheckIcon />
					</button>

					<button
						title="Column settings"
						onClick={() => setIsSettingsOpen(!isSettingsOpen())}
						class={/* @once */ IconButton({ edge: 'right', color: 'muted' })}
					>
						<SettingsIcon />
					</button>
				</>
			}
		>
			<PaneBody ref={(node) => (bodyEl = node)}>
				<List
					ref={(node) => (listEl = node)}
					data={(() => {
						const mask = pane.mask;

						const slices = notifications.data?.pages.flatMap((page) => page.slices);
						return slices && filterNotificationSlices(slices, mask);
					})()}
					error={notifications.error}
					render={(slice) => {
						return <Notification uid={pane.uid} data={slice} />;
					}}
					fallback={
						<div class="border-b border-divider p-4">
							<p class="text-center text-sm text-muted-fg">Nothing here but crickets...</p>
						</div>
					}
					manualScroll={pane.mask !== 0}
					hasNextPage={notifications.hasNextPage}
					isFetchingNextPage={notifications.isFetchingNextPage || notifications.isLoading}
					isRefreshing={notifications.isRefetching}
					onEndReached={() => notifications.fetchNextPage()}
					onRefresh={refetchNotifications}
				/>
			</PaneBody>
		</Pane>,

		() => {
			if (isSettingsOpen()) {
				return (
					<PaneAside onClose={() => setIsSettingsOpen(false)}>
						<NotificationsPaneSettings />
						<GenericPaneSettings />
					</PaneAside>
				);
			}
		},
	] as unknown as JSX.Element;
};

export default NotificationsPane;
