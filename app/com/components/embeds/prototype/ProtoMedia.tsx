// PROTOTYPE (throwaway, never merge): media embed variants B (Bluesky) and C (compact), ticket #131.
// Rough on purpose: no tests, minimal error handling. Styling lives in proto-embeds.css.
import { type JSX, Show, Suspense, createEffect, createSignal, lazy } from 'solid-js';

import type { AppBskyEmbedImages, AppBskyEmbedVideo } from '@atcute/bluesky';

import { openModal } from '~/com/globals/modals';
import { SnippetType, detectSnippet, orderGifSources } from '~/com/lib/snippet';

import BlobImage, { getBlobSrc } from '../../BlobImage';
import CircularProgress from '../../CircularProgress';
import type { EmbedLinkData } from '../EmbedLink';

import './proto-embeds.css';

const ImageViewerDialog = lazy(() => import('~/com/components/dialogs/ImageViewerDialog'));
const VideoPlayer = lazy(() => import('../players/VideoPlayer'));

export type ProtoMode = 'bsky' | 'compact';

const Globe = () => (
	<svg class="pm-globe" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
		<circle cx="12" cy="12" r="10" />
		<path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
		<path d="M2 12h20" />
	</svg>
);

const PlayButton = (props: { small?: boolean }) => (
	<div class={`pm-play` + (props.small ? ` pm-play-sm` : ``)}>
		<svg viewBox="0 0 24 24" fill="currentColor">
			<path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" />
		</svg>
	</div>
);

const hostOf = (uri: string) => {
	try {
		return new URL(uri).hostname.replace(/^www\./, '');
	} catch {
		return uri;
	}
};

const parseRatio = (r: string) => {
	const [w, h] = r.split('/').map(Number);
	return w && h ? w / h : 16 / 9;
};

// ---------------------------------------------------------------------------
// Link cards
// ---------------------------------------------------------------------------

export const ProtoLink = (props: { link: EmbedLinkData; mode: ProtoMode }): JSX.Element => {
	const { link, mode } = props;
	const snippet = detectSnippet(link);
	const thumb = link.thumb;
	const domain = hostOf(link.uri);

	if (snippet.t === SnippetType.BLUESKY_GIF) {
		return <ProtoGif link={link} mode={mode} />;
	}

	const isPlayer = snippet.t === SnippetType.IFRAME;
	const [playing, setPlaying] = createSignal(false);

	const text = (
		<div class="pm-link-text">
			<p class="pm-link-title">{link.title || link.uri}</p>
			{link.description && (
				<p class={`pm-link-desc` + (thumb ? `` : ` pm-link-desc-long`)}>{link.description}</p>
			)}
			{mode === 'compact' && (
				<p class="pm-link-domain">
					<Globe />
					<span>{domain}</span>
				</p>
			)}
		</div>
	);

	const media = () => {
		if (!thumb && !isPlayer) {
			return null;
		}

		if (isPlayer && playing()) {
			return (
				<div class="pm-link-player" style={{ 'aspect-ratio': snippet.r }}>
					<iframe src={snippet.u} allow="autoplay; fullscreen" class="h-full w-full" />
				</div>
			);
		}

		return (
			<div class="pm-link-thumb">
				{thumb && <BlobImage src={thumb} class="h-full w-full object-cover" />}
				{isPlayer && (
					<button
						class="absolute inset-0 grid place-items-center"
						title="Play"
						onClick={(ev) => {
							ev.preventDefault();
							ev.stopPropagation();
							setPlaying(true);
						}}
					>
						<PlayButton small={mode === 'compact'} />
					</button>
				)}
			</div>
		);
	};

	return (
		<a
			href={link.uri}
			target="_blank"
			rel="noopener noreferrer nofollow"
			class={`pm-card pm-link pm-link-${mode}` + (thumb || isPlayer ? ` pm-has-thumb` : ``)}
			classList={{ 'pm-playing': playing() }}
		>
			{media()}
			{text}
			{mode === 'bsky' && (
				<div class="pm-link-footer">
					<Globe />
					<span>{domain}</span>
				</div>
			)}
		</a>
	);
};

