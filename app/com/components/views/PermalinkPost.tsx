import { type JSX, createMemo, createSignal } from 'solid-js';

import type { AppBskyFeedDefs, AppBskyFeedThreadgate } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';
import { useQueryClient } from '@mary/solid-query';

import { ContextContentView, ContextProfileMedia, getModerationUI } from '~/api/moderation';
import { moderatePost } from '~/api/moderation/entities/post';
import { updatePostBookmark } from '~/api/mutations/bookmark-post';
import { updatePostLike } from '~/api/mutations/like-post';
import type { SignalizedPost } from '~/api/stores/posts';
import { getRecordId, getRepoId } from '~/api/utils/misc';

import { formatAbsDateTime } from '~/utils/intl/time';
import { clsx } from '~/utils/misc';

import DefaultAvatar from '../../assets/default-user-avatar.svg?url';
import { getModerationOptions, getTranslationPreferences } from '../../globals/shared';
import AccountCheckIcon from '../../icons/baseline-account-check';
import BookmarkLucide from 'lucide-solid/icons/bookmark';
import EllipsisLucide from 'lucide-solid/icons/ellipsis';
import HeartLucide from 'lucide-solid/icons/heart';
import MessageCircleLucide from 'lucide-solid/icons/message-circle';
import Repeat2Lucide from 'lucide-solid/icons/repeat-2';
import ReplyLucide from 'lucide-solid/icons/reply';

import { ShareButton, formatCount, popOn } from '../items/prototype/proto-bits';
import EditedMarker from '../EditedMarker';
import {
	LINK_LIST,
	LINK_POST_LIKED_BY,
	LINK_POST_QUOTED_BY,
	LINK_POST_REPOSTED_BY,
	LINK_PROFILE,
	Link,
} from '../Link';
import LiveRing from '../LiveRing';
import RichTextRenderer from '../RichTextRenderer';
import VerificationBadge from '../VerificationBadge';
import Embed from '../embeds/Embed';
import PostOverflowAction from '../items/posts/PostOverflowAction';
import PostTag from '../items/posts/PostTag';
import ReplyAction from '../items/posts/ReplyAction';
import RepostAction from '../items/posts/RepostAction';
import ContentWarning from '../moderation/ContentWarning';
import LabelsOnMe from '../moderation/LabelsOnMe';
import ModerationAlerts from '../moderation/ModerationAlerts';

import PostTranslation, { needTranslation } from './posts/PostTranslation';

export interface PermalinkPostProps {
	/** Expected to be static */
	post: SignalizedPost;
}

