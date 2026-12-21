import { makeEventListener } from '@solid-primitives/event-listener';
import { IconGif } from '@tabler/icons-solidjs';
import ArrowLeftIcon from 'lucide-solid/icons/arrow-left';
import CheckIcon from 'lucide-solid/icons/check';
import ChevronDownIcon from 'lucide-solid/icons/chevron-down';
import FaceSlightlySmilingIcon from 'lucide-solid/icons/face-slightly-smiling';
import GlobeIcon from 'lucide-solid/icons/globe';
import ImageIcon from 'lucide-solid/icons/image';
import LinkIcon from 'lucide-solid/icons/link';
import PlusIcon from 'lucide-solid/icons/plus';
import ShieldIcon from 'lucide-solid/icons/shield';
import VideoIcon from 'lucide-solid/icons/video';
import XIcon from 'lucide-solid/icons/x';
import {
	For,
	type JSX,
	Show,
	batch,
	createEffect,
	createMemo,
	createSignal,
	lazy,
	onCleanup,
	untrack,
} from 'solid-js';
import { unwrap } from 'solid-js/store';

import type { ComAtprotoRepoApplyWrites, ComAtprotoRepoStrongRef } from '@atcute/atproto';
import type { AppBskyEmbedExternal, AppBskyFeedPost } from '@atcute/bluesky';
import { ok } from '@atcute/client';
import type { $type, Blob as AtBlob, Did, GenericUri, ResourceUri } from '@atcute/lexicons';
import * as TID from '@atcute/tid';
import { createQuery, useQueryClient } from '@mary/solid-query';

import { multiagent, renderAccountHandle } from '~/api/globals/agent';
import { accountPreferences } from '~/api/globals/preferences';
import type { ThreadData } from '~/api/models/threads';
import { ContextContentList, getModerationUI } from '~/api/moderation';
import { moderatePost } from '~/api/moderation/entities/post';
import { getUploadedBlob, uploadBlob } from '~/api/mutations/upload-blob';
import { getVideoUploadErrorMessage, uploadVideo } from '~/api/mutations/upload-video';
import { getFeedInfo, getFeedInfoKey, getInitialFeedInfo } from '~/api/queries/get-feed-info';
import {
	DEFAULT_GIF_RATING,
	getGifDescription,
	getGifLinkMeta,
	isGifSearchAvailable,
} from '~/api/queries/get-gifs';
import { type LinkMeta, getLinkMeta, getLinkMetaKey } from '~/api/queries/get-link-meta';
import { getInitialListInfo, getListInfo, getListInfoKey } from '~/api/queries/get-list-info';
import { getInitialPost, getPost, getPostKey } from '~/api/queries/get-post';
import { getResolvedHandle, getResolvedHandleKey } from '~/api/queries/get-resolved-handle';
import {
	InvalidHandleError,
	type PreliminaryRichText,
	finalizeRt,
	getRtLength,
} from '~/api/richtext/composer';
import { SignalizedPost } from '~/api/stores/posts';
import { extractAppLink } from '~/api/utils/links';
import { formatQueryError, getCollectionId, isDid } from '~/api/utils/misc';

import { openModal } from '~/com/globals/modals';
import { getModerationOptions } from '~/com/globals/shared';

import { preferences } from '~/desktop/globals/settings';

import { dequal } from '~/utils/dequal';
import { type CompressResult, compressPostImage } from '~/utils/image';
import { isMac } from '~/utils/interaction';
import { languageNames } from '~/utils/intl/display-names';
import { clsx, getUniqueId } from '~/utils/misc';
import { type Signal, signal } from '~/utils/signals';
import { VIDEO_TYPES, getVideoDurationError, getVideoFileError, getVideoMetadata } from '~/utils/video';

import { MAX_POST_TAGS } from '~/desktop/lib/settings/tag-groups';

import { Button } from '~/com/primitives/button';
import { IconButton } from '~/com/primitives/icon-button';
import { Interactive } from '~/com/primitives/interactive';

import BlobImage, { getBlobSrc } from '~/com/components/BlobImage';
import CircularProgress from '~/com/components/CircularProgress';
import ConfirmDialog from '~/com/components/dialogs/ConfirmDialog';
import { EmbedFeedContent } from '~/com/components/embeds/EmbedFeed';
import EmbedLink from '~/com/components/embeds/EmbedLink';
import { EmbedListContent } from '~/com/components/embeds/EmbedList';
import { EmbedQuoteContent } from '~/com/components/embeds/EmbedQuote';
import EmojiFlyout from '~/com/components/emojis/EmojiFlyout';
import GifFlyout from '~/com/components/gifs/GifFlyout';
import { autoLoadNow, isTimelineKey } from '~/com/components/lists/auto-load';
import ContentWarning from '~/com/components/moderation/ContentWarning';
import RichtextComposer from '~/com/components/richtext/RichtextComposer';

import DefaultUserAvatar from '~/com/assets/default-user-avatar.svg?url';

import SwitchAccountAction from '../flyouts/SwitchAccountAction';

import { useComposer } from './ComposerContext';
import DummyPost from './DummyPost';
import TagsInput from './TagInput';
import ContentWarningAction from './actions/ContentWarningAction';
import InteractionSettingsAction, {
	renderInteractionAlt,
	renderInteractionIcon,
} from './actions/InteractionSettingsAction';
import PostLanguageAction from './actions/PostLanguageAction';
import TagGroupsAction from './actions/TagGroupsAction';
import ImageAltDialog from './dialogs/ImageAltDialog';
import ImageAltReminderDialog from './dialogs/ImageAltReminderDialog';
import VideoDetailsDialog from './dialogs/VideoDetailsDialog';
import VideoReauthDialog from './dialogs/VideoReauthDialog';
import { getAfterSend } from './utils/after-send';
import { fetchEmbedRecord, getInteractionSettings, needsInteractionDefaults } from './utils/draft-context';
import { type MediaEmbed, createVideoEmbed, withRecordEmbed } from './utils/embed';
import { buildGateWrites } from './utils/interaction';
import { deletePostedDraft, formatDraftError } from './utils/save-draft';
import {
	type OpenDraft,
	type PostState,
	createComposerState,
	createPostState,
	getPostRt,
	isStateFilled,
} from './utils/state';
import { describeMissingMedia } from './utils/synced-draft';

const ViewDraftsDialog = lazy(() => import('./dialogs/ViewDraftsDialog'));

let cidPromise: Promise<typeof import('./utils/cid.ts')>;

const GRAPHEME_LIMIT = 300;
const MAX_THREAD_LIMIT = 25;
const MAX_IMAGE_LIMIT = 4;

const toolbarIcon = IconButton({ size: 'lg', color: null, class: 'text-muted-fg' });

