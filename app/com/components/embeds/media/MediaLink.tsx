import { type JSX, createEffect, createSignal, lazy } from 'solid-js';

import { safeUrlParse } from '~/api/richtext/renderer';

import { openModal } from '~/com/globals/modals';
import { getVideoPlayback } from '~/com/globals/shared';

import { type SnippetSource, SnippetType, detectSnippet, orderGifSources } from '~/com/lib/snippet';
import { linkOpensInViewer } from '~/com/lib/video-playback';

import BlobImage, { getBlobSrc } from '../../BlobImage';
import CircularProgress from '../../CircularProgress';
import type { EmbedLinkData } from '../EmbedLink';

import { gifRatio } from './layout';
import { Badge, Globe, PlayButton } from './parts';

const VideoViewerDialog = lazy(() => import('~/com/components/dialogs/VideoViewerDialog'));

export interface MediaLinkProps {
	/** Expected to be static */
	link: EmbedLinkData;
}

const hostOf = (uri: string) => {
	return safeUrlParse(uri)?.hostname.replace(/^www\./, '') ?? uri;
};

/**
 * An external link in a post: a link card, a player (YouTube and others) that
 * opens the viewer or swaps its image for the player on click, or a GIF (Tenor,
 * KLIPY).
 */
const MediaLink = (props: MediaLinkProps) => {
	return (() => {
		const link = props.link;
		const snippet = detectSnippet(link);

		if (snippet.t === SnippetType.BLUESKY_GIF) {
			const [failed, setFailed] = createSignal(false);

			const gif = (
				<MediaGif
					link={link}
					ratio={/* @once */ snippet.r}
					alt={/* @once */ snippet.d}
					sources={/* @once */ snippet.s}
					onFail={() => setFailed(true)}
				/>
			);

			// In an array so that only this function reruns, not the whole embed
			return [() => (failed() ? <LinkCard link={link} /> : gif)];
		}

		if (snippet.t === SnippetType.IFRAME) {
			return <LinkCard link={link} player={{ source: snippet.s, url: snippet.u, ratio: snippet.r }} />;
		}

		return <LinkCard link={link} />;
	}) as unknown as JSX.Element;
};

export default MediaLink;

interface LinkCardProps {
	link: EmbedLinkData;
	player?: { source: SnippetSource; url: string; ratio: string };
}

/**
 * Wide: full-width 1200:630 image, title, description and a domain footer.
 * Compact: 88px square thumbnail on the left, the domain under the text.
 */
const LinkCard = (props: LinkCardProps) => {
	const { link, player } = props;
	const thumb = link.thumb;
	const domain = hostOf(link.uri);

	const [playing, setPlaying] = createSignal(false);

	const body = (
		<>
			<div class="media-link-text">
				<p class="media-link-title">{/* @once */ link.title || link.uri}</p>
				{link.description && <p class="media-link-desc">{/* @once */ link.description}</p>}
				<p class="media-link-domain">
					<Globe />
					<span>{domain}</span>
				</p>
			</div>
			<div class="media-link-footer">
				<Globe />
				<span>{domain}</span>
			</div>
		</>
	);

	if (!player) {
		return (
			<a
				href={/* @once */ link.uri}
				target="_blank"
				rel="noopener noreferrer nofollow"
				class={`embed-card media-link` + (thumb ? ` has-thumb` : ``)}
			>
				{thumb && (
					<div class="media-link-thumb">
						<BlobImage src={thumb} alt="" />
					</div>
				)}
				<div class="media-link-body">{body}</div>
			</a>
		);
	}

	const play = () => {
		if (linkOpensInViewer(player.source, getVideoPlayback())) {
			openModal(() => <VideoViewerDialog video={/* @once */ { url: player.url, ratio: player.ratio }} />);
		} else {
			setPlaying(true);
		}
	};

	return (
		<div class="embed-card media-link has-thumb" classList={{ 'is-playing': playing() }}>
			{playing() ? (
				<div class="media-link-player" style={/* @once */ { 'aspect-ratio': player.ratio }}>
					<iframe src={/* @once */ player.url} allow="autoplay; fullscreen" class="h-full w-full" />
				</div>
			) : (
				<button title="Play" onClick={play} class="media-link-thumb">
					{thumb && <BlobImage src={thumb} alt="" />}
					<div class="absolute inset-0 grid place-items-center">
						<PlayButton />
					</div>
				</button>
			)}
			<a
				href={/* @once */ link.uri}
				target="_blank"
				rel="noopener noreferrer nofollow"
				class="media-link-body"
			>
				{body}
			</a>
		</div>
	);
};

interface MediaGifProps {
	link: EmbedLinkData;
	/** `"w/h"` from the snippet */
	ratio: string;
	/** The GIF's alt text */
	alt: string;
	sources: Parameters<typeof orderGifSources>[0];
	/** None of the sources can be played */
	onFail: () => void;
}

/**
 * A bare media box at the GIF's own shape on black. Paused, it shows a scrim,
 * a play button and a "GIF" badge.
 */
const MediaGif = (props: MediaGifProps) => {
	const sources = orderGifSources(props.sources, navigator.userAgent);

	const [playing, setPlaying] = createSignal(false);
	const [stalling, setStalling] = createSignal(false);

	let _stallTimeout: number | undefined;

	return (
		<div class="media-gif" style={{ '--r': gifRatio(props.ratio) } as JSX.CSSProperties}>
			<div class="media-box">
				<video
					tabindex={-1}
					ref={(node) => {
						// The attribute isn't applied to videos cloned from a template
						node.muted = true;

						createEffect(() => {
							if (playing()) {
								// Rejects if paused before it starts, or if no source loads. The
								// error events below handle the latter.
								node.play().catch(() => {});
							} else if (!node.paused) {
								node.pause();
								node.currentTime = 0;
							}
						});
					}}
					loop
					playsinline
					preload="none"
					poster={/* @once */ getBlobSrc(props.link.thumb)}
					onError={() => props.onFail()}
					onWaiting={() => {
						clearTimeout(_stallTimeout);
						_stallTimeout = setTimeout(() => setStalling(true), 50);
					}}
					onPlaying={() => {
						clearTimeout(_stallTimeout);
						setStalling(false);
					}}
				>
					{/* Tried in order, so the last one failing means none are playable */}
					{sources.map((source, index) => (
						<source
							src={/* @once */ source.u}
							type={/* @once */ source.t}
							onError={() => {
								if (index === sources.length - 1) {
									props.onFail();
								}
							}}
						/>
					))}
				</video>

				<div hidden={playing() && !stalling()} class="media-scrim"></div>

				<button
					title={!playing() ? 'Play GIF' : 'Pause GIF'}
					aria-description={/* @once */ props.alt}
					onClick={() => setPlaying(!playing())}
					class="absolute inset-0 grid place-items-center rounded-[12px] outline-2 -outline-offset-2 outline-white focus-visible:outline"
				>
					{!playing() ? <PlayButton /> : stalling() ? <CircularProgress size={32} /> : null}
				</button>

				{!playing() && <Badge label="GIF" left />}
			</div>
		</div>
	);
};
