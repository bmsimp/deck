// PROTOTYPE (throwaway, never merge): record embed variants B (Bluesky), C (compact) and D (adaptive), ticket #132.
// Rough on purpose: no tests, minimal error handling. Styling lives in proto-records.css.
import { type JSX } from 'solid-js';

import type {
	AppBskyEmbedExternal,
	AppBskyEmbedImages,
	AppBskyEmbedRecord,
	AppBskyEmbedVideo,
	AppBskyFeedDefs,
	AppBskyFeedPost,
	AppBskyGraphDefs,
	AppBskyGraphStarterpack,
} from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';

import BanIcon from 'lucide-solid/icons/ban';
import InfoIcon from 'lucide-solid/icons/info';
import QuoteIcon from 'lucide-solid/icons/quote';
import Trash2Icon from 'lucide-solid/icons/trash';
import UnlinkIcon from 'lucide-solid/icons/link-off';
import UsersIcon from 'lucide-solid/icons/users';

import { renderListPurpose } from '~/api/display';
import { ContextContentList, ContextContentMedia, getModerationUI } from '~/api/moderation';
import { decideQuote } from '~/api/moderation/entities/quote';
import { getCollectionId, getRecordId, getRepoId } from '~/api/utils/misc';

import { getModerationOptions } from '../../../globals/shared';
import DefaultFeedAvatar from '../../../assets/default-feed-avatar.svg?url';
import DefaultListAvatar from '../../../assets/default-list-avatar.svg?url';
import EditedMarker from '../../EditedMarker';
import { LINK_FEED, LINK_LIST, LINK_POST, LINK_STARTER_PACK, Link } from '../../Link';
import ProfileAvatar from '../../ProfileAvatar';
import TimeAgo from '../../TimeAgo';
import VerificationBadge from '../../VerificationBadge';
import ContentWarning from '../../moderation/ContentWarning';
import { asGalleryView, galleryToImages } from '../gallery';

import { ProtoImages, ProtoLink, ProtoVideo, type ProtoMode } from './ProtoMedia';
import { nestedMode, recordVariant } from './record-variant';

import './proto-records.css';

type View = AppBskyEmbedRecord.View['record'];
type Mode = 'bsky' | 'compact';

export const ProtoRecord = (props: { uid: Did; view: View }) => {
	return (() => {
		const v = recordVariant();
		if (v === 'B') return renderRecord(props.uid, props.view, 'bsky');
		if (v === 'C') return renderRecord(props.uid, props.view, 'compact');
		return (
			<>
				<div class="pr-wide">{renderRecord(props.uid, props.view, 'bsky')}</div>
				<div class="pr-narrow">{renderRecord(props.uid, props.view, 'compact')}</div>
			</>
		);
	}) as unknown as JSX.Element;
};

const renderRecord = (uid: Did, view: View, layout: Mode): JSX.Element => {
	const type = view.$type;
	// Decided: placeholders use C's specific wording and icons in every width (in D)
	const mode: Mode = recordVariant() === 'D' ? 'compact' : layout;

	if (type === 'app.bsky.embed.record#viewNotFound') {
		const kind = kindOf(view.uri);
		return mode === 'bsky' ? (
			<Placeholder mode={mode} icon="info" label="Deleted" />
		) : (
			<Placeholder mode={mode} icon="trash" label={`This ${kind} was deleted`} />
		);
	}
	if (type === 'app.bsky.embed.record#viewDetached') {
		const byYou = getRepoId(view.uri) === uid;
		return mode === 'bsky' ? (
			<Placeholder mode={mode} icon="info" label={byYou ? 'Removed by you' : 'Removed by author'} />
		) : (
			<Placeholder
				mode={mode}
				icon="unlink"
				label={byYou ? 'You removed this quote' : 'The author removed this quote'}
			/>
		);
	}
	if (type === 'app.bsky.embed.record#viewBlocked') {
		const blocking = !!view.author.viewer?.blocking;
		const to = { type: LINK_POST, actor: getRepoId(view.uri) as Did, rkey: getRecordId(view.uri) } as const;
		if (mode === 'bsky') {
			return <Placeholder mode={mode} icon="info" label="Blocked" view={blocking ? to : undefined} />;
		}
		return (
			<Placeholder
				mode={mode}
				icon="ban"
				label={blocking ? 'Post from an account you blocked' : 'Post from an account that blocked you'}
				view={blocking ? to : undefined}
			/>
		);
	}
	if (type === 'app.bsky.embed.record#viewRecord') {
		return <Quote uid={uid} record={view} mode={layout} />;
	}
	if (type === 'app.bsky.feed.defs#generatorView') {
		return (
			<Link to={{ type: LINK_FEED, actor: view.creator.did, rkey: getRecordId(view.uri) }} class="pr-link">
				<RowCard
					mode={layout}
					avatar={view.avatar || DefaultFeedAvatar}
					title={view.displayName}
					byline={`Feed by @${view.creator.handle}`}
				/>
			</Link>
		);
	}
	if (type === 'app.bsky.graph.defs#listView') {
		const purpose = view.purpose === 'app.bsky.graph.defs#modlist' ? 'Moderation list' : 'List';
		return (
			<Link to={{ type: LINK_LIST, actor: view.creator.did, rkey: getRecordId(view.uri) }} class="pr-link">
				<RowCard
					mode={layout}
					avatar={view.avatar || DefaultListAvatar}
					title={view.name}
					byline={layout === 'bsky' ? `${purpose} by @${view.creator.handle}` : `${renderListPurpose(view.purpose)} by @${view.creator.handle}`}
				/>
			</Link>
		);
	}
	if (type === 'app.bsky.graph.defs#starterPackViewBasic') {
		return <StarterPack view={view} mode={layout} />;
	}

	return <Placeholder mode={mode} icon="info" label="Unsupported record" />;
};

