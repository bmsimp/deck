import type { JSX } from 'solid-js';

import type { SignalizedProfile } from '~/api/stores/profiles';

import { createLiveStream } from '../../../lib/live-stream';
import EmbedLink from '../../embeds/EmbedLink';

export interface LiveStreamCardProps {
	/** Expected to be static */
	profile: SignalizedProfile;
}

/** Links to the stream of someone who is live. */
const LiveStreamCard = (props: LiveStreamCardProps) => {
	const profile = props.profile;

	const stream = createLiveStream({
		uid: profile.uid,
		did: profile.did,
		get status() {
			return profile.status.value;
		},
	});

	return (() => {
		const link = stream();
		if (link === null) {
			return;
		}

		return (
			<div class="flex flex-col gap-2">
				<p class="flex items-center gap-2 text-sm font-medium">
					<span class="rounded bg-red-600 px-1 text-xs font-bold text-white">LIVE</span>
					<span>Streaming now</span>
				</p>
				<EmbedLink link={link} interactive />
			</div>
		);
	}) as unknown as JSX.Element;
};

export default LiveStreamCard;
