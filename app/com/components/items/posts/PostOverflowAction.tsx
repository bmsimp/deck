import CopyIcon from 'lucide-solid/icons/copy';
import ExternalLinkIcon from 'lucide-solid/icons/external-link';
import EyeIcon from 'lucide-solid/icons/eye';
import EyeOffIcon from 'lucide-solid/icons/eye-off';
import LanguagesIcon from 'lucide-solid/icons/languages';
import LinkIcon from 'lucide-solid/icons/link';
import LockIcon from 'lucide-solid/icons/lock';
import PencilIcon from 'lucide-solid/icons/pencil';
import PinIcon from 'lucide-solid/icons/pin';
import QuoteIcon from 'lucide-solid/icons/quote';
import ThumbsDownIcon from 'lucide-solid/icons/thumbs-down';
import ThumbsUpIcon from 'lucide-solid/icons/thumbs-up';
import TrashIcon from 'lucide-solid/icons/trash';
import TriangleExclamationPointIcon from 'lucide-solid/icons/triangle-exclamation-point';
import Volume2Icon from 'lucide-solid/icons/volume-2';
import VolumeXIcon from 'lucide-solid/icons/volume-x';
import { type JSX, Show, createMemo, lazy } from 'solid-js';

import type { Did } from '@atcute/lexicons';
import { type QueryClient, useQueryClient } from '@mary/solid-query';

import { multiagent } from '~/api/globals/agent.ts';
import { isProfileTempMuted } from '~/api/moderation';
import { createEditTimeLeft } from '~/api/mutations/edit-post';
import {
	type FeedFeedbackKind,
	type FeedFeedbackTarget,
	sendFeedFeedback,
} from '~/api/mutations/feed-feedback';
import { getProfileMute } from '~/api/mutations/mute-profile';
import { isThreadMuted, updateThreadMute } from '~/api/mutations/mute-thread';
import { updatePostPin } from '~/api/mutations/pin-post';
import { getProfileKey } from '~/api/queries/get-profile';
import type { getTimelineKey } from '~/api/queries/get-timeline';
import { serializeRichText } from '~/api/richtext/utils';
import { isReplyHidden } from '~/api/stores/hidden-replies';
import type { SignalizedPost } from '~/api/stores/posts';
import { getRecordId, getRepoId } from '~/api/utils/misc';
import { formatEditTimeLeft } from '~/api/utils/post-edit';
import { getQuotedPost } from '~/api/utils/quote';

import { openModal } from '../../../globals/modals';
import { getModerationOptions } from '../../../globals/shared';
import { MenuItem, MenuItemIcon, MenuRoot } from '../../../primitives/menu';
import { Flyout } from '../../Flyout';

const DeletePostConfirmDialog = lazy(() => import('../../dialogs/DeletePostConfirmDialog'));
const EditPostDialog = lazy(() => import('../../dialogs/EditPostDialog'));
const DetachQuoteDialog = lazy(() => import('../../dialogs/DetachQuoteDialog'));
const FeedFeedbackReauthDialog = lazy(() => import('../../dialogs/FeedFeedbackReauthDialog'));
const HideReplyDialog = lazy(() => import('../../dialogs/HideReplyDialog'));
const InteractionSettingsDialog = lazy(() => import('../../dialogs/InteractionSettingsDialog'));
const MuteConfirmDialog = lazy(() => import('../../dialogs/MuteConfirmDialog'));
const ReportDialog = lazy(() => import('../../dialogs/ReportDialog'));
const SilenceConfirmDialog = lazy(() => import('../../dialogs/SilenceConfirmDialog'));

export interface PostOverflowActionProps {
	post: SignalizedPost;
	/** Where to send feedback about the post, if it's shown by a feed that accepts it */
	feedback?: FeedFeedbackTarget;
	onTranslate?: () => void;
	/** Offer to copy the post's link, where there's no share button beside the menu */
	copyLink?: boolean;
	children: JSX.Element;
}

// The profile record write reaches the AppView a little after putRecord returns.
const INDEXING_DELAY = 3_000;

const refreshPinnedPost = async (queryClient: QueryClient, did: Did) => {
	await new Promise((resolve) => setTimeout(resolve, INDEXING_DELAY));

	await Promise.allSettled([
		queryClient.invalidateQueries({ queryKey: getProfileKey(did, did) }),
		queryClient.invalidateQueries({
			queryKey: ['getTimeline', did],
			predicate: (query) => {
				const [, , params] = query.queryKey as ReturnType<typeof getTimelineKey>;
				return params.type === 'profile' && params.actor === did;
			},
		}),
	]);
};

