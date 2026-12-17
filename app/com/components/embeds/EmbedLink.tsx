import { type JSX, createEffect, createSignal } from 'solid-js';

import type { AppBskyEmbedExternal } from '@atcute/bluesky';

import { type GifSource, type Snippet, SnippetType, detectSnippet } from '~/com/lib/snippet';

import PlayIcon from '../../icons/baseline-play';
import { Interactive } from '../../primitives/interactive';
import BlobImage, { getBlobSrc } from '../BlobImage';
import CircularProgress from '../CircularProgress';

type EmbeddedLink = AppBskyEmbedExternal.ViewExternal;

export interface EmbedLinkData extends Omit<EmbeddedLink, 'thumb'> {
	thumb?: Blob | string;
	_s?: Snippet;
}

export interface EmbedLinkProps {
	link: EmbedLinkData;
	interactive?: boolean;
}

// Safari stops looping WebM videos early, so it gets MP4 first. Every browser on
// iOS is WebKit, and their user agents match this too.
const IS_SAFARI = /^(?!.*(?:chrome|chromium|android)).*safari/i.test(navigator.userAgent);

const orderGifSources = (sources: GifSource[]): GifSource[] => {
	return IS_SAFARI ? [...sources].reverse() : sources;
};

const EmbedLink = (props: EmbedLinkProps) => {
	return (() => {
		const interactive = props.interactive;
		const link = props.link;

		const thumb = link.thumb;

		const snippet = detectSnippet(link);
		const t = snippet.t;

		if (t === SnippetType.IFRAME && interactive) {
			const [show, setShow] = createSignal(false);

			return [
				() => {
					if (show()) {
						return (
							<div
								class="overflow-hidden rounded-md border border-divider"
								style={/* @once */ { 'aspect-ratio': snippet.r }}
							>
								<iframe src={/* @once */ snippet.u} allow="autoplay; fullscreen" class="h-full w-full" />
							</div>
						);
					}

					return (
						<div class="flex overflow-hidden rounded-md border border-divider">
							<button
								onClick={() => setShow(true)}
								class="relative aspect-square w-[86px] shrink-0 border-r border-divider"
							>
								{thumb && <BlobImage src={thumb} class="h-full w-full object-cover" />}

								<div class="absolute inset-0 grid place-items-center">
									<div class="grid h-9 w-9 place-items-center rounded-full border-2 border-white bg-accent">
										<PlayIcon class="text-2xl" />
									</div>
								</div>
							</button>

							<a
								href={/* @once */ link.uri}
								rel="noopener noreferrer nofollow"
								target="_blank"
								class={
									/* @once */ Interactive({
										variant: 'muted',
										class: 'flex min-w-0 grow flex-col justify-center gap-0.5 p-3 text-sm',
									})
								}
							>
								<p class="overflow-hidden text-ellipsis text-muted-fg empty:hidden">
									{/* @once */ snippet.d}
								</p>
								<p class="line-clamp-2 break-words empty:hidden">{/* @once */ link.title}</p>
							</a>
						</div>
					);
				},
			];
		}

		const renderCard = () => {
			// For GIFs, `d` is the alt text
			const domain = t === SnippetType.BLUESKY_GIF ? new URL(link.uri).host : snippet.d;

			const content = (
				<div class="flex overflow-hidden rounded-md border border-divider">
					{thumb && (
						<BlobImage
							src={thumb}
							class="aspect-square w-[86px] shrink-0 border-r border-divider object-cover"
						/>
					)}

					<div class="flex min-w-0 flex-col justify-center gap-0.5 p-3 text-sm">
						<p class="overflow-hidden text-ellipsis text-muted-fg empty:hidden">{/* @once */ domain}</p>
						<p class="line-clamp-2 break-words empty:hidden">{/* @once */ link.title}</p>
					</div>
				</div>
			);

			if (interactive) {
				return (
					<a
						href={/* @once */ link.uri}
						rel="noopener noreferrer nofollow"
						target="_blank"
						class={/* @once */ Interactive({ variant: 'muted', class: `w-full rounded-md` })}
					>
						{content}
					</a>
				);
			}

			return content;
		};

		if (t === SnippetType.BLUESKY_GIF) {
			const [playing, setPlaying] = createSignal(false);
			const [stalling, setStalling] = createSignal(false);
			const [failed, setFailed] = createSignal(false);

			const sources = orderGifSources(snippet.s);

			let _stallTimeout: number | undefined;

			const player = (
				<div
					class="relative max-h-80 max-w-full self-start overflow-hidden rounded-md border border-divider"
					style={/* @once */ { 'aspect-ratio': snippet.r }}
				>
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
						poster={/* @once */ getBlobSrc(thumb)}
						onError={() => setFailed(true)}
						onWaiting={() => {
							clearTimeout(_stallTimeout);
							_stallTimeout = setTimeout(() => setStalling(true), 50);
						}}
						onPlaying={() => {
							clearTimeout(_stallTimeout);
							setStalling(false);
						}}
						class="h-full w-full"
					>
						{/* Tried in order, so the last one failing means none are playable */}
						{sources.map((source, index) => (
							<source
								src={/* @once */ source.u}
								type={/* @once */ source.t}
								onError={() => {
									if (index === sources.length - 1) {
										setFailed(true);
									}
								}}
							/>
						))}
					</video>

					{/* FIXME: this is the same hack as standalone images in image embeds */}
					<div class="h-screen w-screen"></div>

					<div hidden={!(!playing() || stalling())} class="absolute inset-0 bg-black/50"></div>

					<button
						title={!playing() ? 'Play GIF' : `Pause GIF`}
						aria-description={/* @once */ snippet.d}
						onClick={() => setPlaying(!playing())}
						class="absolute inset-0 grid place-items-center rounded-md outline-2 -outline-offset-2 outline-white focus-visible:outline"
					>
						{!playing() ? (
							<div class="grid h-9 w-9 place-items-center rounded-full border-2 border-white bg-accent">
								<PlayIcon class="text-2xl" />
							</div>
						) : stalling() ? (
							<CircularProgress size={32} />
						) : null}
					</button>
				</div>
			);

			// In an array so that only this function reruns, not the whole embed
			return [() => (failed() ? renderCard() : player)];
		}

		return renderCard();
	}) as unknown as JSX.Element;
};

export default EmbedLink;
