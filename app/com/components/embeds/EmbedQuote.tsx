import QuoteIcon from 'lucide-solid/icons/quote';
import { type JSX } from 'solid-js';

import type { AppBskyEmbedRecord, AppBskyFeedPost } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';

import {
	ContextContentList,
	ContextContentMedia,
	type ModerationCause,
	getModerationUI,
} from '~/api/moderation';
import { decideQuote } from '~/api/moderation/entities/quote';
import { getRecordId } from '~/api/utils/misc';

import { getModerationOptions } from '../../globals/shared';
import { Interactive } from '../../primitives/interactive';
import EditedMarker from '../EditedMarker';
import { LINK_POST, Link, useLinking } from '../Link';
import LiveRing from '../LiveRing';
import ProfileAvatar from '../ProfileAvatar';
import TimeAgo from '../TimeAgo';
import VerificationBadge from '../VerificationBadge';
import ContentWarning from '../moderation/ContentWarning';

import MediaImages from './media/MediaImages';
import MediaLink from './media/MediaLink';
import MediaVideo from './media/MediaVideo';
import { Badge, PlayButton } from './media/parts';
import { type QuoteThumb, quoteParts } from './quote-parts';
import { nestedQuoteLabel } from './record-labels';

const quoteLink = Interactive({ variant: 'none', class: `record-link rounded-[12px]`, userSelect: true });

type EmbeddedPostRecord = AppBskyEmbedRecord.ViewRecord;
type PostRecord = AppBskyFeedPost.Main;

export interface EmbedQuoteProps {
	/** Account that loaded the record */
	uid: Did;
	record: EmbeddedPostRecord;
	/** Whether the account follows the author, only needed if the record doesn't tell */
	following?: boolean;
}

export interface EmbedQuoteContentProps extends EmbedQuoteProps {
	causes?: ModerationCause[];
}

/**
 * Clicks and keys on the quoted post's media, players and links act on them,
 * and don't reach the link to the quoted post around them.
 */
const keepInside = (ev: Event) => {
	if ((ev.target as Element).closest('button, a, iframe, video')) {
		ev.stopPropagation();
	}
};

/**
 * A quoted post on the shared card. Compact (under 280px of embed width): a
 * smaller header and up to 6 lines beside a 64px thumbnail. Wide: up to 20
 * lines with the media full width below, laid out by the quote's own width.
 */
export const EmbedQuoteContent = (props: EmbedQuoteContentProps, interactive?: boolean) => {
	const linking = useLinking();

	return (() => {
		const post = props.record;
		const causes = props.causes;

		const author = post.author;
		const val = post.value as PostRecord;

		const text = val.text.trim();
		const parts = quoteParts(post.embeds?.[0]);
		const { image, gallery, video, link, thumb, nested } = parts;

		// The author opens a profile hover card; clicking it still opens the quoted post.
		const hoverAttrs = interactive ? linking?.profileHoverAttrs?.(author.did) : undefined;

		const mediaUI = causes && getModerationUI(causes, ContextContentMedia);
		const visual = !!(image || video);

		return (
			<div class="embed-card record-quote">
				<div class="record-quote-head">
					<div {...hoverAttrs} class="record-quote-avatar">
						<ProfileAvatar
							uid={props.uid}
							did={/* @once */ author.did}
							src={/* @once */ author.avatar}
							labels={/* @once */ author.labels}
							class="h-full w-full"
						/>
						<LiveRing uid={props.uid} did={/* @once */ author.did} status={/* @once */ author.status} />
					</div>

					<bdi {...hoverAttrs} class="record-quote-name">
						{/* @once */ author.displayName || author.handle}
					</bdi>
					<span {...hoverAttrs} class="record-quote-handle">
						@{/* @once */ author.handle}
					</span>

					<VerificationBadge
						uid={props.uid}
						verification={/* @once */ author.verification}
						class="shrink-0 self-center"
					/>

					<span class="record-quote-meta">·</span>

					<span class="record-quote-meta">
						<TimeAgo value={/* @once */ val.createdAt}>
							{(relative, _absolute) => relative as unknown as JSX.Element}
						</TimeAgo>
					</span>

					<EditedMarker editedAt={/* @once */ post.editedAt} />
				</div>

				{(text || thumb) && (
					<div class="record-quote-body">
						{text && <div class="record-quote-text">{text}</div>}
						{thumb && renderThumb(thumb, !!mediaUI?.b[0])}
					</div>
				)}

				{(link || visual) && (
					// Wraps the warning too, so that its Show button doesn't open the post either
					<div onClick={keepInside} onKeyDown={keepInside} class="contents">
						<ContentWarning
							ui={mediaUI}
							outerClass={`record-quote-media` + (visual ? ` is-visual` : ``)}
							containerClass={`record-quote-media` + (visual ? ` is-visual` : ``)}
							innerClass="flex flex-col gap-2"
						>
							{link && <MediaLink link={link} />}
							{image && <MediaImages embed={image} gallery={gallery} />}
							{video && <MediaVideo embed={video} />}
						</ContentWarning>
					</div>
				)}

				{nested && (
					<p class="record-quote-nested">
						<QuoteIcon />
						<span>{/* @once */ nestedQuoteLabel(nested)}</span>
					</p>
				)}
			</div>
		);
	}) as unknown as JSX.Element;
};

/** The compact layout's square: the first image with a +N count, or a video's poster */
const renderThumb = (thumb: QuoteThumb, blurred: boolean) => {
	return (
		<div class="record-quote-thumb" classList={{ 'is-video': thumb.video, 'is-blurred': blurred }}>
			{thumb.src && <img src={/* @once */ thumb.src} alt="" loading="lazy" />}
			{thumb.video && <PlayButton />}
			{thumb.more > 0 && <Badge label={`+${thumb.more}`} />}
		</div>
	);
};

const EmbedQuote = (props: EmbedQuoteProps) => {
	return (() => {
		const post = props.record;
		const author = post.author;

		const causes = decideQuote(post, getModerationOptions(props.uid), props.following);

		return (
			<ContentWarning ui={getModerationUI(causes, ContextContentList)} innerClass="mt-2">
				<Link to={{ type: LINK_POST, actor: author.did, rkey: getRecordId(post.uri) }} class={quoteLink}>
					{/* @once */ EmbedQuoteContent({ ...props, causes }, true)}
				</Link>
			</ContentWarning>
		);
	}) as unknown as JSX.Element;
};

export default EmbedQuote;
