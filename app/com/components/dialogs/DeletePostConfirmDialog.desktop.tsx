import { createEffect, createSignal } from 'solid-js';

import type { AppBskyEmbedExternal, AppBskyEmbedImages, AppBskyFeedThreadgate } from '@atcute/bluesky';
import { ok } from '@atcute/client';
import type { Blob as AtBlob, ResourceUri } from '@atcute/lexicons';
import { type InfiniteData, createMutation } from '@mary/solid-query';

import { multiagent } from '~/api/globals/agent';
import type { ThreadData } from '~/api/models/threads';
import { getGifUserAlt } from '~/api/queries/get-gifs';
import { getPost, getPostKey } from '~/api/queries/get-post';
import type { getPostThreadKey } from '~/api/queries/get-post-thread';
import type { TimelinePage } from '~/api/queries/get-timeline';
import { serializeRichText } from '~/api/richtext/utils';
import { type SignalizedPost, removeCachedPost } from '~/api/stores/posts';
import { producePostDelete } from '~/api/updaters/delete-post';
import { getRecordId } from '~/api/utils/misc';

import { type ComposedImage, getImageFromBlob } from '~/utils/image';
import { modelChecked } from '~/utils/input';
import { mapDefined } from '~/utils/misc';
import { signal } from '~/utils/signals';

import { useComposer } from '~/desktop/components/composer/ComposerContext';
import type { ComposedGif, GateState } from '~/desktop/components/composer/utils/state';

import { closeModal, useModalState } from '../../globals/modals';
import { SnippetType, detectSnippet } from '../../lib/snippet';
import { Button } from '../../primitives/button';
import { DialogActions, DialogBody, DialogHeader, DialogRoot, DialogTitle } from '../../primitives/dialog';
import Checkbox from '../inputs/Checkbox';

import DialogOverlay from './DialogOverlay';

export interface DeletePostConfirmDialogProps {
	/** Expected to be static */
	post: SignalizedPost;
}

