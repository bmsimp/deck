import CornerDownRightIcon from 'lucide-solid/icons/corner-down-right';
import PinIcon from 'lucide-solid/icons/pin';
import Repeat2Icon from 'lucide-solid/icons/repeat-2';
import { type Accessor, type JSX, createEffect, createMemo, createSignal } from 'solid-js';

import type { Did } from '@atcute/lexicons';

import type { SignalizedTimelineItem } from '~/api/models/timeline';
import {
	ContextContentList,
	ContextProfileMedia,
	type ModerationCause,
	getModerationUI,
} from '~/api/moderation';
import { moderatePost } from '~/api/moderation/entities/post';
import { type FeedFeedbackTarget, getFeedFeedbackStatus } from '~/api/mutations/feed-feedback';
import type { SignalizedPost } from '~/api/stores/posts';
import { getRecordId } from '~/api/utils/misc';
import { getRepostVia } from '~/api/utils/via';

import { isElementAltClicked, isElementClicked } from '~/utils/interaction';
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

import PostActions from './posts/PostActions';
import PostTag from './posts/PostTag';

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

const isMobile = import.meta.env.VITE_MODE === 'mobile';

const REASON_ICON = `h-[13px] w-[13px]`;

const Post = (props: PostProps) => {
	const linking = useLinking();

	const post = props.post;

	const author = post.author;
	const record = post.record;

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

		linking.navigate(postPermalink, isElementAltClicked(ev));
	};

	const reasonRow = (icon: JSX.Element, label: JSX.Element) => (
		<div class="-mt-0.5 mb-1 flex min-w-0 items-center pl-[calc(var(--post-avatar)+var(--post-gap))] text-meta font-medium leading-reason text-muted-fg">
			<span class="-ml-4 mr-[3px] flex shrink-0">{icon}</span>
			{label}
		</div>
	);

	return (
		<div
			tabindex={props.interactive ? 0 : undefined}
			onClick={handleClick}
			onAuxClick={handleClick}
			onKeyDown={handleClick}
			class={clsx([
				`relative border-divider pl-[--post-pad-l] pr-[--post-pad-r] outline-2 -outline-offset-2 outline-primary focus-visible:outline`,
				!props.next && `border-b`,
				props.interactive && `transition-colors duration-[120ms] hover:bg-[rgb(var(--muted)/var(--post-hover))]`,
			])}
		>
			{(() => {
				if (props.highlight) {
					return <div class="absolute bottom-0 left-0 top-0 w-1 bg-link/60"></div>;
				}
			})()}

			<div class="pt-[--post-pad-t]">
				{(() => {
					const reason = props.reason;

					if (reason?.$type === 'app.bsky.feed.defs#reasonRepost') {
						return reasonRow(
							<Repeat2Icon class={REASON_ICON} />,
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
						return reasonRow(<PinIcon class={REASON_ICON} />, <span>Pinned</span>);
					}
				})()}

				{(() => {
					const prev = props.prev;
					const parent = props.parent;

					if (!prev) {
						if (parent) {
							return reasonRow(
								<CornerDownRightIcon class={REASON_ICON} />,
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
								<CornerDownRightIcon class={REASON_ICON} />,
								<Link to={postPermalink} class="flex min-w-0 hover:underline">
									Show full thread
								</Link>,
							);
						}
					}
				})()}
			</div>

			<div class="flex gap-[--post-gap]">
				<div class="relative flex shrink-0 flex-col items-center">
					{(() => {
						if (props.prev) {
							// Meets the line coming down from the post above, stopping 4px short of the avatar
							return (
								<div class="absolute left-1/2 top-[calc(-1*var(--post-pad-t))] h-[calc(var(--post-pad-t)-4px)] w-0.5 -translate-x-1/2 rounded-full bg-thread" />
							);
						}
					})()}

					<Link to={authorPermalink} class="relative h-[--post-avatar] w-[--post-avatar] overflow-hidden rounded-full hover:opacity-80">
						<img
							src={author.avatar.value || DefaultAvatar}
							class={clsx([`h-full w-full object-cover`, !!author.avatar.value && shouldBlurAvatar() && `blur`])}
						/>
						<LiveRing uid={uid} did={did} status={author.status.value} label />
					</Link>

					{(() => {
						if (props.next) {
							return <div class="mt-1 w-0.5 grow rounded-full bg-thread" />;
						}
					})()}
				</div>

				<div class="min-w-0 grow pb-[--post-pad-b]">
					<div class="flex items-center gap-1 overflow-hidden pb-0.5 text-post text-muted-fg">
						{(() => {
							const children = [
								author.displayName.value && (
									<bdi class="min-w-0 max-w-[70%] shrink-0 overflow-hidden text-ellipsis font-semibold text-primary group-hover:underline">
										{author.displayName.value}
									</bdi>
								),
								<span class="min-w-0 overflow-hidden text-ellipsis">@{author.handle.value}</span>,
							];

							if (isMobile) {
								return <span class="group flex min-w-0 gap-1 overflow-hidden whitespace-nowrap">{children}</span>;
							}

							return (
								<Link
									tabindex={-1}
									to={authorPermalink}
									class="group flex min-w-0 gap-1 overflow-hidden whitespace-nowrap text-left"
								>
									{children}
								</Link>
							);
						})()}

						<VerificationBadge uid={uid} verification={author.verification.value} interactive />

						<span aria-hidden="true" class="shrink-0">
							·
						</span>

						<TimeAgo value={record.value.createdAt}>
							{(relative, absolute) => (
								<Link to={postPermalink} title={absolute()} class="shrink-0 whitespace-nowrap hover:underline">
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

					{(() => {
						if (props.interactive) {
							return <PostActions post={post} via={getRepostVia(props.reason)} feedback={props.feedback} />;
						}
					})()}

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
			<ModerationAlerts ui={ui()} compact class="mt-1" />

			<ContentWarning
				ui={ui()}
				ignoreMute={ignoreMute()}
				containerClass="mt-2"
				innerClass="mt-3"
				children={(() => {
					let content: HTMLDivElement | undefined;

					// "Show more" expands the post in place, keeping the clamp in feeds (bmsimp/deck#133)
					const [expanded, setExpanded] = createSignal(false);

					return (
						<>
							<div
								ref={content}
								class={clsx([`mb-0.5 whitespace-pre-wrap break-words text-post`, !expanded() && `line-clamp-[12]`])}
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
								onClick={() => setExpanded(true)}
								class="text-post text-link hover:underline"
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
