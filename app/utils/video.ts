import type { Signal } from './signals';

// https://bsky.app/profile/bsky.app/post/3mni6hmaff22u
const MAX_VIDEO_SIZE = 300_000_000;
const MAX_VIDEO_DURATION = 10 * 60;

// Limits of `app.bsky.embed.video`
const MAX_CAPTION_SIZE = 20_000;
export const MAX_CAPTIONS = 20;

export const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm', 'video/mpeg'];

export interface VideoCaption {
	/** Language code */
	lang: string;
	file: File;
}

export interface ComposedVideo {
	file: Blob;
	/** Missing if the browser can't read the video */
	ratio: { width: number; height: number } | undefined;
	alt: Signal<string>;
	captions: VideoCaption[];
}

/** Says why a file can't be posted as a video, if it can't. */
export const getVideoFileError = (file: Blob): string | undefined => {
	if (!VIDEO_TYPES.includes(file.type)) {
		return `This video format isn't supported, use MP4, MOV, WebM or MPEG`;
	}

	if (file.size === 0) {
		return `This video file is empty`;
	}

	if (file.size > MAX_VIDEO_SIZE) {
		return `Videos can't be larger than 300 MB`;
	}
};

/** Says why a video can't be posted because of how long it is, if it can't. */
export const getVideoDurationError = (duration: number | undefined): string | undefined => {
	if (duration !== undefined && duration > MAX_VIDEO_DURATION) {
		return `Videos can't be longer than 10 minutes`;
	}
};

/** Says why a file can't be used as captions, if it can't. */
export const getCaptionError = async (file: Blob): Promise<string | undefined> => {
	if (file.size > MAX_CAPTION_SIZE) {
		return `Caption files can't be larger than 20 kB`;
	}

	if (!/^\uFEFF?WEBVTT(?:\s|$)/.test(await file.text())) {
		return `Captions have to be a WebVTT (.vtt) file`;
	}
};

export interface VideoMetadata {
	ratio: ComposedVideo['ratio'];
	/** In seconds, missing if the file doesn't say */
	duration: number | undefined;
}

/**
 * Reads the metadata of a video. Browsers can't read every format that Bluesky
 * accepts, so not getting any doesn't mean that the video can't be posted.
 */
export const getVideoMetadata = (file: Blob): Promise<VideoMetadata> => {
	return new Promise((resolve) => {
		const url = URL.createObjectURL(file);
		const video = document.createElement('video');

		const finish = () => {
			clearTimeout(timeout);

			const { videoWidth: width, videoHeight: height, duration } = video;
			resolve({
				ratio: width > 0 && height > 0 ? { width, height } : undefined,
				duration: Number.isFinite(duration) ? duration : undefined,
			});

			video.onloadedmetadata = video.onerror = null;
			video.removeAttribute('src');
			video.load();
			URL.revokeObjectURL(url);
		};

		const timeout = setTimeout(finish, 10_000);

		video.preload = 'metadata';
		video.onloadedmetadata = video.onerror = finish;
		video.src = url;
	});
};
