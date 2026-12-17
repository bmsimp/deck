import { type Accessor, createMemo } from 'solid-js';

import type { AppBskyActorDefs, AppBskyEmbedExternal } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';

import { getLiveStream } from '~/api/utils/live-status';

import { EQUALS_DEQUAL } from '~/utils/dequal';

import { watchMinute } from '../components/TimeAgo';
import { getModerationOptions } from '../globals/shared';

export interface LiveStatusProps {
	/** Account that loaded this profile */
	uid: Did;
	did: Did;
	status: AppBskyActorDefs.StatusView | undefined;
}

/** The stream someone is live on, until their status expires. */
export const createLiveStream = (
	props: LiveStatusProps,
): Accessor<AppBskyEmbedExternal.ViewExternal | null> => {
	return createMemo(
		() => {
			const status = props.status;
			if (!status) {
				return null;
			}

			watchMinute();
			return getLiveStream(status, props.did, getModerationOptions(props.uid));
		},
		null,
		EQUALS_DEQUAL,
	);
};
