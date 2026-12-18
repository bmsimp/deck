import type { JSX } from 'solid-js';

import type { AppBskyFeedDefs } from '@atcute/bluesky';

import { getRecordId } from '~/api/utils/misc';

import DefaultFeedAvatar from '../../assets/default-feed-avatar.svg?url';
import { LINK_FEED, Link } from '../Link';

import { recordLink } from './record-parts';

type EmbeddedFeed = AppBskyFeedDefs.GeneratorView;

export interface EmbedFeedProps {
	feed: EmbeddedFeed;
}

/** A feed on the shared card: avatar, name and "Feed by @handle" in one row */
export const EmbedFeedContent = (props: EmbedFeedProps) => {
	return (() => {
		const feed = props.feed;
		const creator = feed.creator;

		return (
			<div class="embed-card record-row">
				<img src={/* @once */ feed.avatar || DefaultFeedAvatar} alt="" class="record-row-avatar" />

				<div class="record-row-text">
					<p class="record-row-title">{/* @once */ feed.displayName}</p>
					<p class="record-byline">{/* @once */ `Feed by @${creator.handle}`}</p>
				</div>
			</div>
		);
	}) as unknown as JSX.Element;
};

const EmbedFeed = (props: EmbedFeedProps) => {
	return (() => {
		const feed = props.feed;
		const creator = feed.creator;

		return (
			<Link to={{ type: LINK_FEED, actor: creator.did, rkey: getRecordId(feed.uri) }} class={recordLink}>
				{/* @once */ EmbedFeedContent(props)}
			</Link>
		);
	}) as unknown as JSX.Element;
};

export default EmbedFeed;