const PermalinkPost = (props: PermalinkPostProps) => {
	const queryClient = useQueryClient();
	const [showTl, setShowTl] = createSignal(false);

	const post = props.post;

	const author = post.author;
	const record = post.record;
	const viewer = post.viewer;

	const did = author.did;
	const uid = author.uid;

	const causes = createMemo(() => moderatePost(post, getModerationOptions(uid)));
	const ui = createMemo(() => getModerationUI(causes(), ContextContentView));

	const shouldBlurAvatar = createMemo(() => {
		const ui = getModerationUI(causes(), ContextProfileMedia);
		return ui.b.length > 0;
	});

	const rkey = () => {
		return getRecordId(post.uri);
	};

	return (
		<div class="pl-post pt-3">
			<div class="relative mb-3 flex items-center gap-3 text-[15px] leading-5 text-muted-fg">
				<Link
					to={{ type: LINK_PROFILE, actor: did }}
					class="pointer-events-none inline-flex min-w-0 max-w-full items-center gap-3"
				>
					<div class="relative">
						<div class="pointer-events-auto pl-avatar relative z-2 shrink-0 overflow-hidden rounded-full bg-muted-fg hover:opacity-80">
							<img
								src={author.avatar.value || DefaultAvatar}
								class={clsx(['h-full w-full', !!author.avatar.value && shouldBlurAvatar() && `blur`])}
							/>
							<LiveRing uid={uid} did={did} status={author.status.value} label />
						</div>
					</div>

					<span class="group pointer-events-auto block max-w-full overflow-hidden text-ellipsis whitespace-nowrap">
						<bdi class="overflow-hidden text-ellipsis group-hover:underline">
							<span class="text-[16.9px] font-semibold text-primary">{author.displayName.value}</span>
						</bdi>
						<span class="block overflow-hidden text-ellipsis whitespace-nowrap">@{author.handle.value}</span>
					</span>
				</Link>

				<VerificationBadge
					uid={uid}
					verification={author.verification.value}
					interactive
					class="-ml-2 mt-0.5 self-start"
				/>
			</div>

			{did === uid && (
				<LabelsOnMe
					uid={uid}
					report={{ type: 'post', uri: post.uri, cid: post.cid.value }}
					labels={post.labels.value}
					class="mb-1"
				/>
			)}

			<ModerationAlerts ui={ui()} class="mb-2" />

			<ContentWarning ui={ui()} ignoreMute containerClass="mb-3" outerClass="mb-3" innerClass="mt-2">
				<div class="overflow-hidden whitespace-pre-wrap break-words text-[16.9px] leading-[23px] empty:hidden">
					<RichTextRenderer text={record.value.text} facets={record.value.facets} />
				</div>

				{(() => {
					if (showTl()) {
						return <PostTranslation post={post} />;
					}

					if (needTranslation(post, getTranslationPreferences())) {
						return (
							<button onClick={() => setShowTl(true)} class="mt-1 text-sm text-link hover:underline">
								Translate post
							</button>
						);
					}

					return null;
				})()}

				{post.embed.value && <Embed post={post} causes={causes()} large />}
			</ContentWarning>

			<div class="mb-3 flex flex-wrap gap-1.5 text-de text-primary/85 empty:hidden">
				{record.value.tags?.map((tag) => (
					<PostTag tag={tag} />
				))}
			</div>

			<div class="mb-3 text-[13.1px] text-muted-fg">
				<span>{formatAbsDateTime(record.value.createdAt)}</span>
				<EditedMarker editedAt={post.editedAt.value} post={post} />
			</div>

			<hr class="border-divider" />

			<div class="flex flex-wrap gap-4 py-3 text-[15px] empty:hidden">
				{post.repostCount.value > 0 && (
					<Link to={{ type: LINK_POST_REPOSTED_BY, actor: did, rkey: rkey() }} class="hover:underline">
						<span class="font-semibold">{formatCount(post.repostCount.value)}</span>{' '}
						<span class="text-muted-fg">Reposts</span>
					</Link>
				)}

				{post.quoteCount.value > 0 && (
					<Link to={{ type: LINK_POST_QUOTED_BY, actor: did, rkey: rkey() }} class="hover:underline">
						<span class="font-semibold">{formatCount(post.quoteCount.value)}</span>{' '}
						<span class="text-muted-fg">Quotes</span>
					</Link>
				)}

				{post.likeCount.value > 0 && (
					<Link to={{ type: LINK_POST_LIKED_BY, actor: did, rkey: rkey() }} class="hover:underline">
						<span class="font-semibold">{formatCount(post.likeCount.value)}</span>{' '}
						<span class="text-muted-fg">Likes</span>
					</Link>
				)}
			</div>

			<hr class="border-divider" />

			{/* PROTOTYPE (#130): Bluesky's "big" controls, no counts (they're in the totals row above) */}
			<div class="pl-actions pl-actions-big flex items-center justify-between gap-3 py-1.5">
				<div class="pl-actions-left flex min-w-0 grow">
					<div class="flex-1">
						<ReplyAction post={post}>
							{(disabled) => (
								<button title="Reply" class={/* @once */ clsx([`pl-btn`, disabled && `opacity-50`])}>
									<MessageCircleLucide class="pl-ic-bubble" />
									<ReplyLucide class="pl-ic-arrow" />
								</button>
							)}
						</ReplyAction>
					</div>
					<div class="flex-1">
						<RepostAction post={post}>
							<button title="Repost or quote" class={clsx([`pl-btn`, viewer.repost.value && `is-repost`])}>
								<Repeat2Lucide />
							</button>
						</RepostAction>
					</div>
					<div class="flex-1">
						<button
							title={viewer.like.value ? 'Unlike' : 'Like'}
							onClick={(ev) => {
								const next = !post.viewer.like.value;
								if (next) {
									popOn(ev.currentTarget.firstElementChild as HTMLElement, 'pl-pop');
								}
								updatePostLike(post, next);
							}}
							class={clsx([`pl-btn`, viewer.like.value && `is-like`])}
						>
							<span class="flex">
								<HeartLucide />
							</span>
						</button>
					</div>
					<div class="flex-1" />
				</div>
				<div class="flex shrink-0 items-center gap-2">
					<button
						title={viewer.bookmarked.value ? `Remove bookmark` : `Bookmark`}
						onClick={() => updatePostBookmark(queryClient, post, !viewer.bookmarked.value)}
						class={clsx([`pl-btn`, viewer.bookmarked.value && `is-bookmark`])}
					>
						<BookmarkLucide />
					</button>
					<ShareButton post={post} />
					<PostOverflowAction post={post} onTranslate={() => setShowTl(true)}>
						<button title="More" class="pl-btn">
							<EllipsisLucide />
						</button>
					</PostOverflowAction>
				</div>
			</div>

			{(() => {
				const threadgate = unwrapThreadgateRecord(post.threadgate.value);
				if (threadgate) {
					const { follow, follower, mention, lists } = threadgate;

					const nodes: JSX.Element[] = [];
					const handle = `@${author.handle.value}`;

					if (follow && mention) {
						nodes.push(`Users ${handle} follows or mentioned can reply`);
					} else if (follow) {
						nodes.push(`${handle}'s follows can reply`);
					} else if (mention) {
						nodes.push(`Users mentioned can reply`);
					}

					if (follower) {
						nodes.push(`${handle}'s followers can reply`);
					}

					if (lists && lists.length > 0) {
						const children: JSX.Element = [];

						for (let idx = 0, len = lists.length; idx < len; idx++) {
							const list = lists[idx];

							const uri = list.uri;
							const actor = getRepoId(uri) as Did;
							const rkey = getRecordId(uri);

							if (idx !== 0) {
								children.push(idx !== len - 1 ? `, ` : ` and `);
							}

							children.push(
								<Link to={{ type: LINK_LIST, actor: actor, rkey: rkey }} class="font-bold hover:underline">
									{/* @once */ list.name}
								</Link>,
							);
						}

						nodes.push([`Users in `, ...children, ` can reply`]);
					}

					if (nodes.length === 0) {
						nodes.push(`Replies to this thread are disabled`);
					}

					return (
						<div class="mb-4 flex min-w-0 gap-4 rounded bg-accent/20 px-4 py-3">
							<AccountCheckIcon class="mt-2 shrink-0 text-2xl" />

							<div class="text-sm">
								<p class="font-bold">Who can reply?</p>

								{
									/* @once */ nodes.length > 1 ? (
										<ul class="ml-4 mt-1 flex list-disc flex-col gap-1">
											{
												/* @once */ nodes.map((str) => (
													<li>{str}</li>
												))
											}
										</ul>
									) : (
										<p>{nodes[0]}</p>
									)
								}
							</div>
						</div>
					);
				}
			})()}
		</div>
	);
};

export default PermalinkPost;

const unwrapThreadgateRecord = (threadgate?: AppBskyFeedDefs.ThreadgateView) => {
	if (!threadgate) {
		return null;
	}

	const record = threadgate.record as AppBskyFeedThreadgate.Main;
	const rules = record.allow;

	if (!rules) {
		return null;
	}

	let mention = false;
	let follow = false;
	let follower = false;
	let lists = threadgate.lists;

	for (let idx = 0, len = rules.length; idx < len; idx++) {
		const rule = rules[idx];
		const type = rule.$type;

		if (type === 'app.bsky.feed.threadgate#followingRule') {
			follow = true;
		} else if (type === 'app.bsky.feed.threadgate#followerRule') {
			follower = true;
		} else if (type === 'app.bsky.feed.threadgate#mentionRule') {
			mention = true;
		}
	}

	return {
		mention: mention,
		follow: follow,
		follower: follower,
		lists: lists,
	};
};