const removeEmbedBtn = Interactive({
	class: `absolute right-1 top-1 z-20 grid h-7 w-7 place-items-center rounded-full bg-background text-base text-primary hover:bg-secondary disabled:opacity-50`,
});

const removeImageBtn = Interactive({
	variant: 'white',
	class: `absolute top-0 right-0 m-1 z-20 grid h-7 w-7 place-items-center rounded-full text-lg text-white outline-primary hover:bg-gray-400/30 disabled:opacity-50`,
});

const altBtn = Interactive({
	variant: 'white',
	class: `absolute bottom-0 left-0 m-2 flex h-5 items-center rounded px-1 text-xs font-medium text-white hover:bg-gray-400/30 disabled:opacity-50`,
});

const videoDetailsBtn = Interactive({
	variant: 'white',
	class: `absolute left-0 top-0 z-20 m-2 flex h-5 items-center rounded bg-black/70 px-1 text-xs font-medium text-white hover:bg-gray-400/30 disabled:opacity-50`,
});

const linkEmbedBtn = Interactive({
	class: `flex items-center gap-3 rounded-md border border-divider px-3 py-2.5 text-left text-sm`,
});

const switchUserBtn = Interactive({
	variant: 'none',
	class: `h-9 w-9 overflow-hidden rounded-full outline-primary hover:opacity-80`,
	offset: false,
});

const enum LogType {
	NONE,
	ERROR,
	PENDING,
}

interface LogState {
	t: LogType;
	m: string;
}

type PostRecord = AppBskyFeedPost.Main;

type StrongRef = ComAtprotoRepoStrongRef.Main;

const logNone: LogState = { t: LogType.NONE, m: '' };
const logError = (m: string): LogState => ({ t: LogType.ERROR, m: m });
const logPending = (m: string): LogState => ({ t: LogType.PENDING, m: m });

const RESOLVED_RT = new WeakMap<PreliminaryRichText, Awaited<ReturnType<typeof finalizeRt>>>();

const resolveRt = async (uid: Did, prelim: PreliminaryRichText) => {
	let resolved = RESOLVED_RT.get(prelim);
	if (resolved === undefined) {
		RESOLVED_RT.set(prelim, (resolved = await finalizeRt(uid, prelim)));
	}
};

class ComposeError extends Error {
	name = 'ComposeError';
}

