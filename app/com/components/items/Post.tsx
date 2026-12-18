// PROTOTYPE (throwaway, never merge): post layout, map #126 ticket #130.
// The timeline item rebuilt on Bluesky's anatomy. Options come from data
// attributes on <html> (see PostLayoutBar and prototype/post-layout.css).
import { type Accessor, createEffect, createMemo, createSignal } from 'solid-js';

import type { Did } from '@atcute/lexicons';
import { useQueryClient } from '@mary/solid-query';

import BookmarkIcon from 'lucide-solid/icons/bookmark';
import CornerDownRightIcon from 'lucide-solid/icons/corner-down-right';
import EllipsisIcon from 'lucide-solid/icons/ellipsis';
import HeartIcon from 'lucide-solid/icons/heart';
import MessageCircleIcon from 'lucide-solid/icons/message-circle';
import PinIcon from 'lucide-solid/icons/pin';
import Repeat2Icon from 'lucide-solid/icons/repeat-2';
import ReplyIcon from 'lucide-solid/icons/reply';

import type { SignalizedTimelineItem } from '~/api/models/timeline';
import {
	ContextContentList,
	ContextProfileMedia,
	type ModerationCause,
	getModerationUI,
} from '~/api/moderation';
import { moderatePost } from '~/api/moderation/entities/post';
import { updatePostBookmark } from '~/api/mutations/bookmark-post';
import { type FeedFeedbackTarget, getFeedFeedbackStatus } from '~/api/mutations/feed-feedback';
import { updatePostLike } from '~/api/mutations/like-post';
import type { SignalizedPost } from '~/api/stores/posts';
import { getRecordId } from '~/api/utils/misc';
import { getRepostVia } from '~/api/utils/via';

import { isElementClicked } from '~/utils/interaction';
import { clsx } from '~/utils/misc';

import DefaultAvatar from '../../assets/default-user-avatar.svg?url';
import { getModerationOptions } from '../../globals/shared';
import EditedMarker from '../EditedMarker';
import { LINK_POST, LINK_PROFILE, Link, type PostLinking, type ProfileLinking, useLinking } from '../Link';
import LiveRing from '../LiveRing';
import RichTextRenderer from '../RichTextRenderer';
import TimeAgo from '../TimeAgo';
import VerificationBadge from '../VerificationBadge';
import Embed from '../embeds/Embed';
import ContentWarning from '../moderation/ContentWarning';
import LabelsOnMe from '../moderation/LabelsOnMe';
import ModerationAlerts from '../moderation/ModerationAlerts';

import PostOverflowAction from './posts/PostOverflowAction';
import PostTag from './posts/PostTag';
import ReplyAction from './posts/ReplyAction';
import RepostAction from './posts/RepostAction';
import { RollingCount, ShareButton, formatCount, popOn } from './prototype/proto-bits';

export interface PostProps {
	/** Expected to be static */
	post: SignalizedPost;
	parent?: SignalizedPost;
	reason?: SignalizedTimelineItem['reason'];
	prev?: boolean;
	next?: boolean;
	interactive?: boolean;
	highlight?: boolean;
	/** Expected to be static */
	timelineDid?: Did;
	/** Where to send feedback about the post, if it's shown by a feed that accepts it */
	feedback?: FeedFeedbackTarget;
}

/** Icon shown twice: in the avatar gutter (Deck) or hanging left of the text (Bluesky). CSS picks one. */
const ReasonIcon = (props: { icon: () => any }) => (
	<>
		<div class="pl-gutter flex shrink-0 justify-end">{props.icon()}</div>
	</>
);

