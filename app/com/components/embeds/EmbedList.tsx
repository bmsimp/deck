import type { JSX } from 'solid-js';

import type { AppBskyGraphDefs } from '@atcute/bluesky';

import { renderListPurpose } from '~/api/display';
import { getRecordId } from '~/api/utils/misc';

import DefaultListAvatar from '../../assets/default-list-avatar.svg?url';
import { LINK_LIST, Link } from '../Link';

import { listByline } from './record-labels';
import { recordLink } from './record-parts';

type ListView = AppBskyGraphDefs.ListView;
type ListViewBasic = AppBskyGraphDefs.ListViewBasic;

export interface EmbedListProps {
	list: ListView;
}

export interface EmbedListContentProps {
	list: ListView | ListViewBasic;
}

/** A list on the shared card, as the feed card. The byline names its purpose. */
export const EmbedListContent = (props: EmbedListContentProps) => {
	return (() => {
		const list = props.list;
		const handle = 'creator' in list ? list.creator.handle : undefined;

		return (
			<div class="embed-card record-row">
				<img src={/* @once */ list.avatar || DefaultListAvatar} alt="" class="record-row-avatar" />

				<div class="record-row-text">
					<p class="record-row-title">{/* @once */ list.name}</p>
					{handle !== undefined ? (
						<>
							<p class="record-byline record-wide-only">
								{/* @once */ listByline(list.purpose, handle, 'wide')}
							</p>
							<p class="record-byline record-compact-only">
								{/* @once */ listByline(list.purpose, handle, 'compact')}
							</p>
						</>
					) : (
						<p class="record-byline">{/* @once */ renderListPurpose(list.purpose)}</p>
					)}
				</div>
			</div>
		);
	}) as unknown as JSX.Element;
};

const EmbedList = (props: EmbedListProps) => {
	return (() => {
		const list = props.list;
		const creator = list.creator;

		return (
			<Link to={{ type: LINK_LIST, actor: creator.did, rkey: getRecordId(list.uri) }} class={recordLink}>
				{/* @once */ EmbedListContent(props)}
			</Link>
		);
	}) as unknown as JSX.Element;
};

export default EmbedList;