const ComposerPane = () => {
	const inputId = getUniqueId();

	const queryClient = useQueryClient();
	const composer = useComposer();

	/** How many images and videos are still being added, across all the posts */
	const [pendingMedia, setPendingMedia] = createSignal(0);

	const state = composer._mount(createComposerState(preferences), () => pendingMedia() > 0);
	const posts = state.posts;

	const [log, setLog] = createSignal<LogState>(logNone);

	/** Set while a video is being uploaded or processed, which can be canceled */
	const [videoUpload, setVideoUpload] = createSignal<AbortController>();

	let disposed = false;
	onCleanup(() => {
		disposed = true;
		videoUpload()?.abort();
	});

	const account = createMemo(() => {
		const $author = state.author;
		return multiagent.accounts.find((x) => x.did === $author);
	});

	const replying = createQuery(() => {
		const author = state.author;
		const reply = state.reply;

		const key = getPostKey(author!, reply!);

		return {
			enabled: author !== undefined && reply !== undefined,
			queryKey: key,
			queryFn: getPost,
			initialData: () => getInitialPost(key),
			initialDataUpdatedAt: 0,
		};
	});

	const interactionSettings = createMemo(() => getInteractionSettings(state.author, state));

	const hasContents = createMemo(() => isStateFilled(state));

	const isSubmitDisabled = createMemo(() => {
		if (!state.author || log().t === LogType.PENDING || (state.reply && !replying.data)) {
			return true;
		}

		// Drafts from other apps can have more posts than this
		if (pendingMedia() > 0 || posts.length > MAX_THREAD_LIMIT) {
			return true;
		}

		for (let i = 0, il = posts.length; i < il; i++) {
			const draft = posts[i];
			const length = getRtLength(getPostRt(draft));

			// allow user to post if:
			// - the length doesn't go beyond the grapheme limit
			// - it doesn't have too many images, drafts from other apps can
			// - any of these conditions matches:
			//   - the length is over 0
			//   - it has an image
			//   - it has an external embed, a GIF or a video
			const hasMedia = draft.images.length > 0 || draft.external || draft.gif || draft.video;
			const isWithinLimits = length <= GRAPHEME_LIMIT && draft.images.length <= MAX_IMAGE_LIMIT;
			if (!(isWithinLimits && (length > 0 || hasMedia))) {
				return true;
			}
		}

		return false;
	});

	const openVideoReauthDialog = (did: Did) => {
		const handle = renderAccountHandle(multiagent.accounts.find((x) => x.did === did)!);
		openModal(() => <VideoReauthDialog did={did} handle={handle} hasContents={hasContents()} />);
	};

	const submitPost = async () => {
		if (isSubmitDisabled()) {
			return;
		}

		setLog(logPending(``));

		// Replying to or quoting another post while this is being sent changes the
		// state, which can be a while with videos. Hold on to what's there now.
		const uid = state.author!;
		const openDraft = unwrap(state).draft;
		const replyPost = state.reply ? replying.data : undefined;
		const choices = { reply: state.reply, gate: state.gate, quotesDisabled: state.quotesDisabled };
		const settings = getInteractionSettings(uid, choices);
		const posts = unwrap(state.posts).map((draft) => ({ ...draft }));

		const agent = await multiagent.connect(uid);

		// The account might have been switched after adding the video
		if (posts.some((draft) => draft.video) && !agent.canUploadVideo()) {
			setLog(logNone);
			openVideoReauthDialog(uid);
			return;
		}

		// This holds whatever is required from the crawling process.
		const cache = new Map<unknown, any>();

		// These two variables are necessary for invalidation/mutation purposes
		const uris: string[] = [];
		let topReply: AppBskyFeedPost.ReplyRef | undefined;

		try {
			// 0. Defaults that we have from storage, or not at all, can't be relied on
			if (needsInteractionDefaults(choices)) {
				try {
					await accountPreferences.ensureRead(uid);
				} catch (err) {
					throw new ComposeError(`Couldn't check who can interact with posts from this account by default`, {
						cause: err,
					});
				}

				if (!dequal(getInteractionSettings(uid, choices), settings)) {
					throw new ComposeError(
						`This account has other defaults for who can interact, check them and try again`,
					);
				}
			}

			// 1. Crawl through the posts, resolve all the facets and blobs
			{
				let imgCount = 0;
				let linkCount = 0;
				let gifCount = 0;
				let videoCount = 0;
				let embedCount = 0;

				for (let i = 0, il = posts.length; i < il; i++) {
					const draft = posts[i];

					const rt = getPostRt(draft);
					const images = draft.images;
					const external = draft.external;
					const gif = draft.gif;
					const video = draft.video;
					const record = draft.record;

					try {
						setLog(logPending(`Resolving rich text #${i + 1}`));
						await resolveRt(uid, rt);
					} catch (err) {
						if (err instanceof InvalidHandleError) {
							throw new ComposeError(`@${err.message} cannot be mentioned`);
						}

						throw new ComposeError(`Failed to resolve rich text for post #${i}`, { cause: err });
					}

					for (let j = 0, jl = images.length; j < jl; j++) {
						const img = images[j];
						const blob = img.blob;

						setLog(logPending(`Uploading image #${++imgCount}`));

						try {
							await uploadBlob(uid, blob);
						} catch (err) {
							throw new ComposeError(`Failed to upload image #${imgCount}`, { cause: err });
						}
					}

					if (external) {
						setLog(logPending(`Resolving link embed #${++linkCount}`));

						let meta: LinkMeta;

						try {
							meta = await queryClient.fetchQuery({
								queryKey: getLinkMetaKey(external),
								queryFn: getLinkMeta,
							});
						} catch (err) {
							throw new ComposeError(`Failed to resolve link card #${linkCount}`, { cause: err });
						}

						const thumb = meta.thumb;

						if (thumb && !getUploadedBlob(uid, thumb)) {
							setLog(logPending(`Uploading link thumbnail #${linkCount}`));

							try {
								await uploadBlob(uid, thumb);
							} catch (err) {
								throw new ComposeError(`Failed to upload link thumbnail #${linkCount}`, { cause: err });
							}
						}

						cache.set(external, meta);
					}

					if (gif) {
						setLog(logPending(`Uploading GIF thumbnail #${++gifCount}`));

						const meta = await getGifLinkMeta(gif, gif.alt.peek());

						if (meta.thumb) {
							try {
								await uploadBlob(uid, meta.thumb);
							} catch (err) {
								throw new ComposeError(`Failed to upload GIF thumbnail #${gifCount}`, { cause: err });
							}
						}

						cache.set(gif, meta);
					}

					if (video) {
						const num = ++videoCount;

						for (const caption of video.captions) {
							setLog(logPending(`Uploading captions for video #${num}`));

							try {
								await uploadBlob(uid, caption.file);
							} catch (err) {
								throw new ComposeError(`Failed to upload captions for video #${num}`, { cause: err });
							}
						}

						const controller = new AbortController();
						setVideoUpload(controller);

						// The composer might be gone before the upload could start
						if (disposed) {
							controller.abort();
						}

						try {
							const blob = await uploadVideo({
								agent: agent,
								did: uid,
								file: video.file,
								signal: controller.signal,
								onProgress: ({ stage, progress }) => {
									const label = stage === 'uploading' ? `Uploading` : `Processing`;
									setLog(logPending(`${label} video #${num} (${Math.floor(progress * 100)}%)`));
								},
							});

							// Canceling can come too late for the upload to notice
							controller.signal.throwIfAborted();
							cache.set(video, blob);
						} catch (err) {
							if (controller.signal.aborted) {
								setLog(logNone);
								return;
							}

							const reason = getVideoUploadErrorMessage(err);
							throw new ComposeError(`Failed to upload video #${num}. ${reason}`, { cause: err });
						} finally {
							setVideoUpload(undefined);
						}
					}

					if (record) {
						setLog(logPending(`Resolving embed #${++embedCount}`));

						let data: Awaited<ReturnType<typeof fetchEmbedRecord>>;

						try {
							data = await fetchEmbedRecord(queryClient, uid, record);
						} catch (err) {
							throw new ComposeError(`Failed to resolve embed #${embedCount}`, { cause: err });
						}

						if (data instanceof SignalizedPost && data.viewer.embeddingDisabled.value) {
							throw new ComposeError(`The author of embed #${embedCount} doesn't allow quotes`);
						}

						cache.set(record, data);
					}
				}
			}

			// 2. Send them all!
			{
				setLog(logPending(`Sending post`));

				const writes: $type.enforce<ComAtprotoRepoApplyWrites.Create>[] = [];
				const date = new Date();

				// Create post records
				{
					let reply: AppBskyFeedPost.ReplyRef | undefined;

					// Resolve the record
					if (replyPost) {
						const post = replyPost;
						const curr = post.record.value.reply;

						const ref: StrongRef = {
							cid: post.cid.value,
							uri: post.uri,
						};

						topReply = reply = {
							root: curr ? curr.root : ref,
							parent: ref,
						};
					}

					for (let idx = 0, len = posts.length; idx < len; idx++) {
						// The timeline arbitrarily sorts the posts if they share the same
						// createdAt date, we'll increment the date by one milisecond for
						// each post in the chain.
						date.setMilliseconds(idx);

						const draft = posts[idx];
						const rkey = TID.now();
						const uri = `at://${uid}/app.bsky.feed.post/${rkey}`;

						const rt = RESOLVED_RT.get(getPostRt(draft))!;

						let embed: PostRecord['embed'];

						{
							const images = draft.images;
							const external = draft.external ?? draft.gif;
							const video = draft.video;
							const record = draft.record;

							let media: MediaEmbed | undefined;

							if (images.length > 0) {
								media = {
									$type: 'app.bsky.embed.images',
									images: images.map((img) => ({
										image: getUploadedBlob(uid, img.blob)!,
										alt: img.alt.value,
										aspectRatio: img.ratio,
									})),
								};
							}

							if (external) {
								const data = cache.get(external) as LinkMeta;

								const ext: AppBskyEmbedExternal.External = {
									uri: data.uri as GenericUri,
									title: data.title,
									description: data.description,
								};

								if (data.thumb) {
									ext.thumb = getUploadedBlob(uid, data.thumb)!;
								}

								media = {
									$type: 'app.bsky.embed.external',
									external: ext,
								};
							}

							if (video) {
								const blob = cache.get(video) as AtBlob;
								media = createVideoEmbed(video, blob, (file) => getUploadedBlob(uid, file));
							}

							embed = media;

							if (record) {
								const data = cache.get(record) as { cid: Signal<string>; uri: string };

								embed = withRecordEmbed(media, {
									$type: 'app.bsky.embed.record',
									record: {
										cid: data.cid.value,
										uri: data.uri as ResourceUri,
									},
								});
							}
						}

						// `$type` has to exist here, because the PDS calculates CID *with*
						// the field present, so if we don't include it we're gonna have
						// mismatching CIDs
						const record: PostRecord & { $type: 'app.bsky.feed.post' } = {
							$type: 'app.bsky.feed.post',
							createdAt: date.toISOString(),
							text: rt.text,
							facets: rt.facets,
							reply: reply,
							embed: embed,
							tags: draft.tags.length > 0 ? draft.tags : undefined,
							langs: draft.languages.length > 0 ? draft.languages : undefined,
							labels:
								draft.labels.length > 0
									? {
											$type: 'com.atproto.label.defs#selfLabels',
											values: draft.labels.map((v) => ({ val: v })),
										}
									: undefined,
						};

						// No need to calculate CID for the last post
						if (idx !== len - 1) {
							const { serializeRecordCid } = await (cidPromise ||= import('./utils/cid'));

							const serialized = await serializeRecordCid(record);

							const ref: StrongRef = {
								cid: serialized,
								uri: uri as ResourceUri,
							};

							reply = {
								root: reply ? reply.root : ref,
								parent: ref,
							};
						}

						uris.push(uri);

						writes.push({
							$type: 'com.atproto.repo.applyWrites#create',
							collection: 'app.bsky.feed.post',
							rkey: rkey,
							value: { ...record },
						});
					}
				}

				// Create records for who can interact with the posts
				{
					date.setMilliseconds(0);

					const rkeys = writes.map((write) => write.rkey!);
					writes.push(...buildGateWrites(uid, rkeys, settings, date.toISOString()));
				}

				// Let's send it
				{
					await ok(
						agent.rpc.post('com.atproto.repo.applyWrites', {
							input: {
								repo: uid,
								writes: writes,
							},
						}),
					);
				}
			}
		} catch (err) {
			setLog(logError(err instanceof ComposeError ? err.message : `Something went wrong, try again later.`));
			console.error(err);

			return;
		}

		// We're done here, let's reset this entire state.
		{
			const after = getAfterSend({ reply: choices.reply, posts }, state, composer.state(), preferences);

			if (after) {
				batch(() => {
					composer._reset(after.state);

					if (after.close) {
						composer._hide();
					}
				});
			}
		}

		if (openDraft) {
			removePostedDraft(openDraft, uid);
		}

		// Anything afterwards is not necessary for the composer functionality,
		// here we'll just invalidate/mutate timelines and threads.
		{
			// 1. If it's attached to a reply, let's insert it to the threads.
			if (replyPost) {
				const rootUri = topReply!.root.uri;
				const parentUri = replyPost.uri;

				const results = await Promise.allSettled([
					// We don't really need the parent posts for anything else other than
					// updating the reply counts properly.
					queryClient.fetchQuery({
						queryKey: getPostKey(uid, parentUri),
						queryFn: getPost,
						staleTime: 0,
					}),

					...uris.map((uri) =>
						queryClient.fetchQuery({
							queryKey: getPostKey(uid, uri),
							queryFn: getPost,
						}),
					),
				]);

				const posts: SignalizedPost[] = [];
				for (let i = 1, ilen = results.length; i < ilen; i++) {
					const result = results[i];

					// We shouldn't continue the chain if it's broken
					if (result.status !== 'fulfilled') {
						break;
					}

					posts.push(result.value);
				}

				if (posts.length > 0) {
					queryClient.invalidateQueries({
						queryKey: ['getPostThread', uid],
						predicate(query) {
							const data = query.state.data as ThreadData | undefined;

							if (data) {
								const post = data.post;

								const postUri = post.uri;
								const reply = post.record.value.reply;

								if (postUri === parentUri || postUri === rootUri || reply?.root.uri == rootUri) {
									return true;
								}
							}

							return false;
						},
					});
				}
			}

			// 2. Have the columns take in the new post
			autoLoadNow((key) => isTimelineKey(key) && (key[2].type !== 'profile' || key[2].actor === uid));
		}
	};

	const handleSubmitPrereq = () => {
		if (isSubmitDisabled()) {
			return;
		}

		const missing = unwrap(state.posts).flatMap((draft) => draft.missing);

		if (missing.length > 0) {
			openModal(() => (
				<ConfirmDialog
					title={`Post without the missing media?`}
					body={`${describeMissingMedia(missing)}. Your post will be sent without ${missing.length > 1 ? 'them' : 'it'}, and its draft is deleted afterwards.`}
					confirmation={missing.length > 1 ? `Post without them` : `Post without it`}
					onConfirm={checkMediaAlt}
				/>
			));
			return;
		}

		checkMediaAlt();
	};

	const checkMediaAlt = () => {
		// Check if every media has alt text provided
		if (preferences.a11y.warnNoMediaAlt) {
			const posts = unwrap(state.posts);

			for (let i = 0, il = posts.length; i < il; i++) {
				const draft = posts[i];

				if (draft.images.some((image) => !image.alt.value) || (draft.video && !draft.video.alt.value)) {
					openModal(() => <ImageAltReminderDialog onIgnore={submitPost} />);
					return;
				}
			}
		}

		submitPost();
	};

	createEffect(() => {
		if (hasContents()) {
			makeEventListener(window, 'beforeunload', (ev) => {
				ev.preventDefault();
				composer.show();
			});
		}
	});

	// Check to see if we have the right author here.
	createEffect(() => {
		if (state.author) {
			const author = state.author;
			const accounts = multiagent.accounts;

			if (accounts.length === 0 || !accounts.some((x) => x.did === author)) {
				state.author = undefined;
			}
		} else if (multiagent.active) {
			state.author = multiagent.active;
		}
	});

	return (
		<div class="flex w-96 shrink-0 flex-col border-r border-divider">
			<div class="flex h-13 shrink-0 items-center gap-2 border-b border-divider px-4">
				<button
					title={`Close composer`}
					onClick={composer._hide}
					class={/* @once */ IconButton({ edge: 'left' })}
				>
					<ArrowLeftIcon />
				</button>

				<div class="grow"></div>

				{log().t !== LogType.PENDING ? (
					<div class="contents">
						<button
							onClick={() => {
								openModal(() => <ViewDraftsDialog />);
							}}
							class={/* @once */ Button({ variant: 'ghost', size: 'xs', class: 'text-primary/85' })}
						>
							Drafts
						</button>

						<button
							disabled={isSubmitDisabled()}
							onClick={handleSubmitPrereq}
							class={/* @once */ Button({ variant: 'primary', size: 'xs' })}
						>
							Post
						</button>
					</div>
				) : (
					<>
						<span class="px-2 text-de text-muted-fg">{log().m}</span>
						<CircularProgress />

						{videoUpload() && (
							<button
								onClick={() => videoUpload()?.abort()}
								class={/* @once */ Button({ variant: 'outline', size: 'xs' })}
							>
								Cancel
							</button>
						)}
					</>
				)}
			</div>

			{log().t === LogType.ERROR && (
				<div class="shrink-0 break-words bg-danger px-4 py-3 text-sm text-white">{log().m}</div>
			)}

			{posts.length > MAX_THREAD_LIMIT && (
				<div class="shrink-0 px-4 pt-3 text-sm text-negative">
					A thread can only have up to {MAX_THREAD_LIMIT} posts, remove {posts.length - MAX_THREAD_LIMIT} to
					send it.
				</div>
			)}

			<fieldset
				disabled={log().t === LogType.PENDING}
				onKeyDown={(ev) => {
					const key = ev.key;

					if ((isMac ? ev.altKey : ev.ctrlKey) && (key === 'ArrowUp' || key === 'ArrowDown')) {
						const target = ev.target;
						const self = ev.currentTarget;

						const closest = target.closest(`[data-targets~=${inputId}]`);

						ev.preventDefault();

						if (!closest) {
							return;
						}

						const nodes = [...self.querySelectorAll(`[data-targets~=${inputId}]`)];

						const pos = nodes.indexOf(closest);
						const delta = key === 'ArrowUp' ? -1 : 1;

						const nextPos = pos + delta;

						if (nextPos < 0 || nextPos > nodes.length - 1) {
							return;
						}

						const next = nodes.at(pos + delta);

						if (next) {
							const node = next.querySelector<HTMLTextAreaElement>(`textarea, button[data-focus]`);

							if (node) {
								node.focus();
								next.scrollIntoView({ block: 'center' });
							}
						}
					}
				}}
				class="flex min-w-0 grow flex-col gap-2 overflow-y-auto pb-4"
			>
				{state.reply !== undefined && (
					<div>
						<div class="flex items-center justify-between gap-4 px-4 pt-4">
							<span class="overflow-hidden text-ellipsis whitespace-nowrap text-de font-medium">
								<span class="text-muted-fg">Replying to </span>
								<span class="text-primary/85">
									{(() => {
										const data = replying.data;
										if (data) {
											return data.author.displayName.value || '@' + data.author.handle.value;
										}

										return '...';
									})()}
								</span>
							</span>

							<button
								onClick={() => {
									state.reply = undefined;
								}}
								class={/* @once */ IconButton({ edge: 'right', class: '-my-1.5 text-primary/85' })}
							>
								<XIcon />
							</button>
						</div>

						{(() => {
							const data = replying.data;
							if (data) {
								return <DummyPost post={data} />;
							}

							return (
								<div class="flex min-w-0 gap-3 px-4 pt-3">
									<div class="flex shrink-0 flex-col items-center">
										<div class="h-9 w-9 rounded-full bg-muted"></div>
										<div class="-mb-4 mt-2 grow border-l-2 border-divider" />
									</div>

									{replying.isError ? (
										<div class="flex min-w-0 grow flex-col text-sm">
											<p class="">Failed to retrieve reply</p>
											<p class="text-muted-fg">{/* @once */ formatQueryError(replying.error)}</p>

											<div class="mt-3">
												<button
													onClick={() => replying.refetch()}
													class={/* @once */ Button({ variant: 'outline', size: 'xs' })}
												>
													Try again
												</button>
											</div>
										</div>
									) : (
										<div class="grid h-10 min-w-0 grow place-items-center">
											<CircularProgress />
										</div>
									)}
								</div>
							);
						})()}
					</div>
				)}

				<For each={posts}>
					{(draft, index) => {
						let textareaRef!: HTMLTextAreaElement;
						let fileInputRef!: HTMLInputElement;
						let videoInputRef!: HTMLInputElement;

						const [mediaProcessing, setMediaProcessing] = createSignal(0);
						const [videoProcessing, setVideoProcessing] = createSignal(false);

						const trackMedia = (change: 1 | -1) => {
							batch(() => {
								setMediaProcessing(mediaProcessing() + change);
								setPendingMedia(pendingMedia() + change);
							});
						};

						const images = draft.images;
						const tags = draft.tags;

						const hasImages = () => images.length > 0 || draft.missing.some((item) => item.kind === 'image');
						const hasVideo = () => !!draft.video || draft.missing.some((item) => item.kind === 'video');

						const length = createMemo(() => getRtLength(getPostRt(draft)));

						const addImagesRaw = (imgs: Array<CompressResult>) => {
							batch(() => {
								for (let i = 0, ilen = imgs.length; i < ilen; i++) {
									const img = imgs[i];

									images.push({
										blob: img.blob,
										ratio: img.ratio,
										alt: signal(''),
									});
								}

								// External embeds can't be added alongside images
								draft.external = undefined;
								draft.gif = undefined;
							});

							textareaRef.focus();
						};

						const addVideo = async (file: File) => {
							const author = state.author;
							const fileError = getVideoFileError(file);

							if (fileError || !author) {
								setLog(logError(fileError ?? `Choose an account to post from first`));
								return;
							}

							setLog(logNone);
							trackMedia(1);

							try {
								const agent = await multiagent.connect(author);

								if (!agent.canUploadVideo()) {
									openVideoReauthDialog(author);
									return;
								}

								const { ratio, duration } = await getVideoMetadata(file);
								const durationError = getVideoDurationError(duration);

								if (durationError) {
									setLog(logError(durationError));
									return;
								}

								batch(() => {
									draft.video = { file, ratio, alt: signal(''), captions: [] };

									// External embeds can't be added alongside a video
									draft.external = undefined;
									draft.gif = undefined;
								});
							} catch (err) {
								console.error(`Failed to add video`, err);
								setLog(logError(`This video can't be added. ${formatQueryError(err)}`));
							} finally {
								trackMedia(-1);
							}
						};

						const addMedia = (files: File[]) => {
							const isVideo = files.some((file) => file.type.startsWith('video/'));

							// Wait for the media that is being added, it decides what else can be
							if (videoProcessing() || (isVideo && mediaProcessing() > 0)) {
								return;
							}

							if (hasVideo() || (isVideo && (files.length > 1 || hasImages()))) {
								setLog(logError(`A post can only have one video, without any images`));
							} else if (isVideo) {
								setVideoProcessing(true);
								addVideo(files[0]).finally(() => setVideoProcessing(false));
							} else {
								addImages(files);
							}
						};

						const addImages = async (files: File[]) => {
							if (images.length + files.length > MAX_IMAGE_LIMIT) {
								setLog(logError(`A post can only have up to ${MAX_IMAGE_LIMIT} images`));
								return;
							}

							const next: Array<CompressResult> = [];

							let errored = false;
							let invalid = false;

							setLog(logNone);
							trackMedia(1);

							for (let idx = 0, len = files.length; idx < len; idx++) {
								const file = files[idx];
								const type = file.type;

								if (
									type !== 'image/png' &&
									type !== 'image/jpeg' &&
									type !== 'image/webp' &&
									type !== 'image/avif' &&
									type !== 'image/gif'
								) {
									invalid = true;
									continue;
								}

								try {
									const result = await compressPostImage(file);
									next.push(result);
								} catch (err) {
									console.error(`Failed to compress image`, err);
									errored = true;
								}
							}

							batch(() => {
								trackMedia(-1);

								if (next.length > 0) {
									addImagesRaw(next);
								}

								if (errored) {
									setLog(logError(`Some of your images can't be added`));
								} else if (invalid) {
									setLog(logError(`Some of your images are of invalid format`));
								}
							});
						};

						createEffect(() => {
							if (untrack(index) === 0) {
								state.reply;
							}

							draft.external;
							draft.gif;
							draft.video;
							draft.record;

							setTimeout(() => {
								textareaRef.focus();
							}, 0);
						});

						createEffect((hadMedia: boolean) => {
							const hasMedia = hasImages() || hasVideo();

							// Remove content warning once there are no images or video left. Drafts
							// from other apps can have one without either.
							if (hadMedia && !hasMedia) {
								draft.labels = [];
							}

							return hasMedia;
						}, false);

						return (
							<div class="flex pt-4" data-targets={inputId}>
								<input
									ref={fileInputRef}
									type="file"
									multiple
									accept="image/png,image/jpeg,image/webp,image/avif,image/gif"
									onChange={() => {
										const files = Array.from(fileInputRef.files!);

										fileInputRef.value = '';
										addMedia(files);
									}}
									class="hidden"
								/>

								<input
									ref={videoInputRef}
									type="file"
									accept={/* @once */ VIDEO_TYPES.join(',')}
									onChange={() => {
										const files = Array.from(videoInputRef.files!);

										videoInputRef.value = '';
										addMedia(files);
									}}
									class="hidden"
								/>

								<div class="flex shrink-0 flex-col items-center pl-4 pr-3">
									<SwitchAccountAction value={state.author} onChange={(next) => (state.author = next)}>
										<button
											tabindex={index() === 0 ? 0 : -1}
											disabled={multiagent.accounts.length < 2}
											class={switchUserBtn}
										>
											<img
												src={account()?.profile?.avatar || DefaultUserAvatar}
												title={`Currently posting as @${account() && renderAccountHandle(account()!)}`}
												class="h-full w-full"
											/>
										</button>
									</SwitchAccountAction>

									{posts.length !== 1 && (
										<span class="mt-1 text-xs font-medium text-muted-fg">
											{index() + 1}/{posts.length}
										</span>
									)}

									{index() + 1 < MAX_THREAD_LIMIT && (
										<div class="-mb-4 mt-2 grow border-l-2 border-divider" />
									)}
								</div>

								<div class="relative min-w-0 grow">
									{/* Composer */}
									<RichtextComposer
										ref={(node) => {
											textareaRef = node;
										}}
										type="post"
										uid={state.author}
										value={draft.text}
										rt={getPostRt(draft)}
										placeholder={
											index() === 0
												? !state.reply
													? "What's happening?"
													: 'Write your reply...'
												: 'Say more...'
										}
										minRows={2}
										onChange={(next) => {
											draft.text = next;
										}}
										onMediaDrop={addMedia}
										onSubmit={handleSubmitPrereq}
									/>

									{length() === 0 && hasBeforeOrAfter(posts, index()) && (
										<button
											title="Remove this post"
											onClick={(ev) => {
												{
													const target = ev.currentTarget;
													const parent = target.closest(`[data-targets~=${inputId}]`)!;

													let node: HTMLElement;

													if (index() === 0) {
														node = parent.nextElementSibling! as HTMLElement;
													} else {
														node = parent.previousElementSibling! as HTMLElement;
													}

													node.querySelector(`textarea`)?.focus();
												}

												posts.splice(index(), 1);
											}}
											class={
												/* @once */ IconButton({ color: 'muted', class: 'absolute -top-0.5 right-2 z-10' })
											}
										>
											<XIcon />
										</button>
									)}

									{/* Tags */}
									<div class="mb-2 mr-4 flex items-start gap-1.5">
										<TagsInput tags={tags} limit={MAX_POST_TAGS} />
										<TagGroupsAction tags={tags} />
									</div>

									{/* Images */}
									<div class="mb-2 mr-4 flex flex-wrap gap-3 empty:hidden">
										<For each={images}>
											{(image, index) => (
												<div class="relative overflow-hidden rounded-md border border-divider">
													<BlobImage src={image.blob} class="h-32 w-32 bg-white object-cover" />

													<fieldset class="absolute inset-0 grid place-items-center bg-black/70 text-white disabled:pointer-events-none">
														<button
															title="Remove this image"
															onClick={() => {
																images.splice(index(), 1);

																if (images.length === 0) {
																	textareaRef!.focus();
																}
															}}
															class={removeImageBtn}
														>
															<XIcon class="drop-shadow" />
														</button>

														<button
															title="Add image description"
															onClick={() => {
																openModal(() => <ImageAltDialog image={image} />, {
																	disableBackdropClose: true,
																});
															}}
															class={altBtn}
														>
															<span class="drop-shadow">ALT</span>
															{image.alt.value && <CheckIcon class="ml-1 text-positive" />}
														</button>
													</fieldset>
												</div>
											)}
										</For>
									</div>

									{images.length > MAX_IMAGE_LIMIT && (
										<p class="mb-2 mr-4 text-de text-negative">
											A post can only have up to {MAX_IMAGE_LIMIT} images, remove{' '}
											{images.length - MAX_IMAGE_LIMIT} to send it.
										</p>
									)}

									{/* Media of a draft that isn't here */}
									<Show when={draft.missing.length > 0}>
										<div class="mb-2 mr-4 flex items-center gap-3 rounded-md border border-divider px-3 py-2 text-de">
											<p class="min-w-0 grow break-words text-muted-fg">
												{describeMissingMedia(draft.missing)}
											</p>
											<button
												title="Remove the missing media from this post"
												onClick={() => {
													draft.missing = [];
												}}
												class={/* @once */ Button({ variant: 'outline', size: 'xs', class: 'shrink-0' })}
											>
												Remove
											</button>
										</div>
									</Show>

									{/* External links */}
									<Show when={draft.external}>
										{(url) => (
											<div class="relative mb-2 mr-4 empty:hidden">
												<button
													title="Remove link embed"
													onClick={() => {
														draft.external = undefined;
													}}
													class={`${removeEmbedBtn} m-px`}
												>
													<XIcon />
												</button>

												<EmbedExternal url={url()} />
											</div>
										)}
									</Show>

									{/* GIF */}
									<Show when={draft.gif}>
										{(gif) => (
											<div class="relative mb-2 mr-4 flex flex-col">
												<EmbedLink
													link={{
														uri: gif().uri as GenericUri,
														title: gif().title,
														description: getGifDescription(gif().title, gif().alt.value),
														thumb: gif().preview,
													}}
												/>

												<button
													title="Remove GIF"
													onClick={() => {
														draft.gif = undefined;
													}}
													class={`${removeEmbedBtn} m-px`}
												>
													<XIcon />
												</button>

												<button
													title="Add GIF description"
													onClick={() => {
														const { preview, alt } = gif();

														openModal(
															() => (
																<ImageAltDialog
																	title="Edit GIF description"
																	image={{ blob: preview, alt: alt }}
																/>
															),
															{ disableBackdropClose: true },
														);
													}}
													class={`${altBtn} z-20 bg-black/70`}
												>
													<span class="drop-shadow">ALT</span>
													{gif().alt.value && <CheckIcon class="ml-1 text-positive" />}
												</button>
											</div>
										)}
									</Show>

									{/* Video */}
									<Show when={draft.video}>
										{(video) => (
											<div class="relative mb-2 mr-4 overflow-hidden rounded-md border border-divider">
												<video
													src={getBlobSrc(video().file)}
													controls
													class="block max-h-80 min-h-20 w-full bg-black"
												/>

												<button
													title="Add video description and captions"
													onClick={() => {
														const $video = video();
														const language = draft.languages[0];

														openModal(() => <VideoDetailsDialog video={$video} language={language} />, {
															disableBackdropClose: true,
														});
													}}
													class={videoDetailsBtn}
												>
													<span class="drop-shadow">ALT / CC</span>
													{video().alt.value && <CheckIcon class="ml-1 text-positive" />}
												</button>

												<button
													title="Remove video"
													onClick={() => {
														draft.video = undefined;
													}}
													class={`${removeEmbedBtn} m-px`}
												>
													<XIcon />
												</button>
											</div>
										)}
									</Show>

									{/* Records */}
									<Show when={state.author && draft.record}>
										{(uri) => (
											<div class="relative mb-2 mr-4 empty:hidden">
												<button
													title="Remove embed"
													onClick={() => {
														draft.record = undefined;
													}}
													class={`${removeEmbedBtn} m-px`}
												>
													<XIcon />
												</button>

												<EmbedRecord uid={state.author!} uri={uri()} />
											</div>
										)}
									</Show>

									{/* Add links */}
									<div class="mb-2 mr-4 flex flex-col gap-3 empty:hidden">
										<For
											each={
												state.author &&
												!hasImages() &&
												!draft.external &&
												!draft.gif &&
												!hasVideo() &&
												!draft.record
													? getPostRt(draft).links
													: undefined
											}
										>
											{(link) => {
												const [pending, setPending] = createSignal(false);

												return (
													<button
														title={`Add link card: ${link}`}
														disabled={pending()}
														onClick={async () => {
															const record = extractAppLink(link);

															if (record) {
																const { type, author, rkey } = record;

																let did: Did;
																if (isDid(author)) {
																	did = author;
																} else {
																	setPending(true);

																	const result = await queryClient.fetchQuery({
																		queryKey: getResolvedHandleKey(state.author!, author),
																		queryFn: getResolvedHandle,
																	});

																	did = result.did;
																}

																draft.record = `at://${did}/${type}/${rkey}`;
															} else {
																draft.external = link;
															}
														}}
														class={`${linkEmbedBtn} group`}
													>
														<LinkIcon class="shrink-0 text-base text-muted-fg" />

														<span class="overflow-hidden text-ellipsis whitespace-nowrap text-link group-disabled:opacity-50">
															{link}
														</span>

														{(() => {
															if (pending()) {
																return (
																	<div class="shrink-0">
																		<CircularProgress size={16} />
																	</div>
																);
															}
														})()}
													</button>
												);
											}}
										</For>
									</div>

									{/* Toolbar */}
									<div class="-ml-2.5 mr-3 flex flex-wrap items-center justify-end">
										{mediaProcessing() > 0 ? (
											<div class="flex h-9 w-9 items-center justify-center">
												<CircularProgress size={16} />
											</div>
										) : (
											<button
												title="Attach image..."
												disabled={images.length >= MAX_IMAGE_LIMIT || hasVideo()}
												onClick={() => fileInputRef.click()}
												class={toolbarIcon}
											>
												<ImageIcon />
											</button>
										)}

										<button
											title="Attach video..."
											disabled={hasImages() || hasVideo() || mediaProcessing() > 0}
											onClick={() => videoInputRef.click()}
											class={toolbarIcon}
										>
											<VideoIcon />
										</button>

										{isGifSearchAvailable && (
											<GifFlyout
												rating={preferences.ui.gifRating ?? DEFAULT_GIF_RATING}
												onPick={({ uri, title, preview }) => {
													batch(() => {
														draft.gif = { uri, title, preview, alt: signal('') };
														draft.external = undefined;
													});
												}}
											>
												<button
													title="Add GIF..."
													disabled={hasImages() || hasVideo() || mediaProcessing() > 0}
													class={toolbarIcon}
												>
													<IconGif />
												</button>
											</GifFlyout>
										)}

										<EmojiFlyout
											multiple
											onPick={(emoji, single) => {
												if (single) {
													setTimeout(() => {
														textareaRef!.focus();
														document.execCommand('insertText', false, emoji.picked);
													}, 0);
												} else {
													// We can't use insertText here, this breaks undo/redo history
													textareaRef!.setRangeText(emoji.picked);
													textareaRef!.dispatchEvent(
														new Event('input', { bubbles: true, cancelable: false }),
													);
												}
											}}
										>
											<button title="Insert emojis..." class={toolbarIcon}>
												<FaceSlightlySmilingIcon />
											</button>
										</EmojiFlyout>

										<div class="grow px-2"></div>

										<span
											class={clsx([
												`px-2 text-de text-muted-fg`,
												length() > GRAPHEME_LIMIT && `text-negative`,
											])}
										>
											{GRAPHEME_LIMIT - length()}
										</span>

										{(hasImages() || hasVideo() || draft.labels.length > 0) && (
											<ContentWarningAction labels={draft.labels}>
												<button title="Add content warning..." class={toolbarIcon}>
													<ShieldIcon class={clsx([draft.labels.length > 0 && `text-link`])} />
												</button>
											</ContentWarningAction>
										)}

										{index() === 0 && (
											<InteractionSettingsAction
												settings={interactionSettings()}
												isReply={!!state.reply}
												onGateChange={(next) => (state.gate = next)}
												onQuotesDisabledChange={(next) => (state.quotesDisabled = next)}
											>
												<button
													title={renderInteractionAlt(interactionSettings(), !!state.reply)}
													class={toolbarIcon}
												>
													{renderInteractionIcon(interactionSettings())}
												</button>
											</InteractionSettingsAction>
										)}

										<PostLanguageAction languages={draft.languages}>
											<button
												class={
													/* @once */ Interactive({
														class: `flex h-9 min-w-0 items-center rounded-md px-2 text-sm text-muted-fg disabled:opacity-50`,
													})
												}
											>
												{(() => {
													const languages = draft.languages;

													if (languages.length > 0) {
														return (
															<span class="contents">
																<span class="overflow-hidden text-ellipsis whitespace-nowrap">
																	{
																		/* @once */ languages.length > 1
																			? languages.map((code) => languageNames.of(code)).join(', ')
																			: languageNames.of(languages[0])
																	}
																</span>
																<ChevronDownIcon class="-mr-1.5 shrink-0 text-lg" />
															</span>
														);
													} else {
														return <GlobeIcon aria-label="Add post language..." class="mx-px text-lg" />;
													}
												})()}
											</button>
										</PostLanguageAction>
									</div>
								</div>
							</div>
						);
					}}
				</For>

				{posts.length < MAX_THREAD_LIMIT && (
					<div class="relative flex items-center px-4 pt-2" data-targets={inputId}>
						<div class="w-9"></div>

						<button
							disabled={(() => {
								const last = posts[posts.length - 1];
								return (
									!last.external &&
									!last.gif &&
									!last.video &&
									last.images.length === 0 &&
									last.text.trim().length === 0
								);
							})()}
							onClick={() => {
								posts.push(createPostState(preferences));
							}}
							class={
								/* @once */ Button({
									size: null,
									variant: 'ghost',
									class: 'h-9 px-3 text-sm text-muted-fg',
								})
							}
							data-focus
						>
							{/* Add some affordances to people attempting to click the plus button */}
							<div class="absolute left-4 grid h-9 w-9 place-items-center">
								{/* Icon shouldn't be affected by hover:text-white */}
								<PlusIcon class="text-xl text-muted-fg" />
							</div>
							<span class="text-de">Add to thread</span>
						</button>
					</div>
				)}
			</fieldset>
		</div>
	);
};

