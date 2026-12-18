import ExternalLinkIcon from 'lucide-solid/icons/external-link';
import TriangleExclamationPointIcon from 'lucide-solid/icons/triangle-exclamation-point';
import { type JSX, lazy } from 'solid-js';

import type { ResourceUri } from '@atcute/lexicons';

import type { SignalizedFeed } from '~/api/stores/feeds';
import { getRecordId } from '~/api/utils/misc';

import { openModal } from '~/com/globals/modals';

import { MenuItem, MenuItemIcon, MenuRoot } from '~/com/primitives/menu';

import { Flyout } from '~/com/components/Flyout';

const ReportDialog = lazy(() => import('~/com/components/dialogs/ReportDialog'));

export interface FeedOverflowActionProps {
	feed: SignalizedFeed;
	children: JSX.Element;
}

const FeedOverflowAction = (props: FeedOverflowActionProps) => {
	return (() => {
		const feed = props.feed;
		const creator = feed.creator;

		const isSameAuthor = creator.did === feed.uid;

		return (
			<Flyout button={props.children} placement="bottom-end">
				{({ close, menuProps }) => (
					<div {...menuProps} class={/* @once */ MenuRoot()}>
						<a
							href={`https://bsky.app/profile/${creator.did}/feed/${getRecordId(feed.uri)}`}
							target="_blank"
							onClick={close}
							class={/* @once */ MenuItem()}
						>
							<ExternalLinkIcon class={/* @once */ MenuItemIcon()} />
							<span>Open in Bluesky app</span>
						</a>

						{!isSameAuthor && (
							<button
								onClick={() => {
									close();

									openModal(() => (
										<ReportDialog
											uid={/* @once */ feed.uid}
											report={/* @once */ { type: 'feed', uri: feed.uri as ResourceUri, cid: feed.cid.value }}
										/>
									));
								}}
								class={/* @once */ MenuItem()}
							>
								<TriangleExclamationPointIcon class={/* @once */ MenuItemIcon()} />
								<span class="overflow-hidden text-ellipsis whitespace-nowrap">Report feed</span>
							</button>
						)}
					</div>
				)}
			</Flyout>
		);
	}) as unknown as JSX.Element;
};

export default FeedOverflowAction;
