import type { Did } from '@atcute/lexicons';
import { createInfiniteQuery, createQuery } from '@mary/solid-query';

import { getProfile, getProfileKey } from '~/api/queries/get-profile';
import { getProfileStarterPacks, getProfileStarterPacksKey } from '~/api/queries/get-profile-starter-packs';

import List from '~/com/components/List';
import { VirtualContainer } from '~/com/components/VirtualContainer';
import StarterPackItem from '~/com/components/items/StarterPackItem';

import { usePaneContext } from '../PaneContext';
import PaneDialog from '../PaneDialog';
import PaneDialogHeader from '../PaneDialogHeader';

export interface ProfileStarterPacksPaneDialogProps {
	/** Expected to be static */
	actor: Did;
}

const ProfileStarterPacksPaneDialog = (props: ProfileStarterPacksPaneDialogProps) => {
	const { actor } = props;

	const { pane } = usePaneContext();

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
			/>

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