/** The posts were sent at this point, so this can only tell when it fails. */
const removePostedDraft = async (draft: OpenDraft, uid: Did) => {
	try {
		await deletePostedDraft(draft, uid);
	} catch (err) {
		console.error(`Failed to delete draft`, err);

		openModal(() => (
			<ConfirmDialog
				title={`Your draft is still there`}
				body={`The post was sent, but its draft couldn't be deleted. You can delete it from your drafts. ${formatDraftError(err)}`}
				confirmation="OK"
			/>
		));
	}
};

const hasBeforeOrAfter = (posts: PostState[], index: number) => {
	return index !== 0 || posts.length > 1;
};

export default ComposerPane;

const EmbedExternal = (props: { url: string }) => {
	const external = createQuery(() => {
		return {
			queryKey: getLinkMetaKey(props.url),
			queryFn: getLinkMeta,
		};
	});

	return (() => {
		const data = external.data;
		if (data) {
			return <EmbedLink link={data} />;
		}

		const error = external.error;
		if (error) {
			return (
				<div class="rounded-md border border-divider p-3 text-sm">
					<p class="font-bold">Error adding link card</p>
					<p class="text-de text-muted-fg">{/* @once */ formatQueryError(error)}</p>
				</div>
			);
		}

		return (
			<div class="grid place-items-center rounded-md border border-divider p-4">
				<CircularProgress />
			</div>
		);
	}) as unknown as JSX.Element;
};