const kindOf = (uri: string) => {
	const c = getCollectionId(uri);
	return c === 'app.bsky.feed.generator' ? 'feed' : c === 'app.bsky.graph.list' ? 'list' : 'post';
};

// ---------------------------------------------------------------------------
// Placeholders: blocked, deleted, detached
// ---------------------------------------------------------------------------

const ICONS = { info: InfoIcon, ban: BanIcon, trash: Trash2Icon, unlink: UnlinkIcon };

const Placeholder = (props: {
	mode: Mode;
	icon: keyof typeof ICONS;
	label: string;
	view?: { type: typeof LINK_POST; actor: Did; rkey: string };
}) => {
	const Icon = ICONS[props.icon];
	return (
		<div class={`pr-card pr-ph pr-ph-${props.mode}`}>
			<Icon class="pr-ph-icon" />
			<span class="pr-ph-label">{props.label}</span>
			{props.view && (
				<Link to={props.view} class="pr-ph-view">
					View
				</Link>
			)}
		</div>
	);
};

// ---------------------------------------------------------------------------
// Feed and list cards
// ---------------------------------------------------------------------------

const RowCard = (props: { mode: Mode; avatar: string; title: string; byline: string }) => (
	<div class={`pr-card pr-row pr-row-${props.mode}`}>
		<img src={props.avatar} class="pr-row-avatar" />
		<div class="pr-row-text">
			<p class="pr-row-title">{props.title}</p>
			<p class="pr-row-byline">{props.byline}</p>
		</div>
	</div>
);

// ---------------------------------------------------------------------------
// Starter pack
// ---------------------------------------------------------------------------

const StarterPack = (props: { view: AppBskyGraphDefs.StarterPackViewBasic; mode: Mode }) => {
	const view = props.view;
	const record = view.record as AppBskyGraphStarterpack.Main;
	const rkey = getRecordId(view.uri);
	const joined = view.joinedAllTimeCount ?? 0;
	const og = `https://ogcard.cdn.bsky.app/start/${view.creator.did}/${rkey}`;

	return (
		<Link to={{ type: LINK_STARTER_PACK, actor: view.creator.did, rkey }} class="pr-link">
			{props.mode === 'bsky' ? (
				<div class="pr-card pr-sp">
					<img src={og} class="pr-sp-og" />
					<div class="pr-sp-body">
						<div class="pr-sp-head">
							<div class="pr-sp-icon">
								<UsersIcon />
							</div>
							<div class="min-w-0">
								<p class="pr-sp-title">{record.name}</p>
								<p class="pr-row-byline">Starter pack by @{view.creator.handle}</p>
							</div>
						</div>
						{record.description && <p class="pr-sp-desc">{record.description}</p>}
						{joined >= 50 && <p class="pr-row-byline">{joined.toLocaleString()} people have joined</p>}
					</div>
				</div>
			) : (
				<div class="pr-card pr-row pr-row-compact">
					<div class="pr-sp-icon pr-sp-icon-sm">
						<UsersIcon />
					</div>
					<div class="pr-row-text">
						<p class="pr-row-title">{record.name}</p>
						<p class="pr-row-byline">
							Starter pack by @{view.creator.handle}
							{joined >= 50 ? ` · ${joined.toLocaleString()} joined` : ``}
						</p>
					</div>
				</div>
			)}
		</Link>
	);
};

// ---------------------------------------------------------------------------
// Quote posts
// ---------------------------------------------------------------------------

interface QuoteMedia {
	image?: AppBskyEmbedImages.View;
	video?: AppBskyEmbedVideo.View;
	link?: AppBskyEmbedExternal.ViewExternal;
	gallery?: boolean;
	/** The quoted post itself quotes something */
	nested?: View;
}

const quoteMedia = (embed: AppBskyFeedDefs.PostView['embed'] | undefined): QuoteMedia => {
	if (!embed) return {};
	const gallery = asGalleryView(embed);
	if (gallery) return { image: galleryToImages(gallery), gallery: true };
	switch (embed.$type) {
		case 'app.bsky.embed.images#view':
			return { image: embed };
		case 'app.bsky.embed.video#view':
			return { video: embed };
		case 'app.bsky.embed.external#view':
			return { link: embed.external };
		case 'app.bsky.embed.record#view':
			return { nested: embed.record };
		case 'app.bsky.embed.recordWithMedia#view':
			return { ...quoteMedia(embed.media as any), nested: embed.record.record };
	}
	return {};
};

