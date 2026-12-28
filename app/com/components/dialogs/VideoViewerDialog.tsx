import { makeEventListener } from '@solid-primitives/event-listener';
import { nanoid } from 'nanoid/non-secure';
import { type JSX, Show, Suspense, createSignal, lazy, onMount } from 'solid-js';

import type { AppBskyEmbedVideo } from '@atcute/bluesky';

import { closeModal, useModalState } from '../../globals/modals';
import CircularProgress from '../CircularProgress';
import { videoRatio } from '../embeds/media/layout';
import { playerEvents } from '../embeds/players/player-events';

import { ViewerAltButton, ViewerCloseButton } from './viewer-parts';

const VideoPlayer = lazy(() => import('../embeds/players/VideoPlayer'));

export interface VideoViewerDialogProps {
	/** Expected to be static. A video uploaded to Bluesky, or another site's player. */
	video: { embed: AppBskyEmbedVideo.View } | { url: string; ratio: string };
}

/** Plays one video over the deck, as large as the window allows. */
const VideoViewerDialog = (props: VideoViewerDialogProps) => {
	const video = props.video;
	const isUpload = 'embed' in video;

	const ratio = isUpload ? videoRatio(video.embed.aspectRatio) : video.ratio;
	const alt = isUpload ? video.embed.alt : undefined;

	const { disableBackdropClose } = useModalState();
	const [displayAlt, setDisplayAlt] = createSignal(true);

	// Escape only leaves fullscreen while the player is in it
	makeEventListener(document, 'fullscreenchange', () => {
		disableBackdropClose.value = document.fullscreenElement !== null;
	});

	// A drag that starts on the seek bar or in the alt text can end outside of it,
	// which still counts as a click there. Only close if it started there too.
	let pressed: EventTarget | null = null;

	const closeIfOutside = (ev: MouseEvent) => {
		if (ev.target === ev.currentTarget && ev.target === pressed) {
			closeModal();
		}
	};

	return (
		<div
			onPointerDown={(ev) => (pressed = ev.target)}
			class="flex h-full w-full flex-col overflow-hidden bg-black/90"
		>
			<div onClick={closeIfOutside} class="flex h-13 shrink-0 items-center gap-2 px-2">
				<ViewerCloseButton />
				{alt && <ViewerAltButton shown={displayAlt()} onToggle={() => setDisplayAlt(!displayAlt())} />}
			</div>

			<div
				onClick={closeIfOutside}
				class="video-viewer-stage grid min-h-0 grow place-items-center px-6"
				classList={{ 'pb-6': !alt || !displayAlt() }}
			>
				<div class="video-viewer-box" style={{ '--r': ratio } as JSX.CSSProperties}>
					{isUpload ? (
						<Suspense
							fallback={
								<div class="grid h-full w-full place-items-center">
									<CircularProgress />
								</div>
							}
						>
							<VideoPlayer embed={/* @once */ video.embed} />
						</Suspense>
					) : (
						<FramePlayer url={/* @once */ video.url} />
					)}
				</div>
			</div>

			{/* Below the video and not over it, where the player's controls are */}
			<Show when={alt && displayAlt()}>
				<div onClick={closeIfOutside} class="grid shrink-0 place-items-center p-4">
					<div class="max-h-44 max-w-120 overflow-y-auto rounded-md bg-black/70 px-3 py-2 text-sm text-white">
						<p class="whitespace-pre-wrap break-words drop-shadow">{alt}</p>
					</div>
				</div>
			</Show>
		</div>
	);
};

export default VideoViewerDialog;

const FramePlayer = (props: { url: string }) => {
	// It starts by itself, and can't tell us when
	onMount(() => playerEvents.emit('playing', nanoid()));

	return <iframe src={/* @once */ props.url} allow="autoplay; fullscreen" class="h-full w-full" />;
};