const Post = (props: PostProps) => {
	const queryClient = useQueryClient();
	const linking = useLinking();

	const post = props.post;

	const author = post.author;
	const record = post.record;
	const viewer = post.viewer;

	const uid = author.uid;
	const did = author.did;

	const authorPermalink: ProfileLinking = { type: LINK_PROFILE, actor: did };
	const postPermalink: PostLinking = { type: LINK_POST, actor: did, rkey: getRecordId(post.uri) };

	const causes = createMemo(() => moderatePost(post, getModerationOptions(uid)));
	const shouldBlurAvatar = createMemo(() => {
		const ui = getModerationUI(causes(), ContextProfileMedia);
		return ui.b.length > 0;
	});

	const handleClick = (ev: MouseEvent | KeyboardEvent) => {
		if (!props.interactive || !isElementClicked(ev)) {
			return;
		}

		linking.navigate(postPermalink);
	};

	let heart: HTMLSpanElement | undefined;

	const reasonRow = (icon: () => any, label: any) => (
		<div class="pl-reason -mt-0.5 mb-1 flex items-center text-muted-fg">
			<ReasonIcon icon={icon} />
			<div class="flex min-w-0 items-center">
				<span class="pl-hang">{icon()}</span>
				{label}
			</div>
		</div>
	);

	return (
		<div
			tabindex={props.interactive ? 0 : undefined}
			onClick={handleClick}
			onKeyDown={handleClick}
			class={clsx([
				`proto-post pl-post relative border-divider outline-2 -outline-offset-2 outline-primary focus-visible:outline`,
				!props.next && `border-b`,
			])}
		>
			{props.highlight && <div class="absolute bottom-0 left-0 top-0 w-1 bg-accent/60"></div>}

			<div class="pt-2.5">
				{(() => {
					const reason = props.reason;

					if (reason?.$type === 'app.bsky.feed.defs#reasonRepost') {
						return reasonRow(
							() => <Repeat2Icon />,
							<Link
								to={/* @once */ { type: LINK_PROFILE, actor: reason.by.did }}
								class="flex min-w-0 hover:underline"
							>
								<span class="shrink-0 whitespace-pre">Reposted by </span>
								<span dir="auto" class="overflow-hidden text-ellipsis whitespace-nowrap">
									{/* @once */ reason.by.displayName || reason.by.handle}
								</span>
							</Link>,
						);
					} else if (reason?.$type === 'app.bsky.feed.defs#reasonPin') {
						return reasonRow(() => <PinIcon />, <span>Pinned</span>);
					}
				})()}

				{(() => {
					const parent = props.parent;

					if (!props.prev) {
						if (parent) {
							return reasonRow(
								() => <CornerDownRightIcon />,
								<Link
									to={
										/* @once */ {
											type: LINK_POST,
											actor: parent.author.did,
											rkey: getRecordId(parent.uri),
										}
									}
									class="flex min-w-0 hover:underline"
								>
									<span class="shrink-0 whitespace-pre">Replying to </span>
									<span dir="auto" class="overflow-hidden text-ellipsis whitespace-nowrap">
										{(() => {
											const author = parent.author;
											return author.displayName.value || '@' + author.handle.value;
										})()}
									</span>
								</Link>,
							);
						}

						if (record.value.reply) {
							return reasonRow(
								() => <CornerDownRightIcon />,
								<Link to={postPermalink} class="flex min-w-0 hover:underline">
									Show full thread
								</Link>,
							);
						}
					}
				})()}
			</div>

			<div class="pl-row flex">
				<div class="relative flex shrink-0 flex-col items-center">
					{props.prev && <div class="pl-line pl-line-above" style={{ top: '-10px' }} />}

					<Link to={authorPermalink} class="pl-avatar relative overflow-hidden rounded-full hover:opacity-80">
						<img
							src={author.avatar.value || DefaultAvatar}
							class={clsx([`h-full w-full object-cover`, !!author.avatar.value && shouldBlurAvatar() && `blur`])}
						/>
						<LiveRing uid={uid} did={did} status={author.status.value} label />
					</Link>

					{props.next && <div class="pl-line pl-line-below" />}
				</div>

				<div class="min-w-0 grow pb-2">
					<div class="pl-header flex items-center gap-1 overflow-hidden pb-0.5 text-muted-fg">
						<Link
							tabindex={-1}
							to={authorPermalink}
							class="flex min-w-0 gap-1 overflow-hidden whitespace-nowrap text-left"
						>
							{author.displayName.value && (
								<bdi class="pl-name min-w-0 max-w-[70%] shrink-0 overflow-hidden text-ellipsis text-primary hover:underline">
									{author.displayName.value}
								</bdi>
							)}
							<span class="min-w-0 overflow-hidden text-ellipsis">@{author.handle.value}</span>
						</Link>

						<VerificationBadge uid={uid} verification={author.verification.value} interactive />

						<span class="pl-dot shrink-0" aria-hidden="true">
							·
						</span>

						<TimeAgo value={record.value.createdAt}>
							{(relative, absolute) => (
								<Link
									to={postPermalink}
									title={absolute()}
									class="pl-time shrink-0 whitespace-nowrap hover:underline"
								>
									{relative()}
								</Link>
							)}
						</TimeAgo>

						<EditedMarker editedAt={post.editedAt.value} post={post} />
					</div>

					{did === uid && (
						<LabelsOnMe
							uid={uid}
							report={{ type: 'post', uri: post.uri, cid: post.cid.value }}
							labels={post.labels.value}
							class="mb-1 mt-1"
						/>
					)}

					<PostContent post={post} causes={causes} ignoreMute={() => props.timelineDid === did} />

					<div class="mt-2 flex flex-wrap items-center gap-1.5 text-de text-primary/85 empty:hidden">
						{(() => {
							const tags = record.value.tags;

							if (!tags || tags.length === 0) {
								return null;
							}

							const length = tags.length;
							const overflowing = length > 3;
							const sliced = overflowing ? tags.slice(0, 3) : tags;

							return [
								...sliced.map((tag) => <PostTag tag={tag} />),
								overflowing && <span class="text-muted-fg">...and {length - 3} more</span>,
							];
						})()}
					</div>

					{props.interactive && (
						<div class="pl-actions flex items-center justify-between gap-3">
							<div class="pl-actions-left flex min-w-0 grow">
								<div class="min-w-0 flex-1">
									<ReplyAction post={post}>
										{(disabled) => (
											<button title="Reply" class={clsx([`pl-btn`, disabled && `opacity-50`])}>
												<MessageCircleIcon class="pl-ic-bubble" />
												<ReplyIcon class="pl-ic-arrow" />
												<span class="pl-count">{formatCount(post.replyCount.value)}</span>
											</button>
										)}
									</ReplyAction>
								</div>

								<div class="min-w-0 flex-1">
									<RepostAction post={post} via={getRepostVia(props.reason)}>
										<button title="Repost or quote" class={clsx([`pl-btn`, viewer.repost.value && `is-repost`])}>
											<Repeat2Icon />
											<span class="pl-count">
												{formatCount(post.repostCount.value + post.quoteCount.value)}
											</span>
										</button>
									</RepostAction>
								</div>

								<div class="min-w-0 flex-1">
									<button
										title={viewer.like.value ? 'Unlike' : 'Like'}
										onClick={() => {
											const next = !viewer.like.value;
											if (next && heart) {
												popOn(heart, 'pl-pop');
											}
											updatePostLike(post, next, getRepostVia(props.reason));
										}}
										class={clsx([`pl-btn`, viewer.like.value && `is-like`])}
									>
										<span ref={heart} class="flex">
											<HeartIcon />
										</span>
										<RollingCount value={post.likeCount.value} />
									</button>
								</div>

								<div class="pl-spacer flex-1" />
							</div>

							<div class="pl-actions-right flex shrink-0 items-center gap-1">
								<button
									title={viewer.bookmarked.value ? `Remove bookmark` : `Bookmark`}
									onClick={() => updatePostBookmark(queryClient, post, !viewer.bookmarked.value)}
									class={clsx([`pl-btn`, viewer.bookmarked.value && `is-bookmark`])}
								>
									<BookmarkIcon />
								</button>

								<ShareButton post={post} />

								<PostOverflowAction post={post} feedback={props.feedback}>
									<button title="More" class="pl-btn">
										<EllipsisIcon />
									</button>
								</PostOverflowAction>
							</div>
						</div>
					)}

					{(() => {
						const status = props.feedback && getFeedFeedbackStatus(props.feedback);

						if (status === 'more') {
							return <p class="mt-2 text-de text-muted-fg">Asked the feed to show more like this</p>;
						} else if (status === 'failed') {
							return <p class="mt-2 text-de text-negative">Couldn't send your feedback to the feed</p>;
						}
					})()}
				</div>
			</div>
		</div>
	);
};

