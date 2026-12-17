import { lazy } from 'solid-js';

import type { Did } from '@atcute/lexicons';
import { createInfiniteQuery, createQuery } from '@mary/solid-query';

import { multiagent } from '~/api/globals/agent';
import { getProfile, getProfileKey } from '~/api/queries/get-profile';
import { getProfileStarterPacks, getProfileStarterPacksKey } from '~/api/queries/get-profile-starter-packs';

import { Button } from '~/com/primitives/button';

import List from '~/com/components/List';
import { VirtualContainer } from '~/com/components/VirtualContainer';
import StarterPackItem from '~/com/components/items/StarterPackItem';

import { usePaneContext } from '../PaneContext';
import PaneDialog from '../PaneDialog';
import PaneDialogHeader from '../PaneDialogHeader';

const StarterPackEditorPaneDialog = lazy(() => import('./StarterPackEditorPaneDialog'));

export interface ProfileStarterPacksPaneDialogProps {
	/** Expected to be static */
	actor: Did;
}

const ProfileStarterPacksPaneDialog = (props: ProfileStarterPacksPaneDialogProps) => {
	const { actor } = props;

	const { pane, openModal } = usePaneContext();

	// A new pack belongs to the account whose packs these are
	const isSignedIn = () => multiagent.accounts.some((account) => account.did === actor);

	const profile = createQuery(() => {
		// @todo: shouldn't be necessary to put initialData for this one I think?
		return {
			queryKey: getProfileKey(pane.uid, actor),
			queryFn: getProfile,
		};
	});

	const packs = createInfiniteQuery(() => {
		return {
			queryKey: getProfileStarterPacksKey(pane.uid, actor),
			queryFn: getProfileStarterPacks,
			initialPageParam: undefined,
			getNextPageParam: (last) => last.cursor,
		};
	});

	return (
		<PaneDialog>
			<PaneDialogHeader
				title={`Starter packs`}
				subtitle={(() => {
					const $subject = profile.data;

					if ($subject) {
						return `@${$subject.handle.value}`;
					}
				})()}
			>
				{isSignedIn() && (
					<button
						title="Create starter pack"
						onClick={() => openModal(() => <StarterPackEditorPaneDialog uid={actor} />)}
						class={/* @once */ Button({ variant: 'primary', size: 'xs' })}
					>
						Create
					</button>
				)}
			</PaneDialogHeader>

			<div class="flex min-h-0 grow flex-col overflow-y-auto">
				<List
					data={packs.data?.pages.flatMap((page) => page.starterPacks)}
					error={packs.error}
					render={(pack) => {
						return (
							<VirtualContainer estimateHeight={96}>
								<StarterPackItem pack={pack} />
							</VirtualContainer>
						);
					}}
					hasNextPage={packs.hasNextPage}
					isFetchingNextPage={packs.isFetching}
					onEndReached={() => packs.fetchNextPage()}
				/>
			</div>
		</PaneDialog>
	);
};

export default ProfileStarterPacksPaneDialog;
