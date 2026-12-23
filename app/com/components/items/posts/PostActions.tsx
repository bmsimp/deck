import BookmarkIcon from 'lucide-solid/icons/bookmark';
import CheckIcon from 'lucide-solid/icons/check';
import EllipsisIcon from 'lucide-solid/icons/ellipsis';
import HeartIcon from 'lucide-solid/icons/heart';
import Repeat2Icon from 'lucide-solid/icons/repeat-2';
import ReplyIcon from 'lucide-solid/icons/reply';
import ShareIcon from 'lucide-solid/icons/share';
import { createEffect, createSignal, on, onCleanup } from 'solid-js';

import type { ComAtprotoRepoStrongRef } from '@atcute/atproto';
import { useQueryClient } from '@mary/solid-query';

import { updatePostBookmark } from '~/api/mutations/bookmark-post';
import type { FeedFeedbackTarget } from '~/api/mutations/feed-feedback';
import { updatePostLike } from '~/api/mutations/like-post';
import type { SignalizedPost } from '~/api/stores/posts';
import { getRecordId } from '~/api/utils/misc';

import { formatCount } from '~/utils/intl/number';
import { clsx } from '~/utils/misc';

import PostOverflowAction from './PostOverflowAction';
import ReplyAction from './ReplyAction';
import RepostAction from './RepostAction';

export interface PostActionsProps {
	post: SignalizedPost;
	/** Repost the post was seen through, set as the `via` of a like or repost */
	via?: ComAtprotoRepoStrongRef.Main;
	/** Where to send feedback about the post, if it's shown by a feed that accepts it */
	feedback?: FeedFeedbackTarget;
	onTranslate?: () => void;
	/**
	 * The thread main post's bar: 22px icons and no counts, since its totals row
	 * shows them.
	 */
	big?: boolean;
}

/** A post's action bar, Bluesky's layout decided in bmsimp/deck#130. */
const PostActions = (props: PostActionsProps) => {
	const queryClient = useQueryClient();

	const post = props.post;
	const viewer = post.viewer;
	const big = props.big;

	const button = `flex items-center gap-1 rounded-full p-[--action-pad] text-meta leading-4 hover:bg-muted disabled:opacity-50`;
	const icon = big ? `h-[22px] w-[22px] shrink-0` : `h-[18px] w-[18px] shrink-0`;

	let heart: HTMLSpanElement | undefined;

	const toggleLike = () => {
		const next = !viewer.like.value;

		if (next && heart) {
			// Restart the pop, in case it's still running from a quick unlike and like
			heart.classList.remove('motion-safe:animate-like-pop');
			void heart.offsetWidth;
			heart.classList.add('motion-safe:animate-like-pop');
		}

		updatePostLike(post, next, props.via);
	};

	return (
		<div
			class={clsx([
				`ml-[calc(-1*(var(--action-pad)+1px))] mt-[--actions-mt] flex items-center justify-between gap-3 text-action`,
				big && `py-1.5`,
			])}
		>
			<div class="flex min-w-0 max-w-[320px] grow">
				<div class="min-w-0 flex-1">
					<ReplyAction post={post}>
						{(disabled) => (
							<button title="Reply" class={clsx([button, disabled && `opacity-50`])}>
								<ReplyIcon class={icon} />
								{!big && post.replyCount.value > 0 && <span>{formatCount(post.replyCount.value)}</span>}
							</button>
						)}
					</ReplyAction>
				</div>

				<div class="min-w-0 flex-1">
					<RepostAction post={post} via={props.via}>
						<button
							title="Repost or quote"
							class={clsx([button, viewer.repost.value && `font-semibold text-positive`])}
						>
							<Repeat2Icon class={icon} />
							{(() => {
								const count = post.repostCount.value + post.quoteCount.value;
								if (!big && count > 0) {
									return <span>{formatCount(count)}</span>;
								}
							})()}
						</button>
					</RepostAction>
				</div>

				<div class="min-w-0 flex-1">
					<button
						title={viewer.like.value ? `Unlike` : `Like`}
						onClick={toggleLike}
						class={clsx([button, viewer.like.value && `font-semibold text-like`])}
					>
						<span ref={heart} class="flex">
							<HeartIcon class={clsx([icon, viewer.like.value && `fill-current`])} />
						</span>
						{!big && <RollingCount value={post.likeCount.value} />}
					</button>
				</div>

				<div class="flex-1" />
			</div>

			<div class={clsx([`flex shrink-0 items-center`, big ? `gap-2` : `gap-1`])}>
				<button
					title={viewer.bookmarked.value ? `Remove bookmark` : `Bookmark`}
					onClick={() => updatePostBookmark(queryClient, post, !viewer.bookmarked.value)}
					class={clsx([button, viewer.bookmarked.value && `text-link`])}
				>
					<BookmarkIcon class={clsx([icon, viewer.bookmarked.value && `fill-current`])} />
				</button>

				<ShareAction post={post} class={button} iconClass={icon} />

				<PostOverflowAction post={post} feedback={props.feedback} onTranslate={props.onTranslate}>
					<button title="More" class={button}>
						<EllipsisIcon class={icon} />
					</button>
				</PostOverflowAction>
			</div>
		</div>
	);
};

export default PostActions;

/** A count that rolls up or down to its new value. Hidden at 0. */
const RollingCount = (props: { value: number }) => {
	const [previous, setPrevious] = createSignal<number>();
	const [up, setUp] = createSignal(true);

	let timer: ReturnType<typeof setTimeout> | undefined;
	onCleanup(() => clearTimeout(timer));

	createEffect(
		on(
			() => props.value,
			(next, old) => {
				if (old === undefined || next === old) {
					return;
				}

				setUp(next > old);
				setPrevious(old);

				clearTimeout(timer);
				timer = setTimeout(() => setPrevious(undefined), 300);
			},
			{ defer: true },
		),
	);

	return (
		<span
			class={clsx([`inline-grid overflow-hidden`, props.value === 0 && previous() === undefined && `hidden`])}
		>
			{previous() !== undefined && (
				<span
					aria-hidden="true"
					class={clsx([
						`hidden [grid-area:1/1] motion-safe:block`,
						up() ? `motion-safe:animate-count-out-up` : `motion-safe:animate-count-out-down`,
					])}
				>
					{formatCount(previous()!)}
				</span>
			)}
			<span
				class={clsx([
					`[grid-area:1/1]`,
					previous() !== undefined &&
						(up() ? `motion-safe:animate-count-in-up` : `motion-safe:animate-count-in-down`),
				])}
			>
				{formatCount(props.value)}
			</span>
		</span>
	);
};

/** Copies the post's bsky.app link, and shows a check for a moment. */
const ShareAction = (props: { post: SignalizedPost; class: string; iconClass: string }) => {
	const [copied, setCopied] = createSignal(false);

	let timer: ReturnType<typeof setTimeout> | undefined;
	onCleanup(() => clearTimeout(timer));

	const copy = async () => {
		const post = props.post;
		const url = `https://bsky.app/profile/${post.author.did}/post/${getRecordId(post.uri)}`;

		try {
			await navigator.clipboard.writeText(url);
		} catch {
			return;
		}

		setCopied(true);
		clearTimeout(timer);
		timer = setTimeout(() => setCopied(false), 1_500);
	};

	return (
		<button title={copied() ? `Link copied` : `Copy link to post`} onClick={copy} class={props.class}>
			{copied() ? <CheckIcon class={props.iconClass} /> : <ShareIcon class={props.iconClass} />}
		</button>
	);
};
