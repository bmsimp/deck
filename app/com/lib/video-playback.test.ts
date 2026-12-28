import { describe, expect, it } from 'vitest';

import { SnippetType, detectSnippet } from './snippet';
import { type VideoPlayback, linkOpensInViewer, videoOpensInViewer } from './video-playback';

const linkOpens = (uri: string, playback: VideoPlayback | undefined) => {
	const snippet = detectSnippet({ uri: uri as `${string}:${string}`, description: '' });
	if (snippet.t !== SnippetType.IFRAME) {
		throw new Error(`no player for ${uri}`);
	}

	return linkOpensInViewer(snippet.s, playback);
};

describe('where a clicked video plays', () => {
	it.each([
		['unset', undefined, true],
		['In the viewer', 'viewer', true],
		['In the post', 'post', false],
	] as const)('with the setting %s', (_name, playback, viewer) => {
		expect(videoOpensInViewer(playback)).toBe(viewer);

		expect(linkOpens('https://www.youtube.com/watch?v=abc', playback)).toBe(viewer);
		expect(linkOpens('https://youtu.be/abc', playback)).toBe(viewer);
		expect(linkOpens('https://music.youtube.com/watch?v=abc', playback)).toBe(viewer);

		// SoundCloud always plays in the post
		expect(linkOpens('https://soundcloud.com/artist/track', playback)).toBe(false);
	});
});
