import { type JSX, lazy } from 'solid-js';

import { renderPeopleCount } from '~/api/display';
import type { StarterPack } from '~/api/queries/get-starter-pack';

import { openModal } from '~/com/globals/modals';

import { BoxedIconButton } from '~/com/primitives/boxed-icon-button';
import { Button } from '~/com/primitives/button';

import { LINK_PROFILE, Link } from '~/com/components/Link';
import LiveRing from '~/com/components/LiveRing';
import ProfileAvatar from '~/com/components/ProfileAvatar';
import RichTextRenderer from '~/com/components/RichTextRenderer';

import MoreHorizIcon from '~/com/icons/baseline-more-horiz';
import PeopleIcon from '~/com/icons/baseline-people';
import EditOutlinedIcon from '~/com/icons/outline-edit';

import { usePaneContext } from '../PaneContext';

import StarterPackOverflowAction from './actions/StarterPackOverflowAction';

const FollowStarterPackDialog = lazy(() => import('~/com/components/dialogs/FollowStarterPackDialog'));
const StarterPackEditorPaneDialog = lazy(() => import('../dialogs/StarterPackEditorPaneDialog'));

export interface StarterPackHeaderProps {
	pack: StarterPack;
}

const StarterPackHeader = (props: StarterPackHeaderProps) => {
	const { openModal: openPaneModal } = usePaneContext();

	return (() => {
		const pack = props.pack;
		const { creator, list, peopleCount } = pack;

		return (
			<div class="flex shrink-0 flex-col gap-4 p-4">
				<div class="flex gap-4">
					<div class="grid h-13 w-13 shrink-0 place-items-center rounded-md bg-accent text-white">
						<PeopleIcon class="text-3xl" />
					</div>

					<div class="flex min-w-0 grow flex-col">
						<p class="overflow-hidden text-ellipsis break-words text-lg font-bold">{pack.name}</p>

						<Link
							to={/* @once */ { type: LINK_PROFILE, actor: creator.did }}
							class="group mt-1 flex items-center"
						>
							<div class="relative mr-2 h-5 w-5 shrink-0 overflow-hidden rounded-full">
								<ProfileAvatar
									uid={creator.uid}
									did={creator.did}
									src={creator.avatar.value}
									labels={creator.labels.value}
									class="h-full w-full"
								/>
								<LiveRing uid={creator.uid} did={creator.did} status={creator.status.value} />
							</div>
							<span class="mr-1 overflow-hidden text-ellipsis whitespace-nowrap text-sm font-bold empty:hidden group-hover:underline">
								{creator.displayName.value}
							</span>
							<span class="overflow-hidden text-ellipsis whitespace-nowrap text-sm text-muted-fg">
								@{creator.handle.value}
							</span>
						</Link>
					</div>
				</div>

				<p class="whitespace-pre-wrap break-words text-sm empty:hidden">
					<RichTextRenderer text={pack.description ?? ''} facets={pack.descriptionFacets} />
				</p>

				{peopleCount !== undefined && <p class="text-sm text-muted-fg">{renderPeopleCount(peopleCount)}</p>}

				<div class="flex gap-2">
					<button
						disabled={!list}
						onClick={() => {
							if (list) {
								openModal(() => <FollowStarterPackDialog pack={{ ...pack, list }} />);
							}
						}}
						class={/* @once */ Button({ variant: 'primary' })}
					>
						Follow all
					</button>

					<div class="grow"></div>

					{creator.did === pack.uid && list && (
						<button
							title="Edit this starter pack"
							onClick={() => {
								openPaneModal(() => <StarterPackEditorPaneDialog uid={pack.uid} pack={pack} />);
							}}
							class={/* @once */ BoxedIconButton()}
						>
							<EditOutlinedIcon />
						</button>
					)}

					<StarterPackOverflowAction pack={pack}>
						<button title="Actions" class={/* @once */ BoxedIconButton()}>
							<MoreHorizIcon />
						</button>
					</StarterPackOverflowAction>
				</div>
			</div>
		);
	}) as unknown as JSX.Element;
};

export default StarterPackHeader;
