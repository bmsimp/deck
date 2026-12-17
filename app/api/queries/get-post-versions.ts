import { ok } from '@atcute/client';
import type { ResourceUri } from '@atcute/lexicons';
import type { QueryFunctionContext as QC } from '@mary/solid-query';

import { publicAppView } from '../globals/agent';
import { type EditHistoryVersion, buildEditHistory } from '../utils/edit-history';

/** The post has no versions to show, likely because it was deleted. */
export class PostVersionsNotFoundError extends Error {
	constructor() {
		super(`This post couldn't be found. It may have been deleted.`);
		this.name = 'PostVersionsNotFoundError';
	}
}

/** Keyed by the current CID as well, so that a newer edit isn't hidden by an older result. */
export const getPostVersionsKey = (uri: string, cid: string) => {
	return ['getPostVersions', uri, cid] as const;
};

/**
 * Loads a post's edit history. Any account can see it, so it's asked of the
 * signed-out AppView, which needs no extra OAuth scope. The versions share the
 * post's URI, so they're kept out of the post store, where they'd overwrite
 * the loaded post.
 */
export const getPostVersions = async (ctx: QC<ReturnType<typeof getPostVersionsKey>>) => {
	const [, uri] = ctx.queryKey;

	const response = await publicAppView.get('app.bsky.feed.getPostVersions', {
		signal: ctx.signal,
		params: { uri: uri as ResourceUri },
	});

	if (!response.ok && response.data.error === 'NotFound') {
		throw new PostVersionsNotFoundError();
	}

	const data = ok(response);

	if (data.versions.length === 0) {
		throw new PostVersionsNotFoundError();
	}

	return buildEditHistory(data.versions) satisfies EditHistoryVersion[];
};
