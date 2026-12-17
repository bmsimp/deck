import { describe, expect, it } from 'vitest';

import { DEFAULT_MODERATION_LABELER } from '../globals/defaults';

import { createUnknownLabeler } from './options';
import { createReportSubject, getReportServices } from './report';

const ALICE = 'did:plc:alicealicealicealicealic';
const LABELER = 'did:plc:labelerlabelerlabelerla';

const CID = 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

describe('what gets reported', () => {
	it('names the account and the conversation', () => {
		expect(createReportSubject({ type: 'convo', did: ALICE, convoId: 'abc' })).toEqual({
			$type: 'chat.bsky.convo.defs#convoRef',
			did: ALICE,
			convoId: 'abc',
		});
	});

	it('keeps reporting accounts and records as before', () => {
		expect(createReportSubject({ type: 'profile', did: ALICE })).toEqual({
			$type: 'com.atproto.admin.defs#repoRef',
			did: ALICE,
		});

		const uri = `at://${ALICE}/app.bsky.feed.post/3mabcpost` as const;
		expect(createReportSubject({ type: 'post', uri, cid: CID })).toEqual({
			$type: 'com.atproto.repo.strongRef',
			uri,
			cid: CID,
		});
	});
});

describe('who can receive a report', () => {
	const services = [createUnknownLabeler(LABELER), createUnknownLabeler(DEFAULT_MODERATION_LABELER)];

	it("is only Bluesky's own labeler for conversations", () => {
		const target = { type: 'convo', did: ALICE, convoId: 'abc' } as const;
		expect(getReportServices(target, services).map((s) => s.did)).toEqual([DEFAULT_MODERATION_LABELER]);
	});

	it('is any labeler for everything else', () => {
		expect(getReportServices({ type: 'profile', did: ALICE }, services)).toEqual(services);
	});
});
