import type {
	AppBskyEmbedExternal,
	AppBskyEmbedImages,
	AppBskyEmbedRecord,
	AppBskyEmbedRecordWithMedia,
	AppBskyEmbedVideo,
} from '@atcute/bluesky';
import type { $type, Blob as AtBlob, LanguageCode } from '@atcute/lexicons';

import type { ComposedVideo } from '~/utils/video';

type VideoEmbed = $type.enforce<AppBskyEmbedVideo.Main>;
type RecordEmbed = $type.enforce<AppBskyEmbedRecord.Main>;

export type MediaEmbed =
	| $type.enforce<AppBskyEmbedImages.Main>
	| $type.enforce<AppBskyEmbedExternal.Main>
	| VideoEmbed;

/**
 * @param blob the uploaded video
 * @param getUploadedCaption gives the blob of an uploaded caption file
 */
export const createVideoEmbed = (
	video: ComposedVideo,
	blob: AtBlob,
	getUploadedCaption: (file: Blob) => AtBlob | undefined,
): VideoEmbed => {
	const { ratio, captions } = video;
	const alt = video.alt.peek();

	return {
		$type: 'app.bsky.embed.video',
		video: blob,
		...(alt && { alt }),
		...(ratio && { aspectRatio: { width: ratio.width, height: ratio.height } }),
		...(captions.length > 0 && {
			captions: captions.map(({ lang, file }) => ({
				lang: lang as LanguageCode,
				file: getUploadedCaption(file)!,
			})),
		}),
	};
};

/** Adds a quoted record to a post, next to its media if there is any. */
export const withRecordEmbed = (
	media: MediaEmbed | undefined,
	record: RecordEmbed,
): RecordEmbed | $type.enforce<AppBskyEmbedRecordWithMedia.Main> => {
	if (!media) {
		return record;
	}

	return { $type: 'app.bsky.embed.recordWithMedia', media, record };
};
