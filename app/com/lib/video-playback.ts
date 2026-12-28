import { SnippetSource } from './snippet';

/** Where a video plays once it's clicked */
export type VideoPlayback = 'viewer' | 'post';

export const DEFAULT_VIDEO_PLAYBACK: VideoPlayback = 'viewer';

/** Whether a video uploaded to Bluesky opens in the viewer */
export const videoOpensInViewer = (playback: VideoPlayback = DEFAULT_VIDEO_PLAYBACK): boolean => {
	return playback === 'viewer';
};

/** Same for a link with a player. Only YouTube uses the viewer, the rest always play in the post. */
export const linkOpensInViewer = (source: SnippetSource, playback?: VideoPlayback): boolean => {
	return source === SnippetSource.YOUTUBE && videoOpensInViewer(playback);
};
