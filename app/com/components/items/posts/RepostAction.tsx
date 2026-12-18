import QuoteIcon from 'lucide-solid/icons/quote';
import Repeat2Icon from 'lucide-solid/icons/repeat-2';
import type { JSX } from 'solid-js';

import type { ComAtprotoRepoStrongRef } from '@atcute/atproto';

import { updatePostRepost } from '~/api/mutations/repost-post';
import type { SignalizedPost } from '~/api/stores/posts';
import { getRecordId } from '~/api/utils/misc';

import { MenuItem, MenuItemIcon, MenuRoot } from '../../../primitives/menu';
import { Flyout } from '../../Flyout';
import { LINK_QUOTE, useLinking } from '../../Link';

export interface RepostActionProps {
	post: SignalizedPost;
	children: JSX.Element;
	/** Repost the post was seen through, set as the repost record's `via` */
	via?: ComAtprotoRepoStrongRef.Main;
}

const RepostAction = (props: RepostActionProps) => {
	const linking = useLinking();

	return (() => {
		const post = props.post;

		if (import.meta.env.VITE_MODE === 'desktop') {
			return (
				<Flyout button={props.children} placement="bottom">
					{({ close, menuProps }) => (
						<div {...menuProps} class={/* @once */ MenuRoot()}>
							<button
								onClick={() => {
									close();
									updatePostRepost(post, !post.viewer.repost.value, props.via);
								}}
								class={/* @once */ MenuItem()}
							>
								<Repeat2Icon class={/* @once */ MenuItemIcon()} />
								<span>{post.viewer.repost.value ? 'Undo repost' : 'Repost'}</span>
							</button>

							<button
								disabled={post.viewer.embeddingDisabled.value}
								onClick={() => {
									close();
									linking.navigate({ type: LINK_QUOTE, actor: post.author.did, rkey: getRecordId(post.uri) });
								}}
								class={/* @once */ MenuItem()}
							>
								<QuoteIcon class={/* @once */ MenuItemIcon()} />
								<span>
									{!post.viewer.embeddingDisabled.value ? `Quote this post` : `Author doesn't allow quotes`}
								</span>
							</button>
						</div>
					)}
				</Flyout>
			);
		}

		return props.children;
	}) as unknown as JSX.Element;
};

export default RepostAction;
