import { onMount } from 'solid-js';

import { FetchState } from '~/desktop/lib/messages/channel-listing';

import { IconButton } from '~/com/primitives/icon-button';

import List from '~/com/components/List';

import ArrowLeftIcon from '~/com/icons/baseline-arrow-left';

import ChannelItem from '../components/ChannelItem';
import FirehoseIndicator from '../components/FirehoseStatus';
import { useChatPane } from '../contexts/chat';
import { ViewKind, type ViewParams } from '../contexts/router';

const RequestsView = ({}: ViewParams<ViewKind.REQUESTS>) => {
	const { requests, router } = useChatPane();

	onMount(requests.mount);

	return (
		<>
			<div class="flex h-13 shrink-0 items-center gap-2 border-b border-divider px-4">
				<button
					title="Return to previous screen"
					onClick={router.back}
					class={/* @once */ IconButton({ edge: 'left' })}
				>
					<ArrowLeftIcon />
				</button>

				<p class="grow overflow-hidden text-ellipsis whitespace-nowrap text-base font-bold leading-5">
					Requests
				</p>
			</div>

			<FirehoseIndicator />

			<div class="flex min-h-0 grow flex-col overflow-y-auto">
				<List
					data={requests.channels()}
					error={requests.failed()?.error}
					render={(convo) => (
						<ChannelItem item={convo} onClick={() => router.to({ kind: ViewKind.CHANNEL, id: convo.id })} />
					)}
					hasNextPage={requests.cursor() != null}
					hasNewData={requests.hasNew()}
					isFetchingNextPage={(() => {
						const fetching = requests.fetching();
						return fetching === FetchState.DOWNWARDS || fetching === FetchState.INITIAL;
					})()}
					isRefreshing={requests.fetching() === FetchState.REFRESH}
					onEndReached={requests.doLoadDownwards}
					onRefresh={requests.doRefresh}
				/>
			</div>
		</>
	);
};

export default RequestsView;
