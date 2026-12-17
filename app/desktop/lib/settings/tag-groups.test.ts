import { describe, expect, it, vi } from 'vitest';

import { getAddableTags, isValidTag, saveTagGroup } from './tag-groups';

// The richtext modules load the signed-in accounts from `localStorage` on import.
vi.mock('~/api/globals/agent', () => ({ multiagent: {} }));

describe('getAddableTags', () => {
	it('adds every tag of the group to a post without tags', () => {
		expect(getAddableTags([], ['art', 'illustration'], 8)).toEqual(['art', 'illustration']);
	});

	it('skips tags the post already has, whatever their case', () => {
		expect(getAddableTags(['Art', 'wip'], ['art', 'illustration', 'WIP'], 8)).toEqual(['illustration']);
	});

	it('skips tags repeated within the group', () => {
		expect(getAddableTags([], ['art', 'Art', 'wip'], 8)).toEqual(['art', 'wip']);
	});

	it('stops at the limit, counting only tags that are new', () => {
		expect(getAddableTags(['1', '2', '3', '4', '5', '6'], ['1', 'a', 'b', 'c'], 8)).toEqual(['a', 'b']);
		expect(getAddableTags(['1', '2'], ['a'], 2)).toEqual([]);
	});
});

describe('isValidTag', () => {
	it('allows up to 64 graphemes', () => {
		expect(isValidTag('a'.repeat(64))).toBe(true);
		expect(isValidTag('a'.repeat(65))).toBe(false);
	});

	it('allows up to 640 bytes', () => {
		// 1 grapheme of 25 bytes each
		expect(isValidTag('👨‍👩‍👧‍👦'.repeat(25))).toBe(true);
		expect(isValidTag('👨‍👩‍👧‍👦'.repeat(26))).toBe(false);
	});

	it('rejects an empty tag', () => {
		expect(isValidTag('')).toBe(false);
	});
});

describe('saveTagGroup', () => {
	const createGroups = () => [
		{ name: 'Art', tags: ['art'] },
		{ name: 'Games', tags: ['gamedev'] },
	];

	it('adds a new group at the end', () => {
		const groups = createGroups();

		expect(saveTagGroup(groups, undefined, { name: 'Cats', tags: ['cat'] })).toBe(true);
		expect(groups).toEqual([...createGroups(), { name: 'Cats', tags: ['cat'] }]);
	});

	it('renames and changes a group in place', () => {
		const groups = createGroups();

		expect(saveTagGroup(groups, 'Art', { name: 'Drawing', tags: ['art', 'wip'] })).toBe(true);
		expect(groups).toEqual([
			{ name: 'Drawing', tags: ['art', 'wip'] },
			{ name: 'Games', tags: ['gamedev'] },
		]);
	});

	it('lets a group keep its own name', () => {
		const groups = createGroups();

		expect(saveTagGroup(groups, 'Art', { name: 'Art', tags: ['wip'] })).toBe(true);
		expect(groups[0]).toEqual({ name: 'Art', tags: ['wip'] });
	});

	it("refuses another group's name and changes nothing", () => {
		const groups = createGroups();

		expect(saveTagGroup(groups, undefined, { name: 'Art', tags: ['x'] })).toBe(false);
		expect(saveTagGroup(groups, 'Games', { name: 'Art', tags: ['x'] })).toBe(false);
		expect(groups).toEqual(createGroups());
	});

	it('adds the group back if it was deleted while being edited', () => {
		const groups = createGroups();

		expect(saveTagGroup(groups, 'Gone', { name: 'Gone', tags: ['x'] })).toBe(true);
		expect(groups.at(-1)).toEqual({ name: 'Gone', tags: ['x'] });
	});
});
