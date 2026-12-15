import { ok } from '@atcute/client';
import type { Blob as AtBlob, Did } from '@atcute/lexicons';

import { multiagent } from '../globals/agent';

interface BlobMetadata {
	u: Did;
	b: AtBlob;
}

const cache = new WeakMap<Blob, BlobMetadata>();

export const uploadBlob = async <T extends string = string>(uid: Did, blob: Blob): Promise<AtBlob<T>> => {
	let meta = cache.get(blob);

	if (!meta || meta.u !== uid) {
		const agent = await multiagent.connect(uid);

		const data = await ok(agent.rpc.post('com.atproto.repo.uploadBlob', { input: blob }));

		cache.set(blob, (meta = { u: uid, b: data.blob }));
	}

	return meta.b as AtBlob<T>;
};

export const getUploadedBlob = <T extends string = string>(uid: Did, blob: Blob): AtBlob<T> | undefined => {
	const meta = cache.get(blob);
	return meta && meta.u === uid ? (meta.b as AtBlob<T>) : undefined;
};
