import type { JSX } from 'solid-js';

import { type LiveStatusProps, createLiveStream } from '../lib/live-stream';

export interface LiveRingProps extends LiveStatusProps {
	/** Also say "LIVE", for pictures that are big enough to fit it */
	label?: boolean;
}

/**
 * Red ring around the picture of someone who is live. Put it after the picture,
 * in a round container that's `relative` and hides its overflow.
 */
const LiveRing = (props: LiveRingProps) => {
	const stream = createLiveStream(props);

	return (() => {
		if (stream() === null) {
			return;
		}

		return (
			<div
				role="img"
				aria-label="Live now"
				title="Live now"
				class="absolute inset-0 flex flex-col justify-end overflow-hidden rounded-full border-2 border-red-600"
			>
				{props.label && (
					<span
						aria-hidden="true"
						class="bg-red-600 text-center text-[0.5rem] font-bold leading-[0.625rem] text-white"
					>
						LIVE
					</span>
				)}
			</div>
		);
	}) as unknown as JSX.Element;
};

export default LiveRing;
