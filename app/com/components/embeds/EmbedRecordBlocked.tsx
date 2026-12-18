import BanIcon from 'lucide-solid/icons/ban';
import { type JSX } from 'solid-js';

import type { AppBskyEmbedRecord, AppBskyFeedDefs } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';

import { getRecordId, getRepoId } from '~/api/utils/misc';

import { LINK_POST, Link } from '../Link';

import { blockedLabel } from './record-labels';
import { RecordPlaceholder } from './record-parts';

type EmbeddedBlockedRecord = AppBskyEmbedRecord.ViewBlocked | AppBskyFeedDefs.BlockedPost;

export interface EmbedRecordBlockedProps {
	record: EmbeddedBlockedRecord;
}

/** A post hidden by a block. If you're the one blocking, "View" opens it anyway. */
const EmbedRecordBlocked = (props: EmbedRecordBlockedProps) => {
	const render = () => {
		const record = props.record;
		const viewer = record.author.viewer;

		return (
			<RecordPlaceholder
				icon={BanIcon}
				label={blockedLabel(viewer)}
				action={
					viewer?.blocking && (
						<Link
							to={
								/* @once */ {
									type: LINK_POST,
									actor: getRepoId(record.uri) as Did,
									rkey: getRecordId(record.uri),
								}
							}
							class="record-placeholder-view"
						>
							View
						</Link>
					)
				}
			/>
		);
	};

	return render as unknown as JSX.Element;
};

export default EmbedRecordBlocked;
