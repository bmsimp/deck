import { For, Match, Show, Switch } from 'solid-js';

import type { Did } from '@atcute/lexicons';
import { createInfiniteQuery, createQuery } from '@mary/solid-query';

import { getListMembers, getListMembersKey } from '~/api/queries/get-list-members';
import { getStarterPack, getStarterPackKey } from '~/api/queries/get-starter-pack';

import { IconButton } from '~/com/primitives/icon-button';

import CircularProgress from '~/com/components/CircularProgress';
import { LINK_PROFILE, useLinking } from '~/com/components/Link';
import List from '~/com/components/List';
import { VirtualContainer } from '~/com/components/VirtualContainer';
import FeedItem from '~/com/components/items/FeedItem';
import ProfileItem, { ProfileFollowAccessory } from '~/com/components/items/ProfileItem';
import GenericErrorView from '~/com/components/views/GenericErrorView';

import TableColumnRightAddIcon from '~/com/icons/baseline-table-column-right-add';

import { type CustomListPaneConfig, PANE_TYPE_LIST } from '../../../globals/panes';
import { addPane } from '../../../globals/settings';
import { usePaneContext, usePaneModalState } from '../PaneContext';
import PaneDialog from '../PaneDialog';
import PaneDialogHeader from '../PaneDialogHeader';
import StarterPackHeader from '../partials/StarterPackHeader';

export interface StarterPackPaneDialogProps {
	/** Expected to be static */
	actor: Did;
	/** Expected to be static */
	rkey: string;
}

const StarterPackPaneDialog = (props: StarterPackPaneDialogProps) => {
	const { actor, rkey } = props;

	const { deck, pane, index } = usePaneContext();
	const modal = usePaneModalState();

	const uri = `at://${actor}/app.bsky.graph.starterpack/${rkey}`;

	const pack = createQuery(() => {
		return {
			queryKey: getStarterPackKey(pane.uid, uri),
			queryFn: getStarterPack,
		};
	});

	return (
		<PaneDialog>
			<PaneDialogHeader title={pack.data?.name ?? `Starter pack`}>
				<Show when={pack.data} keyed>
					{({ name, list }) => (
						<button
							title="Add as column"
							disabled={!list}
							onClick={() => {
								if (!list) {
									return;
								}

								addPane<CustomListPaneConfig>(
									deck,
									{
										type: PANE_TYPE_LIST,
										uid: pane.uid,
										list: {
											name: name,
											uri: list,
										},
										showReplies: true,
										showQuotes: true,
										infoVisible: true,
									},
									index() + 1,
								);

								modal.close();
							}}
							class={/* @once */ IconButton({ edge: 'right' })}
						>
							<TableColumnRightAddIcon />
						</button>
					)}
				</Show>
			</PaneDialogHeader>

			<div class="flex min-h-0 grow flex-col overflow-y-auto">
				<Switch>
					<Match when={pack.data}>
						{(data) => (
							<>
								<StarterPackHeader pack={data()} />

								<Show when={data().feeds.length > 0}>
									<SectionTitle title="Feeds" />
									<For each={data().feeds}>{(feed) => <FeedItem feed={feed} />}</For>
								</Show>

								<SectionTitle title="People" />
								<Show
									when={data().list}
									keyed
									fallback={
										<p class="p-4 text-sm text-muted-fg">The people in this starter pack aren't available.</p>
									}
								>
									{(list) => <StarterPackPeople uid={pane.uid} list={list} />}
								</Show>
							</>
						)}
					</Match>

					<Match when={pack.error}>
						{(error) => <GenericErrorView error={error()} onRetry={() => pack.refetch()} />}
					</Match>

					<Match when>
						<div class="grid h-13 place-items-center">
							<CircularProgress />
						</div>
					</Match>
				</Switch>
			</div>
		</PaneDialog>
	);
};

export default StarterPackPaneDialog;

const SectionTitle = (props: { title: string }) => (
	<h2 class="shrink-0 border-t border-divider px-4 pb-1 pt-4 text-sm font-bold">{props.title}</h2>
);

/** All of the props are expected to be static */
const StarterPackPeople = ({ uid, list }: { uid: Did; list: string }) => {
	const linking = useLinking();

	const members = createInfiniteQuery(() => {
		return {
			queryKey: getListMembersKey(uid, list),
			queryFn: getListMembers,
			initialPageParam: undefined,
			getNextPageParam: (last) => last.cursor,
		};
	});

	return (
		<List
			data={members.data?.pages.flatMap((page) => page.members)}
			error={members.error}
			render={({ profile }) => (
				<VirtualContainer estimateHeight={88}>
					<ProfileItem
						profile={profile}
						aside={ProfileFollowAccessory}
						onClick={() => linking.navigate({ type: LINK_PROFILE, actor: profile.did })}
					/>
				</VirtualContainer>
			)}
			hasNextPage={members.hasNextPage}
			isFetchingNextPage={members.isFetching}
			onEndReached={() => members.fetchNextPage()}
			onRefresh={() => members.refetch()}
		/>
	);
};