const EmbedRecord = (props: { uid: Did; uri: string }) => {
	const opts = createMemo(() => {
		const uid = props.uid;
		const uri = props.uri;

		const ns = getCollectionId(uri);

		if (ns === 'app.bsky.feed.post') {
			const key = getPostKey(uid, uri);

			return {
				type: ns,
				query: createQuery(() => {
					return {
						queryKey: key,
						queryFn: getPost,
						networkMode: 'always',
						initialDataUpdatedAt: 0,
						initialData: () => getInitialPost(key),
					};
				}),
			} as const;
		}

		if (ns === 'app.bsky.feed.generator') {
			const key = getFeedInfoKey(uid, uri);

			return {
				type: ns,
				query: createQuery(() => {
					return {
						queryKey: key,
						queryFn: getFeedInfo,
						networkMode: 'always',
						initialDataUpdatedAt: 0,
						initialData: () => getInitialFeedInfo(key),
					};
				}),
			} as const;
		}

		if (ns === 'app.bsky.graph.list') {
			const key = getListInfoKey(uid, uri);

			return {
				type: ns,
				query: createQuery(() => {
					return {
						queryKey: key,
						queryFn: getListInfo,
						networkMode: 'always',
						initialDataUpdatedAt: 0,
						initialData: () => getInitialListInfo(key),
					};
				}),
			} as const;
		}

		// Drafts from other apps can have these
		return { type: 'unsupported', query: undefined } as const;
	});

	return (() => {
		const { type, query } = opts();

		if (type === 'unsupported') {
			return (
				<div class="rounded-md border border-divider p-3 text-sm">
					<p class="font-bold">Unsupported embed</p>
					<p class="text-de text-muted-fg">Posts with this kind of embed can't be sent from here</p>
				</div>
			);
		}

		// It doesn't like it if we extract query.data
		if (query.data) {
			if (type === 'app.bsky.feed.post') {
				const data = query.data;

				const author = data.author;
				const record = data.record;
				const causes = createMemo(() => moderatePost(data, getModerationOptions(props.uid)));

				return (
					<ContentWarning
						ui={getModerationUI(causes(), ContextContentList)}
						ignoreMute
						outerClass="embed-root"
						containerClass="embed-root"
						innerClass="mt-2"
					>
						<EmbedQuoteContent
							uid={props.uid}
							// @ts-expect-error: only has what gets shown
							record={{
								author: {
									avatar: author.avatar.value,
									handle: author.handle.value,
									displayName: author.displayName.value,
									did: author.did,
									labels: author.labels.value,
									status: author.status.value,
								},
								embeds: data.embed.value ? [data.embed.value!] : [],
								value: {
									createdAt: record.value.createdAt,
									text: record.value.text,
								},
								editedAt: data.editedAt.value,
							}}
							causes={causes()}
						/>
					</ContentWarning>
				);
			}

			if (type === 'app.bsky.feed.generator') {
				const data = query.data;

				const creator = data.creator;

				return (
					<EmbedFeedContent
						feed={{
							// @ts-expect-error
							creator: {
								handle: creator.handle.value,
							},
							avatar: data.avatar.value,
							displayName: data.name.value,
						}}
					/>
				);
			}

			if (type === 'app.bsky.graph.list') {
				const data = query.data;

				const creator = data.creator;

				return (
					<EmbedListContent
						list={{
							// @ts-expect-error
							creator: {
								handle: creator.handle.value,
							},
							avatar: data.avatar.value,
							purpose: data.purpose.value,
							name: data.name.value,
						}}
					/>
				);
			}

			return null;
		}

		const error = query.error;
		if (error) {
			return (
				<div class="rounded-md border border-divider p-3 text-sm">
					<p class="font-bold">Error adding embed</p>
					<p class="text-de text-muted-fg">{/* @once */ formatQueryError(error)}</p>
				</div>
			);
		}

		return (
			<div class="grid place-items-center rounded-md border border-divider p-4">
				<CircularProgress />
			</div>
		);
	}) as unknown as JSX.Element;
};
