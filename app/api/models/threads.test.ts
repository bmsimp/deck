import { describe, expect, it } from 'vitest';

import type { AppBskyFeedDefs } from '@atcute/bluesky';

import { collapseHiddenReplies, createThreadData } from './threads';

const UID = 'did:plc:mememememememememememe';

const uri = (rkey: string) => `at://${UID}/app.bsky.feed.post/${rkey}`;

const thread = (rkey: string, replies: object[] = []) => {
	return {
		$type: 'app.bsky.feed.defs#threadViewPost',
		post: {
			uri: uri(rkey),
			cid: rkey,
			author: { did: UID, handle: 'me.test', viewer: {} },
			record: { $type: 'app.bsky.feed.post', text: rkey, createdAt: '2026-12-16T10:00:00.000Z' },
			indexedAt: '2026-12-16T10:00:00.000Z',
		},
		replies,
	};
};

const getDescendants = (root: object) => {
	return createThreadData(UID, root as AppBskyFeedDefs.ThreadViewPost & { $type: any }, 6, 10).descendants;
};

describe('collapseHiddenReplies', () => {
	const descendants = getDescendants(
		thread('root', [thread('a', [thread('a1', [thread('a1x')]), thread('a2')]), thread('b')]),
	);

	const summarize = (hidden: string[]) => {
		return collapseHiddenReplies(descendants, (post) => hidden.includes(post.uri)).map((x) => {
			return 'item' in x ? `${x.type} ${x.item.uri.split('/').at(-1)}` : x.type;
		});
	};

	it('puts one row in the place of a hidden reply and everything below it', () => {
		expect(summarize([uri('a')])).toEqual(['hidden a', 'post b']);
		expect(summarize([uri('a1')])).toEqual(['post a', 'hidden a1', 'post a2', 'post b']);
	});

	it('keeps the lines that connect it to the rest of the thread', () => {
		const [, original] = descendants;
		const [, collapsed] = collapseHiddenReplies(descendants, (post) => post.uri === uri('a1'));

		expect(collapsed).toMatchObject({
			parentUri: uri('a'),
			depth: original.depth,
			lines: original.lines,
		});
	});

	it('changes nothing when no replies are hidden', () => {
		expect(collapseHiddenReplies(descendants, () => false)).toEqual(descendants);
	});
});
