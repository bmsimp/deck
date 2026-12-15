import type { AppBskyEmbedExternal, AppBskyFeedDefs, AppBskyFeedPost } from '@atcute/client/lexicons';

type RecordEmbed = AppBskyFeedPost.Record['embed'];
type ViewEmbed = AppBskyFeedDefs.PostView['embed'];

// TODO(#1): replace with @atcute types after upgrade
// `app.bsky.embed.gallery` (record) and `app.bsky.embed.gallery#view`, only the
// fields needed here: both `#image` and `#viewImage` items carry `alt`.
type GalleryEmbed = { $type: string; items: { alt?: string }[] };

const isGallery = (embed: { $type?: string }): embed is { $type?: string } & GalleryEmbed => {
	const type = embed.$type;
	return type === 'app.bsky.embed.gallery' || type === 'app.bsky.embed.gallery#view';
};

export const unwrapPostEmbedText = (embed: RecordEmbed | ViewEmbed): string => {
	let str = '';

	let external: AppBskyEmbedExternal.External | AppBskyEmbedExternal.ViewExternal | undefined;
	let images: { alt?: string }[] | undefined;

	if (embed) {
		const type = embed.$type;

		if (isGallery(embed)) {
			images = embed.items;
		} else if (type === 'app.bsky.embed.external' || type === 'app.bsky.embed.external#view') {
			external = embed.external;
		} else if (type === 'app.bsky.embed.images' || type === 'app.bsky.embed.images#view') {
			images = embed.images;
		} else if (type === 'app.bsky.embed.recordWithMedia' || type === 'app.bsky.embed.recordWithMedia#view') {
			const media = embed.media;
			const mediatype = media.$type;

			if (isGallery(media)) {
				images = media.items;
			} else if (mediatype === 'app.bsky.embed.external' || mediatype === 'app.bsky.embed.external#view') {
				external = media.external;
			} else if (mediatype === 'app.bsky.embed.images' || mediatype === 'app.bsky.embed.images#view') {
				images = media.images;
			}
		}

		if (external) {
			str += ' ' + external.title;
		}

		if (images) {
			for (let i = 0, il = images.length; i < il; i++) {
				str += ' ' + (images[i].alt ?? '');
			}
		}
	}

	return str;
};
