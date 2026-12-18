import { type JSX, Show, Suspense, createSignal, lazy } from 'solid-js';

import type { AppBskyEmbedVideo } from '@atcute/bluesky';

import CircularProgress from '~/com/components/CircularProgress';

import { videoRatios } from './layout';
import { PlayButton } from './parts';

const VideoPlayer = lazy(() => import('../players/VideoPlayer'));

export interface MediaVideoProps {
	/** Expected to be static */
	embed: AppBskyEmbedVideo.View;
}

/**
 * A video on a black box: its own shape when wide, a 16:9 box when compact.
 * The player loads on the first click.
 */
const MediaVideo = (props: MediaVideoProps) => {
	const embed = props.embed;
	const { wide, compact } = videoRatios(embed.aspectRatio);

	const [loaded, setLoaded] = createSignal(false);

	return (
		<div class="media-video" style={{ '--r-wide': wide, '--r-compact': compact } as JSX.CSSProperties}>
			<div class="media-box">
				<Show
					when={loaded()}
					fallback={
						<button
							title="Play video"
							aria-description={/* @once */ embed.alt}
							onClick={() => setLoaded(true)}
							class="relative block h-full w-full"
						>
							<img src={/* @once */ embed.thumbnail} alt="" class="media-video-poster" />
							<div class="absolute inset-0 grid place-items-center">
								<PlayButton />
							</div>
						</button>
					}
				>
					<Suspense
						fallback={
							<div class="grid h-full w-full place-items-center">
								<CircularProgress />
							</div>
						}
					>
						<VideoPlayer embed={embed} />
					</Suspense>
				</Show>
			</div>
		</div>
	);
};

export default MediaVideo;
