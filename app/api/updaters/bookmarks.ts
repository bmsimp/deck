import type { InfiniteData } from '@mary/solid-query';

import type { TimelinePage } from '../queries/get-timeline';
import type { SignalizedPost } from '../stores/posts';

/** Adds the post to the top of a loaded Bookmarks column, or removes it from there. */
export const updateBookmarksTimeline = (
	data: InfiniteData<TimelinePage>,
	post: SignalizedPost,
	bookmarked: boolean,
): InfiniteData<TimelinePage> => {
	const pages = data.pages.map((page) => ({
		...page,
		slices: page.slices.filter((slice) => slice.items[0].post.uri !== post.uri),
	}));

	const first = pages[0];

	if (bookmarked) {
		// The top post stays the one Bluesky listed, which auto-loading looks for, as Bluesky takes a moment to list this one
		first.slices.unshift({ items: [{ post, reason: undefined }] });
	} else if (first.topUri === post.uri) {
		first.topUri = pages.find((page) => page.slices.length > 0)?.slices[0].items[0].post.uri;
	}

	return { ...data, pages };
};