const sendFeedback = async (target: FeedFeedbackTarget, kind: FeedFeedbackKind) => {
	const result = await sendFeedFeedback(target, kind);

	if (result === 'not-permitted') {
		openModal(() => <FeedFeedbackReauthDialog uid={target.uid} />);
	}
};

/** Shown while the post can still be edited, with the time that's left. */
const EditPostItem = (props: { post: SignalizedPost; onClick: () => void }) => {
	const post = props.post;

	const timeLeft = createEditTimeLeft(post);

	return (
		<Show when={timeLeft() > 0}>
			<button onClick={props.onClick} class={/* @once */ MenuItem()}>
				<PencilIcon class={/* @once */ MenuItemIcon()} />
				<span class="grow">Edit post</span>
				<span class="text-de text-muted-fg">{formatEditTimeLeft(timeLeft())} left</span>
			</button>
		</Show>
	);
};

const PostOverflowAction = (props: PostOverflowActionProps) => {
	const queryClient = useQueryClient();
	const onTranslate = props.onTranslate;

	return (() => {
		const post = props.post;
		const author = post.author;

		const authorDid = author.did;

		const isSameAuthor = post.uid === authorDid;
		const isOwnAccount = createMemo(() => multiagent.accounts.some((account) => account.did === authorDid));

		const tempMuted = createMemo(() => isProfileTempMuted(getModerationOptions(author.uid), author.did));
		const muted = () => author.viewer.muted.value;
		const muteScoped = () => !muted() && getProfileMute(author) !== 'none';

		const threadMuted = createMemo(() => isThreadMuted(post));
		const pinned = () => post.viewer.pinned.value ?? false;

		/** The thread that it's a reply to, if that's ours and the reply isn't */
		const ownThreadUri = createMemo(() => {
			const root = post.record.value.reply?.root.uri;
			return root && !isSameAuthor && getRepoId(root) === post.uid ? root : undefined;
		});

		const ownQuotedPost = createMemo(() => {
			const quoted = getQuotedPost(post.embed.value);
			return quoted && getRepoId(quoted.uri) === post.uid ? quoted : undefined;
		});

		const getPostUrl = () => {
			return `https://bsky.app/profile/${author.did}/post/${getRecordId(post.uri)}`;
		};

		const separator = () => <hr class="mx-2 my-1 border-divider" />;

		// Bluesky's grouping: separated sections, and the destructive item last, in red
		return (
			<Flyout button={props.children} placement="bottom-end">
				{({ close, menuProps }) => (
					<div {...menuProps} class={/* @once */ MenuRoot()}>
						{onTranslate && (
							<button
								onClick={() => {
									close();
									onTranslate();
								}}
								class={/* @once */ MenuItem()}
							>
								<LanguagesIcon class={/* @once */ MenuItemIcon()} />
								<span>Translate post</span>
							</button>
						)}

						<button
							onClick={() => {
								close();

								const record = post.record.value;
								const serialized = serializeRichText(record.text, record.facets, true);

								navigator.clipboard.writeText(serialized);
							}}
							class={/* @once */ MenuItem()}
						>
							<CopyIcon class={/* @once */ MenuItemIcon()} />
							<span>Copy post text</span>
						</button>

						{props.copyLink && (
							<button
								onClick={() => {
									close();
									navigator.clipboard.writeText(getPostUrl());
								}}
								class={/* @once */ MenuItem()}
							>
								<LinkIcon class={/* @once */ MenuItemIcon()} />
								<span>Copy bsky.app link to post</span>
							</button>
						)}

						<a href={getPostUrl()} target="_blank" onClick={close} class={/* @once */ MenuItem()}>
							<ExternalLinkIcon class={/* @once */ MenuItemIcon()} />
							<span>Open in Bluesky app</span>
						</a>

						{(() => {
							const feedback = props.feedback;

							if (feedback) {
								return (
									<>
										{separator()}

										<button
											onClick={() => {
												close();
												sendFeedback(feedback, 'more');
											}}
											class={/* @once */ MenuItem()}
										>
											<ThumbsUpIcon class={/* @once */ MenuItemIcon()} />
											<span>Show more like this</span>
										</button>

										<button
											onClick={() => {
												close();
												sendFeedback(feedback, 'less');
											}}
											class={/* @once */ MenuItem()}
										>
											<ThumbsDownIcon class={/* @once */ MenuItemIcon()} />
											<span>Show less like this</span>
										</button>
									</>
								);
							}
						})()}

						{(() => {
							const threadUri = ownThreadUri();
							const quoted = ownQuotedPost();

							if (!isSameAuthor && !threadUri && !quoted) {
								return;
							}

							return (
								<>
									{separator()}

									{isSameAuthor && (
										<button
											onClick={() => {
												close();
												updatePostPin(post, !pinned()).then(() => refreshPinnedPost(queryClient, authorDid));
											}}
											class={/* @once */ MenuItem()}
										>
											<PinIcon class={/* @once */ MenuItemIcon()} />
											<span>{!pinned() ? `Pin to profile` : `Unpin from profile`}</span>
										</button>
									)}

									{isSameAuthor && (
										<EditPostItem
											post={post}
											onClick={() => {
												close();
												openModal(() => <EditPostDialog post={post} />);
											}}
										/>
									)}

									{isSameAuthor && (
										<button
											onClick={() => {
												close();
												openModal(() => <InteractionSettingsDialog post={post} />);
											}}
											class={/* @once */ MenuItem()}
										>
											<LockIcon class={/* @once */ MenuItemIcon()} />
											<span>Edit interaction settings</span>
										</button>
									)}

									{(() => {
										if (threadUri) {
											const hidden = isReplyHidden(threadUri, post.uri);
											const Icon = !hidden ? EyeOffIcon : EyeIcon;

											return (
												<button
													onClick={() => {
														close();
														openModal(() => <HideReplyDialog post={post} hide={!hidden} />);
													}}
													class={/* @once */ MenuItem()}
												>
													<Icon class={/* @once */ MenuItemIcon()} />
													<span>{!hidden ? `Hide reply for everyone` : `Show reply for everyone`}</span>
												</button>
											);
										}
									})()}

									{(() => {
										if (quoted) {
											return (
												<button
													onClick={() => {
														close();
														openModal(() => <DetachQuoteDialog post={post} detach={!quoted.detached} />);
													}}
													class={/* @once */ MenuItem()}
												>
													<QuoteIcon class={/* @once */ MenuItemIcon()} />
													<span>{!quoted.detached ? `Detach quote` : `Reattach quote`}</span>
												</button>
											);
										}
									})()}
								</>
							);
						})()}

						{separator()}

						<button
							onClick={() => {
								close();
								updateThreadMute(post, !threadMuted());
							}}
							class={/* @once */ MenuItem()}
						>
							{(() => {
								const Icon = !threadMuted() ? VolumeXIcon : Volume2Icon;
								return <Icon class={/* @once */ MenuItemIcon()} />;
							})()}
							<span>{!threadMuted() ? `Mute thread` : `Unmute thread`}</span>
						</button>

						{(() => {
							if (!isOwnAccount()) {
								return (
									<button
										onClick={() => {
											close();
											openModal(() => <SilenceConfirmDialog profile={author} />);
										}}
										class={/* @once */ MenuItem()}
									>
										{(() => {
											const Icon = !tempMuted() ? EyeOffIcon : EyeIcon;
											return <Icon class={/* @once */ MenuItemIcon()} />;
										})()}
										<span>{!tempMuted() ? `Silence user` : `Unsilence user`}</span>
									</button>
								);
							}
						})()}

						{!isSameAuthor && (
							<button
								onClick={() => {
									close();
									openModal(() => (
										<MuteConfirmDialog uid={/* @once */ author.uid} did={/* @once */ author.did} />
									));
								}}
								class={/* @once */ MenuItem()}
							>
								{(() => {
									const Icon = !muted() ? VolumeXIcon : Volume2Icon;
									return <Icon class={/* @once */ MenuItemIcon()} />;
								})()}
								<span>{muted() ? `Unmute user` : muteScoped() ? `Change mute` : `Mute user`}</span>
							</button>
						)}

						{separator()}

						{isSameAuthor ? (
							<button
								onClick={() => {
									close();
									openModal(() => <DeletePostConfirmDialog post={post} />);
								}}
								class={/* @once */ MenuItem({ variant: 'danger' })}
							>
								<TrashIcon class={/* @once */ MenuItemIcon()} />
								<span>Delete post</span>
							</button>
						) : (
							<button
								onClick={() => {
									close();

									openModal(() => (
										<ReportDialog
											uid={/* @once */ post.uid}
											report={/* @once */ { type: 'post', uri: post.uri, cid: post.cid.value }}
										/>
									));
								}}
								class={/* @once */ MenuItem({ variant: 'danger' })}
							>
								<TriangleExclamationPointIcon class={/* @once */ MenuItemIcon()} />
								<span class="overflow-hidden text-ellipsis whitespace-nowrap">Report post</span>
							</button>
						)}
					</div>
				)}
			</Flyout>
		);
	}) as unknown as JSX.Element;
};

export default PostOverflowAction;
