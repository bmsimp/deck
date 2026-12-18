import type { Did } from '@atcute/lexicons';

/** Selects an element that opens a profile hover card */
export const HOVER_TRIGGER = '[data-hover-actor]';

/** What a trigger opens a profile hover card for */
export interface HoverTrigger {
	el: HTMLElement;
	/** Profile shown */
	actor: Did;
	/** The column's account, which loads the profile and follows as itself */
	uid: Did;
	/** Opener of the column the trigger is in */
	opener: string;
}

/**
 * Data attributes that make an element open a profile hover card for `actor`,
 * loaded as `uid` and opened through the column's `opener`.
 */
export const profileHoverAttrs = (actor: Did, uid: Did, opener: string) => ({
	'data-hover-actor': actor,
	'data-hover-uid': uid,
	'data-hover-opener': opener,
});

export const readHoverTrigger = (el: HTMLElement): HoverTrigger => {
	const data = el.dataset;
	return { el, actor: data.hoverActor as Did, uid: data.hoverUid as Did, opener: data.hoverOpener! };
};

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
