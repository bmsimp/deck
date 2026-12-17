import type { ComAtprotoAdminDefs, ComAtprotoRepoStrongRef } from '@atcute/atproto';
import type { ChatBskyConvoDefs } from '@atcute/bluesky';
import type { $type, Did, ResourceUri } from '@atcute/lexicons';

import { DEFAULT_MODERATION_LABELER } from '../globals/defaults';

import type { ModerationService } from '.';

export type ReportTarget =
	| { type: 'convo'; did: Did; convoId: string }
	| { type: 'feed'; uri: ResourceUri; cid: string }
	| { type: 'list'; uri: ResourceUri; cid: string }
	| { type: 'post'; uri: ResourceUri; cid: string }
	| { type: 'profile'; did: Did };

type ReportSubject = $type.enforce<ComAtprotoAdminDefs.RepoRef | ComAtprotoRepoStrongRef.Main>;

export const createReportSubject = (target: ReportTarget): ReportSubject => {
	switch (target.type) {
		case 'convo': {
			const subject: $type.enforce<ChatBskyConvoDefs.ConvoRef> = {
				$type: 'chat.bsky.convo.defs#convoRef',
				did: target.did,
				convoId: target.convoId,
			};

			// The lexicon doesn't list this one, but it allows for others and this is
			// what Bluesky's labeler takes.
			return subject as unknown as ReportSubject;
		}
		case 'profile': {
			return { $type: 'com.atproto.admin.defs#repoRef', did: target.did };
		}
		default: {
			return { $type: 'com.atproto.repo.strongRef', uri: target.uri, cid: target.cid };
		}
	}
};

/** Which labelers can receive this report. Only Bluesky's own can look into chats. */
export const getReportServices = (
	target: ReportTarget,
	services: ModerationService[],
): ModerationService[] => {
	if (target.type === 'convo') {
		return services.filter((service) => service.did === DEFAULT_MODERATION_LABELER);
	}

	return services;
};
