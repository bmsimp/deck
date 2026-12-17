import { expect, it, vi } from 'vitest';

import { DEFAULT_MODERATION_LABELER } from '../globals/defaults';
import { createModerationOptions } from '../moderation/options';

import { searchProfiles, searchProfilesKey } from './search-profiles';

const UID = 'did:plc:mememememememememememe';

vi.mock('../globals/agent', () => ({
	multiagent: {
		connect: async () => ({
			rpc: {
				get: async () => ({
					ok: true,
					status: 200,
					data: {
						cursor: 'next',
						actors: [
							{ did: 'did:plc:alice', handle: 'alice.test' },
							{
								did: 'did:plc:spam',
								handle: 'spam.test',
								labels: [
									{
										src: DEFAULT_MODERATION_LABELER,
										uri: 'did:plc:spam',
										val: '!hide',
										cts: '2026-12-16T10:00:00.000Z',
									},
								],
							},
						],
					},
				}),
			},
		}),
	},
}));
vi.mock('../globals/platform', () => ({ systemLanguages: ['en'] }));

it('leaves out people that the account hides', async () => {
	const device = { keywords: [], hideReposts: [], tempMutes: {} };
	const page = await searchProfiles({
		queryKey: searchProfilesKey(UID, 'cats'),
		signal: new AbortController().signal,
		pageParam: undefined,
		meta: { moderation: createModerationOptions(UID, undefined, device, () => undefined) },
	} as any);

	expect(page.profiles.map((profile) => profile.handle.value)).toEqual(['alice.test']);
	expect(page.cursor).toBe('next');
});
