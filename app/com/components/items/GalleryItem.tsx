import CopyIcon from 'lucide-solid/icons/copy';
import EyeIcon from 'lucide-solid/icons/eye';
import HeartIcon from 'lucide-solid/icons/heart';
import MessageSquareIcon from 'lucide-solid/icons/message-square';
import VideoIcon from 'lucide-solid/icons/video';
import { type JSX, createMemo, lazy } from 'solid-js';

import type {
	AppBskyEmbedExternal,
	AppBskyEmbedImages,
	AppBskyEmbedVideo,
	AppBskyFeedDefs,
} from '@atcute/bluesky';

import { CauseLabel, ContextContentList, ContextContentMedia, getModerationUI } from '~/api/moderation';
import { moderatePost } from '~/api/moderation/entities/post';
import type { SignalizedPost } from '~/api/stores/posts';
import { getRecordId } from '~/api/utils/misc';

import { openModal } from '~/com/globals/modals';
import { getModerationOptions } from '~/com/globals/shared';

import { isElementAltClicked, isElementClicked } from '~/utils/interaction';
import { formatCompact } from '~/utils/intl/number';
import { clsx } from '~/utils/misc';

import { SnippetType, detectSnippet } from '~/com/lib/snippet';

import { LINK_POST, useLinking } from '~/com/components/Link';
import { asGalleryView, galleryToImages } from '~/com/components/embeds/gallery';

const ImageViewerDialog = /*#__PURE__*/ lazy(() => import('~/com/components/dialogs/ImageViewerDialog'));
const VideoViewerDialog = /*#__PURE__*/ lazy(() => import('~/com/components/dialogs/VideoViewerDialog'));

const isDesktop = import.meta.env.VITE_MODE === 'desktop';

export interface GalleryItemProps {
	post: SignalizedPost;
}

const GalleryItem = (props: GalleryItemProps) => {
	const linking = useLinking();

	return (() => {
		const post = props.post;
		const embed = post.embed.value;

		const image = getPostImage(embed);
		const video = getPostVideo(embed);
		const gif = !image && !video ? getPostGif(embed) : undefined;

		if ((!image && !video && !gif) || (image && video)) {
			return null;
		}

		// There's only media to show here, so it's hidden along with the post
		const blurs = createMemo(() => {
			const causes = moderatePost(post, getModerationOptions(post.uid));

			return ([ContextContentMedia, ContextContentList] as const)
				.map((context) => getModerationUI(causes, context))
				.filter((ui) => ui.b.some((cause) => cause.t === CauseLabel));
		});
		const shouldBlur = () => blurs().length > 0;

		// A GIF's own address is an image too, for when it has no thumbnail
		const thumb = image ? image.images[0].thumb : video ? video.thumbnail : (gif!.thumb ?? gif!.uri);
		const multiple = image ? image.images.length > 1 : false;

		const handleClick = (ev: MouseEvent | KeyboardEvent) => {
			if (!isElementClicked(ev)) {
				return;
			}

			if (isDesktop && (image || video) && ev.shiftKey && blurs().every((ui) => ui.o)) {
				ev.preventDefault();

				if (image) {
					openModal(() => <ImageViewerDialog images={/* @once */ image.images} active={0} />);
				} else if (video) {
					openModal(() => <VideoViewerDialog video={/* @once */ { embed: video }} />);
				}
				return;
			}

			const alt = isElementAltClicked(ev);
			linking.navigate({ type: LINK_POST, actor: post.author.did, rkey: getRecordId(post.uri) }, alt);
		};

		return (
			<div
				tabindex={0}
				onClick={handleClick}
				onAuxClick={handleClick}
				onKeyDown={handleClick}
				class="group relative aspect-square w-full min-w-0 cursor-pointer select-none overflow-hidden bg-muted text-white"
			>
				<img src={thumb} class={clsx([`h-full w-full object-cover`, shouldBlur() && `scale-110 blur`])} />

				{isDesktop && (
					<div class="invisible absolute inset-0 grid place-items-center bg-black/50 group-hover:visible">
						<div class="flex flex-col gap-1 font-medium">
							<div class="flex items-center justify-center gap-2">
								<HeartIcon class="text-base" />
								<span class="text-sm">{formatCompact(post.likeCount.value)}</span>
							</div>
							<div class="flex items-center justify-center gap-2">
								<MessageSquareIcon class="text-base" />
								<span class="text-sm">{formatCompact(post.replyCount.value)}</span>
							</div>
						</div>
					</div>
				)}

				<div class="absolute left-0 right-0 top-0 m-2 flex items-center justify-end gap-2 text-lg">
					{shouldBlur() && <EyeIcon class="drop-shadow" />}
					{video && <VideoIcon class="drop-shadow" />}
					{gif && <span class="text-xs font-bold drop-shadow">GIF</span>}
					{multiple && <CopyIcon class="drop-shadow" />}
				</div>
			</div>
		);
	}) as unknown as JSX.Element;
};

export default GalleryItem;

const getPostImage = (embed: AppBskyFeedDefs.PostView['embed']): AppBskyEmbedImages.View | undefined => {
	if (embed) {
		const gallery = asGalleryView(embed);
		if (gallery) {
			const view = galleryToImages(gallery);
			return view.images.length > 0 ? view : undefined;
		}

		if (embed.$type === 'app.bsky.embed.images#view') {
			return embed;
		}

		if (embed.$type === 'app.bsky.embed.recordWithMedia#view') {
			return getPostImage(embed.media);
		}
	}
};

const getPostVideo = (embed: AppBskyFeedDefs.PostView['embed']): AppBskyEmbedVideo.View | undefined => {
	if (embed) {
		if (embed.$type === 'app.bsky.embed.video#view') {
			return embed;
		}

		if (embed.$type === 'app.bsky.embed.recordWithMedia#view') {
			return getPostVideo(embed.media);
		}
	}
};

const getPostGif = (
	embed: AppBskyFeedDefs.PostView['embed'],
): AppBskyEmbedExternal.ViewExternal | undefined => {
	if (embed) {
		if (embed.$type === 'app.bsky.embed.external#view') {
			return detectSnippet(embed.external).t === SnippetType.BLUESKY_GIF ? embed.external : undefined;
		}

		if (embed.$type === 'app.bsky.embed.recordWithMedia#view') {
			return getPostGif(embed.media);
		}
	}
};
