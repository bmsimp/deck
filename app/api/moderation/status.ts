import type { Did } from '@atcute/lexicons';

import type { LabelerDefinitions } from '../classes/labeler-definitions';
import type { AccountPreferences } from '../preferences';

import { getAccountLabelers } from './options';

/**
 * - `loading`: we don't know yet how content should look for this account
 * - `defaults`: its preferences can't be read, so it has Bluesky's defaults
 * - `incomplete`: some of its labelers can't be read, so their labels don't apply
 * - `ready`: everything applies
 */
export type ModerationStatus = 'loading' | 'defaults' | 'incomplete' | 'ready';

export const getModerationStatus = (
	prefs: AccountPreferences | undefined,
	error: unknown,
	definitions: Pick<LabelerDefinitions, 'get' | 'hasFailed'>,
): ModerationStatus => {
	if (!prefs && error === undefined) {
		return 'loading';
	}

	const unknown = getAccountLabelers(prefs).filter((did: Did) => definitions.get(did) === undefined);

	if (unknown.some((did) => !definitions.hasFailed(did))) {
		return 'loading';
	}

	if (!prefs) {
		return 'defaults';
	}

	return unknown.length > 0 ? 'incomplete' : 'ready';
};