const stopInner = (ev: MouseEvent) => {
	if ((ev.target as Element).closest('button, a, iframe, video')) ev.stopPropagation();
};

const Quote = (props: { uid: Did; record: AppBskyEmbedRecord.ViewRecord; mode: Mode }) => {
	const post = props.record;
	const author = post.author;
	const val = post.value as AppBskyFeedPost.Main;
	const text = val.text.trim();
	const media = quoteMedia(post.embeds?.[0]);
	const causes = decideQuote(post, getModerationOptions(props.uid));
	const blurMedia = getModerationUI(causes, ContextContentMedia);
	const hasMedia = !!(media.image || media.video || media.link);

	const header = (
		<div class="pr-q-head">
			<div class="pr-q-avatar">
				<ProfileAvatar
					uid={props.uid}
					did={author.did}
					src={author.avatar}
					labels={author.labels}
					class="h-full w-full"
				/>
			</div>
			<span class="pr-q-name">{author.displayName || author.handle}</span>
			<span class="pr-q-handle">@{author.handle}</span>
			<VerificationBadge uid={props.uid} verification={author.verification} class="shrink-0 self-center" />
			<span class="pr-q-dot">·</span>
			<span class="pr-q-time">
				<TimeAgo value={val.createdAt}>{(relative) => relative as unknown as JSX.Element}</TimeAgo>
			</span>
			<EditedMarker editedAt={post.editedAt} />
		</div>
	);

	const mediaBox = (mode: ProtoMode) => [
		media.link && <ProtoLink link={media.link} mode={mode} />,
		media.image && <ProtoImages embed={media.image} mode={media.gallery ? 'bsky' : mode} gallery={media.gallery} />,
		media.video && <ProtoVideo embed={media.video} mode={mode} />,
	];

	const nestedLine = () => {
		const n = media.nested;
		const m = nestedMode();
		if (!n || m === 'never' || (m === 'narrow' && props.mode === 'bsky')) return null;
		const who = n.$type === 'app.bsky.embed.record#viewRecord' ? `@${n.author.handle}` : 'a post';
		return (
			<p class="pr-q-nested">
				<QuoteIcon />
				<span>Quoting {who}</span>
			</p>
		);
	};

	const to = { type: LINK_POST, actor: author.did, rkey: getRecordId(post.uri) } as const;

	if (props.mode === 'bsky') {
		return (
			<ContentWarning ui={getModerationUI(causes, ContextContentList)} innerClass="mt-2">
				<Link to={to} class="pr-link">
					<div class="pr-card pr-quote pr-quote-bsky">
						{header}
						{text && <div class="pr-q-text">{text}</div>}
						{hasMedia && (
							<ContentWarning ui={blurMedia} outerClass="contents" innerClass="contents">
								<div class="pm-root pr-q-media" onClick={stopInner}>
									<div class="pm-wide">{mediaBox('bsky')}</div>
									<div class="pm-narrow">{mediaBox('compact')}</div>
								</div>
							</ContentWarning>
						)}
						{nestedLine as unknown as JSX.Element}
					</div>
				</Link>
			</ContentWarning>
		);
	}

	// Compact: text beside a small square thumbnail of the quoted post's media
	const thumb = () => {
		const img = media.image?.images[0];
		const count = media.image?.images.length ?? 0;
		if (img) {
			return (
				<div class="pr-q-thumb">
					<img src={img.thumb} class="h-full w-full object-cover" />
					{count > 1 && <span class="pr-q-thumb-badge">+{count - 1}</span>}
				</div>
			);
		}
		if (media.video) {
			return (
				<div class="pr-q-thumb pr-q-thumb-video">
					{media.video.thumbnail && <img src={media.video.thumbnail} class="h-full w-full object-cover" />}
					<span class="pr-q-thumb-play">
						<svg viewBox="0 0 24 24" fill="currentColor">
							<path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" />
						</svg>
					</span>
				</div>
			);
		}
		return null;
	};

	const thumbEl = thumb();

	return (
		<ContentWarning ui={getModerationUI(causes, ContextContentList)} innerClass="mt-2">
			<Link to={to} class="pr-link">
				<div class="pr-card pr-quote pr-quote-compact">
					{header}
					{text || thumbEl ? (
						<div class="pr-q-body">
							{text && <div class="pr-q-text pr-q-text-clamp">{text}</div>}
							{thumbEl && (
								<ContentWarning ui={blurMedia} outerClass="contents" innerClass="contents">
									{thumbEl}
								</ContentWarning>
							)}
						</div>
					) : null}
					{media.link && (
						<div class="pr-q-media" onClick={stopInner}>
							<ProtoLink link={media.link} mode="compact" />
						</div>
					)}
					{nestedLine as unknown as JSX.Element}
				</div>
			</Link>
		</ContentWarning>
	);
};
