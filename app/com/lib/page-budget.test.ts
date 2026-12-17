import { describe, expect, it } from 'vitest';

import { AUTO_LOAD_PAGES, createPageBudget } from './page-budget';

/** A filtered column where no post matches, so its end never leaves the view */
const createColumn = (available = 100) => {
	const budget = createPageBudget();
	let pages = 0;

	return {
		get pages() {
			return pages;
		},
		/** Loads pages for as long as the column would by itself */
		settle() {
			while (pages < available && budget.allows(pages)) {
				pages++;
			}
		},
		keepLooking() {
			budget.restart(pages);
			this.settle();
		},
		scrollToEnd() {
			budget.restart(pages);
			this.settle();
		},
		refresh() {
			pages = 0;
			this.settle();
		},
		showsKeepLooking() {
			return pages < available && !budget.allows(pages);
		},
	};
};

describe('createPageBudget', () => {
	it('stops after 5 pages and offers to keep looking', () => {
		const column = createColumn();
		column.settle();

		expect(AUTO_LOAD_PAGES).toBe(5);
		expect(column.pages).toBe(5);
		expect(column.showsKeepLooking()).toBe(true);
	});

	it('loads at most 5 more when asked to keep looking', () => {
		const column = createColumn();
		column.settle();
		column.keepLooking();

		expect(column.pages).toBe(10);
		expect(column.showsKeepLooking()).toBe(true);
	});

	it('allows another 5 when the end comes back into view', () => {
		const column = createColumn();
		column.settle();
		column.scrollToEnd();

		expect(column.pages).toBe(10);
	});

	it("doesn't offer to keep looking when there's nothing more", () => {
		const column = createColumn(3);
		column.settle();

		expect(column.pages).toBe(3);
		expect(column.showsKeepLooking()).toBe(false);
	});

	it('starts over after a refresh', () => {
		const column = createColumn();
		column.settle();
		column.keepLooking();
		column.refresh();

		expect(column.pages).toBe(5);
	});
});