export default Post;

// <PostContent />
interface PostContentProps {
	post: SignalizedPost;
	causes: Accessor<ModerationCause[]>;
	ignoreMute: Accessor<boolean>;
}

const PostContent = ({ post, causes, ignoreMute }: PostContentProps) => {
	const embed = post.embed;
	const record = post.record;

	const ui = createMemo(() => getModerationUI(causes(), ContextContentList));

	return (
		<>
			<ModerationAlerts ui={ui()} class="mt-1" />

			<ContentWarning
				ui={ui()}
				ignoreMute={ignoreMute()}
				containerClass="mt-2"
				innerClass="mt-3"
				children={(() => {
					let content: HTMLDivElement | undefined;
					// Decided in #133: "Show more" expands in place instead of opening the thread.
					const [expanded, setExpanded] = createSignal(false);

					return (
						<>
							<div
								ref={content}
								class={clsx([
									`pl-body mb-0.5 whitespace-pre-wrap break-words`,
									!expanded() && `line-clamp-[12]`,
								])}
							>
								<RichTextRenderer text={record.value.text} facets={record.value.facets} />
							</div>

							<button
								ref={(node) => {
									node.style.display = post.$truncated !== false ? 'block' : 'none';

									createEffect(() => {
										if (expanded()) {
											node.style.display = 'none';
											return;
										}
										const delta = content!.scrollHeight - content!.clientHeight;
										const next = delta > 10 && !!post.record.value.text;

										post.$truncated = next;
										node.style.display = next ? 'block' : 'none';
									});
								}}
								onClick={(ev) => {
									ev.stopPropagation();
									setExpanded(true);
								}}
								class="pl-body text-link hover:underline"
							>
								Show more
							</button>

							{embed.value && <Embed post={post} causes={causes()} />}
						</>
					);
				})()}
			/>
		</>
	);
};
