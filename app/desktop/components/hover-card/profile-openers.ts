import type { Did } from '@atcute/lexicons';

type ProfileOpener = (actor: Did) => void;

const openers = new Map<string, ProfileOpener>();
let nextId = 0;

/**
 * Lets a profile hover card open a profile the way a link in the column it
 * came from would. The card floats outside the column, so it can't reach the
 * column's linking context itself. Returns the id to put on triggers and a
 * function that removes the opener.
 */
export const registerProfileOpener = (open: ProfileOpener): [id: string, dispose: () => void] => {
	const id = '' + nextId++;
	openers.set(id, open);

	return [id, () => openers.delete(id)];
};

export const openProfile = (id: string, actor: Did) => {
	openers.get(id)?.(actor);
};
