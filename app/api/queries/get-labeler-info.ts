import type { AppBskyLabelerDefs } from '@atcute/bluesky';
import { ClientResponseError, ok } from '@atcute/client';
import type { Did } from '@atcute/lexicons';
import type { QueryFunctionContext as QC } from '@mary/solid-query';

import { publicAppView } from '../globals/agent';
import { interpretServiceDefinition } from '../moderation/service';

export const getLabelerInfoKey = (did: Did) => {
	return ['/getLabelerInfo', did] as const;
};
export const getLabelerInfo = async (ctx: QC<ReturnType<typeof getLabelerInfoKey>>) => {
	const [, did] = ctx.queryKey;

	const data = await ok(
		publicAppView.get('app.bsky.labeler.getServices', {
			signal: ctx.signal,
			params: {
				dids: [did],
				detailed: true,
			},
		}),
	);

	const result = data.views[0] as AppBskyLabelerDefs.LabelerViewDetailed;

	if (!result) {
		throw new ClientResponseError({
			status: 400,
			data: { error: 'NotFound', message: `Service not found: ${did}` },
		});
	}

	return interpretServiceDefinition(result);
};
