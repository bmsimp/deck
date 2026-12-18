import { type JSX, lazy } from 'solid-js';

import type { SignalizedList } from '~/api/stores/lists';
import { getRecordId } from '~/api/utils/misc';

import { openModal } from '~/com/globals/modals';

import { MenuItem, MenuItemIcon, MenuRoot } from '~/com/primitives/menu';

import { Flyout } from '~/com/components/Flyout';

import CopyAllIcon from '~/com/icons/baseline-copy-all';
import LaunchIcon from '~/com/icons/baseline-launch';
import PeopleIcon from '~/com/icons/baseline-people';
import CleaningServicesOutlinedIcon from '~/com/icons/outline-cleaning-services';
import ReportProblemOutlinedIcon from '~/com/icons/outline-report-problem';

import { usePaneContext } from '../../PaneContext';

const CloneListMembersDialog = lazy(() => import('~/com/components/dialogs/lists/CloneListMembersDialog'));
const PruneListOrphanDialog = lazy(() => import('~/com/components/dialogs/lists/PruneListOrphanDialog'));
const ReportDialog = lazy(() => import('~/com/components/dialogs/ReportDialog'));

const StarterPackEditorPaneDialog = lazy(() => import('../../dialogs/StarterPackEditorPaneDialog'));

export interface FeedOverflowActionProps {
	list: SignalizedList;
	children: JSX.Element;
}

const ListOverflowAction = (props: FeedOverflowActionProps) => {
	const { openModal: openPaneModal } = usePaneContext();

	return (() => {
		const list = props.list;
		const creator = list.creator;

		const isOwner = list.uid === creator.did;

		return (
			<Flyout button={props.children} placement="bottom-end">
				{({ close, menuProps }) => (
					<div {...menuProps} class={/* @once */ MenuRoot()}>
						<a
							href={`https://bsky.app/profile/${creator.did}/lists/${getRecordId(list.uri)}`}
							target="_blank"
							onClick={close}
							class={/* @once */ MenuItem()}
						>
							<LaunchIcon class={/* @once */ MenuItemIcon()} />
							<span>Open in Bluesky app</span>
						</a>

						<button
							onClick={() => {
								close();
								openModal(() => <CloneListMembersDialog list={list} />);
							}}
							class={/* @once */ MenuItem()}
						>
							<CopyAllIcon class={/* @once */ MenuItemIcon()} />
							<span>Copy list members</span>
						</button>

						{list.purpose.value === 'app.bsky.graph.defs#curatelist' && (
							<button
								onClick={() => {
									close();
									// The pack belongs to the account the list is seen from
									openPaneModal(() => <StarterPackEditorPaneDialog uid={list.uid} list={list} />);
								}}
								class={/* @once */ MenuItem()}
							>
								<PeopleIcon class={/* @once */ MenuItemIcon()} />
								<span>Create starter pack from this list</span>
							</button>
						)}

						{isOwner ? (
							<button
								onClick={() => {
									close();
									openModal(() => <PruneListOrphanDialog list={list} />);
								}}
								class={/* @once */ MenuItem()}
							>
								<CleaningServicesOutlinedIcon class={/* @once */ MenuItemIcon()} />
								<span>Prune orphan members</span>
							</button>
						) : (
							<button
								onClick={() => {
									close();

									openModal(() => (
										<ReportDialog
											uid={/* @once */ list.uid}
											report={/* @once */ { type: 'list', uri: list.uri, cid: list.cid.value }}
										/>
									));
								}}
								class={/* @once */ MenuItem()}
							>
								<ReportProblemOutlinedIcon class={/* @once */ MenuItemIcon()} />
								<span class="overflow-hidden text-ellipsis whitespace-nowrap">Report list</span>
							</button>
						)}
					</div>
				)}
			</Flyout>
		);
	}) as unknown as JSX.Element;
};

export default ListOverflowAction;
