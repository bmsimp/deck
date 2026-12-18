import UserCheckIcon from 'lucide-solid/icons/user-check';
import { type JSX, createMemo, createSignal } from 'solid-js';

import type { AppBskyFeedDefs, AppBskyFeedThreadgate } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';

import { ContextContentView, ContextProfileMedia, getModerationUI } from '~/api/moderation';
import { moderatePost } from '~/api/moderation/entities/post';
import type { SignalizedPost } from '~/api/stores/posts';
import { getRecordId, getRepoId } from '~/api/utils/misc';

import { formatCount } from '~/utils/intl/number';
import { formatAbsDateTime } from '~/utils/intl/time';
import { clsx } from '~/utils/misc';

import DefaultAvatar from '../../assets/default-user-avatar.svg?url';
import { getModerationOptions, getTranslationPreferences } from '../../globals/shared';
import EditedMarker from '../EditedMarker';
import {
	LINK_LIST,
	LINK_POST_LIKED_BY,
	LINK_POST_QUOTED_BY,
	LINK_POST_REPOSTED_BY,
	LINK_PROFILE,
	Link,
	type Linking,
} from '../Link';
import LiveRing from '../LiveRing';
import RichTextRenderer from '../RichTextRenderer';
import VerificationBadge from '../VerificationBadge';
import Embed from '../embeds/Embed';
import PostActions from '../items/posts/PostActions';
import PostTag from '../items/posts/PostTag';
import ContentWarning from '../moderation/ContentWarning';
import LabelsOnMe from '../moderation/LabelsOnMe';
import ModerationAlerts from '../moderation/ModerationAlerts';

import PostTranslation, { needTranslation } from './posts/PostTranslation';

export interface PermalinkPostProps {
	/** Expected to be static */
	post: SignalizedPost;
}

const PermalinkPost = (props: PermalinkPostProps) => {
	const [showTl, setShowTl] = createSignal(false);

	const post = props.post;

	const author = post.author;
	const record = post.record;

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

	// The thread's main post keeps its own layout in every density (bmsimp/deck#139)
	return (
		<div data-density="comfortable" class="pl-[18px] pr-[15px] pt-3">
			<div class="relative mb-3 flex items-center gap-3 text-post text-muted-fg">
				<Link
					to={{ type: LINK_PROFILE, actor: did }}
					class="pointer-events-none inline-flex min-w-0 max-w-full items-center gap-3"
				>
					<div class="relative">
						<div class="pointer-events-auto relative z-2 h-[42px] w-[42px] shrink-0 overflow-hidden rounded-full bg-muted-fg hover:opacity-80">
							<img
								src={author.avatar.value || DefaultAvatar}
								class={clsx(['h-full w-full object-cover', !!author.avatar.value && shouldBlurAvatar() && `blur`])}
							/>
							<LiveRing uid={uid} did={did} status={author.status.value} label />
						</div>
					</div>

					<span class="group pointer-events-auto block max-w-full overflow-hidden text-ellipsis whitespace-nowrap">
						<bdi class="overflow-hidden text-ellipsis group-hover:underline">
							<span class="text-anchor font-semibold text-primary">{author.displayName.value}</span>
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

			<ModerationAlerts ui={ui()} compact class="mb-2" />

			<ContentWarning ui={ui()} ignoreMute containerClass="mb-3" outerClass="mb-3" innerClass="mt-2">
				<div class="overflow-hidden whitespace-pre-wrap break-words text-anchor leading-anchor empty:hidden">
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

				{post.embed.value && <Embed post={post} causes={causes()} />}
			</ContentWarning>

			<div class="mb-3 flex flex-wrap gap-1.5 text-de text-primary/85 empty:hidden">
				{record.value.tags?.map((tag) => (
					<PostTag tag={tag} />
				))}
			</div>

			<div class="mb-3 text-meta text-muted-fg">
				<span>{formatAbsDateTime(record.value.createdAt)}</span>
				<EditedMarker editedAt={post.editedAt.value} post={post} />
			</div>

			{(() => {
				// Zero totals are hidden, and so is the row when they all are
				const totals: [count: number, label: string, to: Linking][] = [
					[post.repostCount.value, `Reposts`, { type: LINK_POST_REPOSTED_BY, actor: did, rkey: rkey() }],
					[post.quoteCount.value, `Quotes`, { type: LINK_POST_QUOTED_BY, actor: did, rkey: rkey() }],
					[post.likeCount.value, `Likes`, { type: LINK_POST_LIKED_BY, actor: did, rkey: rkey() }],
				];

				const shown = totals.filter(([count]) => count > 0);

				if (shown.length > 0) {
					return (
						<>
							<hr class="border-divider" />

							<div class="flex flex-wrap gap-4 py-3 text-post">
								{shown.map(([count, label, to]) => (
									<Link to={to} class="hover:underline">
										<span class="font-semibold">{formatCount(count)}</span>{' '}
										<span class="text-muted-fg">{label}</span>
									</Link>
								))}
							</div>
						</>
					);
				}
			})()}

			<hr class="border-divider" />

			<PostActions post={post} onTranslate={() => setShowTl(true)} big />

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
							<UserCheckIcon class="mt-2 shrink-0 text-2xl" />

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