const DeletePostConfirmDialog = (props: DeletePostConfirmDialogProps) => {
	const deleteMutation = createMutation((queryClient) => {
		const post = props.post;

		const postUri = post.uri;
		const parentUri = post.record.value.reply?.parent.uri;
		const rootUri = post.record.value.reply?.root.uri;

		const did = post.uid;
		const handle = post.author.handle.value;
		const rkey = getRecordId(postUri);

		return {
			mutationFn: async () => {
				const agent = await multiagent.connect(did);

				await ok(
					agent.rpc.post('com.atproto.repo.deleteRecord', {
						input: {
							repo: did,
							collection: 'app.bsky.feed.post',
							rkey: rkey,
						},
					}),
				);
			},
			onMutate: () => {
				closeModal();
			},
			onSuccess: () => {
				const [updateTimeline, updatePostThread] = producePostDelete(postUri);

				// 1. Remove our cached post
				removeCachedPost(did, postUri);

				// 2. Reset any post thread queries that directly shows the post
				queryClient.resetQueries({
					queryKey: ['getPostThread'],
					predicate: (query) => {
						const [, , actor, post] = query.queryKey as ReturnType<typeof getPostThreadKey>;
						return post === rkey && (actor === did || actor === handle);
					},
				});

				// 3. Reset post queries
				queryClient.resetQueries({
					queryKey: ['getPost'],
					predicate: (query) => {
						const [, , uri] = query.queryKey as ReturnType<typeof getPostKey>;
						return uri === postUri;
					},
				});

				// 4. Mutate all timeline and post thread queries
				queryClient.setQueriesData<InfiniteData<TimelinePage>>({ queryKey: ['getTimeline'] }, (data) => {
					if (data) {
						return updateTimeline(data);
					}

					return data;
				});

				queryClient.setQueriesData<ThreadData>({ queryKey: ['getPostThread'] }, (data) => {
					if (data) {
						const post = data.post;
						const root = post.record.value.reply?.root.uri;

						// Our posts can be in 3 different places here:
						// 1. the main URI is the root of our post.
						// 3. the root URI is the root of our post.
						if (post.uri === rootUri || (root && root === rootUri)) {
							return updatePostThread(data);
						}
					}

					return data;
				});

				// 5. Re-fetch the parent post to get an accurate view over the reply count
				if (parentUri) {
					queryClient.fetchQuery({
						queryKey: getPostKey(post.uid, parentUri),
						queryFn: getPost,
						staleTime: 0,
					});
				}
			},
		};
	});

	const redraftMutation = createMutation(() => {
		const composer = useComposer();

		return {
			mutationFn: async () => {
				const post = props.post;
				const record = post.record.value;
				const threadgate = post.threadgate.value?.record as AppBskyFeedThreadgate.Main | undefined;

				const uid = post.uid;
				const agent = await multiagent.connect(uid);

				let externalEmbed: AppBskyEmbedExternal.External | undefined;
				let recordEmbedUri: ResourceUri | undefined;
				let imageRefs: AppBskyEmbedImages.Image[] = [];

				{
					const embed = record.embed;

					if (embed) {
						const type = embed.$type;

						if (type === 'app.bsky.embed.external') {
							externalEmbed = embed.external;
						} else if (type === 'app.bsky.embed.images') {
							imageRefs = embed.images;
						} else if (type === 'app.bsky.embed.record') {
							recordEmbedUri = embed.record.uri;
						} else if (type === 'app.bsky.embed.recordWithMedia') {
							const media = embed.media;
							const mediaType = media.$type;

							recordEmbedUri = embed.record.record.uri;

							if (mediaType === 'app.bsky.embed.external') {
								externalEmbed = media.external;
							} else if (mediaType === 'app.bsky.embed.images') {
								imageRefs = media.images;
							}
						}
					}
				}

				const fetchBlob = async (raw: AtBlob) => {
					const bytes = await ok(
						agent.rpc.get('com.atproto.sync.getBlob', {
							as: 'bytes',
							params: {
								did: uid,
								cid: raw.ref.$link,
							},
						}),
					);

					const uint8 = bytes as Uint8Array<ArrayBuffer>;
					return new Blob([uint8], { type: raw.mimeType });
				};

				let gif: ComposedGif | undefined;
				if (externalEmbed && detectSnippet(externalEmbed).t === SnippetType.BLUESKY_GIF) {
					const { uri, title, description, thumb } = externalEmbed;

					gif = {
						uri: uri,
						title: title,
						preview: thumb && (await fetchBlob(thumb as AtBlob)),
						alt: signal(getGifUserAlt(description)),
					};
				}

				const images = await Promise.all(
					imageRefs.map(async (data): Promise<ComposedImage> => {
						const blob = await fetchBlob(data.image as AtBlob);

						const image = await getImageFromBlob(blob);

						return {
							blob: blob,
							ratio: {
								height: image.naturalHeight,
								width: image.naturalWidth,
							},
							alt: signal(data.alt),
						};
					}),
				);

				composer.replace({
					author: uid,
					reply: record.reply?.parent?.uri,
					posts: [
						{
							text: serializeRichText(record.text, record.facets, false),
							external: !gif ? externalEmbed?.uri : undefined,
							gif: gif,
							video: undefined,
							images: images,
							labels: record.labels ? [...record.labels.values.map((label) => label.val)] : [],
							languages: record.langs ? [...record.langs] : [],
							record: recordEmbedUri,
							tags: record.tags ? [...record.tags] : [],
							_parsed: null,
						},
					],
					gate: parseGateRules(threadgate?.allow),
				});
			},
		};
	});

	const [redraft, setRedraft] = createSignal(false);
	const { disableBackdropClose } = useModalState();

	createEffect(() => {
		disableBackdropClose.value = redraftMutation.isPending;
	});

	return (
		<DialogOverlay>
			<fieldset disabled={disableBackdropClose.value} class={/* @once */ DialogRoot({ size: 'sm' })}>
				<div class={/* @once */ DialogHeader()}>
					<h1 class={/* @once */ DialogTitle()}>Delete post?</h1>
				</div>

				<div class={/* @once */ DialogBody({ padded: true, class: 'flex flex-col gap-4' })}>
					<p class="text-sm">
						This can't be undone, the post will be removed from your profile, the timeline of any users that
						follows you, and from search results.
					</p>

					<label class="flex items-center gap-3 pb-2">
						<Checkbox ref={modelChecked(redraft, setRedraft)} />
						<span class="text-sm">Redraft this post</span>
					</label>
				</div>

				<div class={/* @once */ DialogActions()}>
					<button onClick={closeModal} class={/* @once */ Button({ variant: 'ghost' })}>
						Cancel
					</button>
					<button
						onClick={async () => {
							if (redraft()) {
								await redraftMutation.mutateAsync();
							}

							closeModal();
							deleteMutation.mutate();
						}}
						class={/* @once */ Button({ variant: 'primary' })}
					>
						Delete
					</button>
				</div>
			</fieldset>
		</DialogOverlay>
	);
};

export default DeletePostConfirmDialog;

type Rule = NonNullable<AppBskyFeedThreadgate.Main['allow']>[number];

const parseGateRules = (rules: Rule[] | undefined): GateState => {
	if (rules) {
		if (rules.length === 1) {
			const rule = rules[0];

			if (rule.$type === 'app.bsky.feed.threadgate#followingRule') {
				return { type: 'f' };
			}
			if (rule.$type === 'app.bsky.feed.threadgate#mentionRule') {
				return { type: 'm' };
			}
		}

		return {
			type: 'c',
			follows: rules.some((r) => r.$type === 'app.bsky.feed.threadgate#followingRule'),
			mentions: rules.some((r) => r.$type === 'app.bsky.feed.threadgate#mentionRule'),
			lists: mapDefined(rules, (r) => (r.$type === 'app.bsky.feed.threadgate#listRule' ? r.list : undefined)),
		};
	}

	return { type: 'e' };
};