const ProtoGif = (props: { link: EmbedLinkData; mode: ProtoMode }) => {
	const snippet = detectSnippet(props.link) as Extract<ReturnType<typeof detectSnippet>, { t: SnippetType.BLUESKY_GIF }>;
	const sources = orderGifSources(snippet.s, navigator.userAgent);
	const [playing, setPlaying] = createSignal(false);
	const [stalling, setStalling] = createSignal(false);
	const ratio = Math.max(parseRatio(snippet.r), 0.5);

	return (
		<div class={`pm-media pm-gif pm-gif-${props.mode}`} style={{ '--r': ratio }}>
			<div class="pm-media-box">
				<video
					tabindex={-1}
					ref={(node) => {
						node.muted = true;
						createEffect(() => {
							if (playing()) {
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
					poster={getBlobSrc(props.link.thumb)}
					onWaiting={() => setStalling(true)}
					onPlaying={() => setStalling(false)}
					class="h-full w-full object-contain"
				>
					{sources.map((s) => (
						<source src={s.u} type={s.t} />
					))}
				</video>
				<div hidden={playing() && !stalling()} class="pm-scrim" />
				<button class="absolute inset-0 grid place-items-center" title={playing() ? 'Pause GIF' : 'Play GIF'} onClick={() => setPlaying(!playing())}>
					{!playing() ? <PlayButton /> : stalling() ? <CircularProgress size={32} /> : null}
				</button>
				<div class="pm-badge pm-badge-left">GIF</div>
			</div>
		</div>
	);
};

// ---------------------------------------------------------------------------
// Images
// ---------------------------------------------------------------------------

const AltBadge = (props: { alt: string }) => (props.alt ? <div class="pm-badge">ALT</div> : null);

export const ProtoImages = (props: { embed: AppBskyEmbedImages.View; mode: ProtoMode; gallery?: boolean }) => {
	const images = props.embed.images;
	const n = images.length;
	const mode = props.mode;

	const open = (i: number) => openModal(() => <ImageViewerDialog active={i} images={images} />);

	const tile = (i: number, extra?: JSX.Element) => (
		<button class="pm-tile" onClick={() => open(i)} title={images[i].alt || undefined}>
			<img src={images[i].thumb} alt={images[i].alt} loading="lazy" class="h-full w-full object-cover" />
			<AltBadge alt={images[i].alt} />
			{extra}
		</button>
	);

	if (n === 1 && !props.gallery) {
		const ar = images[0].aspectRatio;
		const raw = ar ? ar.width / ar.height : 1;
		if (mode === 'bsky') {
			// Own ratio, left-aligned, at most square, tall images cut at 1:2
			const r = Math.max(raw, 0.5);
			return (
				<div class="pm-media pm-single-bsky" style={{ '--r': r }}>
					<div class="pm-media-box">
						{tile(0, raw < 0.5 ? <div class="pm-badge pm-badge-left">Tall</div> : undefined)}
					</div>
				</div>
			);
		}
		// Compact: always full width, ratio held between 4:5 and 16:9
		const r = Math.min(Math.max(raw, 0.8), 16 / 9);
		return (
			<div class="pm-media pm-single-compact" style={{ '--r': r }}>
				<div class="pm-media-box">{tile(0)}</div>
			</div>
		);
	}

	if (n > 4 || props.gallery) {
		if (mode === 'bsky') {
			// Sideways strip: fixed height, each image its own width (2:3 to 3:2)
			return (
				<div class="pm-strip">
					{images.map((img, i) => {
						const raw = img.aspectRatio ? img.aspectRatio.width / img.aspectRatio.height : 1;
						const r = Math.min(Math.max(raw, 2 / 3), 3 / 2);
						return (
							<div class="pm-strip-item" style={{ '--r': r }}>
								{tile(i)}
							</div>
						);
					})}
				</div>
			);
		}
		// Compact: 2x2 grid, the fourth tile says how many more there are
		const shown = Math.min(n, 4);
		return (
			<div class={`pm-grid pm-grid-${shown} pm-grid-compact`}>
				{images.slice(0, shown).map((_, i) =>
					tile(i, i === shown - 1 && n > shown ? <div class="pm-more">+{n - shown}</div> : undefined),
				)}
			</div>
		);
	}

	return <div class={`pm-grid pm-grid-${n} pm-grid-${mode}`}>{images.map((_, i) => tile(i))}</div>;
};

// ---------------------------------------------------------------------------
// Video
// ---------------------------------------------------------------------------

export const ProtoVideo = (props: { embed: AppBskyEmbedVideo.View; mode: ProtoMode }) => {
	const embed = props.embed;
	const [loaded, setLoaded] = createSignal(false);
	const ar = embed.aspectRatio;
	const raw = ar ? ar.width / ar.height : 16 / 9;
	const r = Math.max(raw, 0.5);

	return (
		<div class={`pm-media pm-video pm-video-${props.mode}`} style={{ '--r': props.mode === 'bsky' ? r : 16 / 9 }}>
			<div class="pm-media-box">
				<Show
					when={loaded()}
					fallback={
						<button title="Play video" onClick={() => setLoaded(true)} class="relative h-full w-full">
							<img src={embed.thumbnail} class="h-full w-full object-contain" />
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
