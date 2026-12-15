import { type Client, ok } from '@atcute/client';
import type { Did, Handle } from '@atcute/lexicons';

import { isDid } from '../utils/misc';

const _getDid = async (rpc: Client, actor: string, signal?: AbortSignal) => {
	let did: Did;
	if (isDid(actor)) {
		did = actor;
	} else {
		const data = await ok(
			rpc.get('com.atproto.identity.resolveHandle', {
				signal: signal,
				params: { handle: actor as Handle },
			}),
		);

		did = data.did;
	}

	return did;
};

export default _getDid;
