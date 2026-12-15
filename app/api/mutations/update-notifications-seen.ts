import { ok } from '@atcute/client';
import type { Did } from '@atcute/lexicons';

import { multiagent } from '../globals/agent';

export const updateNotificationsSeen = async (uid: Did, date = new Date()) => {
	const agent = await multiagent.connect(uid);

	await ok(
		agent.rpc.post('app.bsky.notification.updateSeen', { as: null, input: { seenAt: date.toISOString() } }),
	);
};
