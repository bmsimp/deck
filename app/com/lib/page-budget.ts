/** How many pages a filtered column loads by itself before it asks to keep looking */
export const AUTO_LOAD_PAGES = 5;

export interface PageBudget {
	/** Start another run of pages: the end came into view, or "Keep looking" was pressed */
	restart(pages: number): void;
	/** Whether the column may load another page by itself, having loaded this many */
	allows(pages: number): boolean;
}

/**
 * Keeps a filtered column that matches few posts from loading pages without
 * end while its end stays in view. Opening the column starts the first run.
 */
export const createPageBudget = (limit = AUTO_LOAD_PAGES): PageBudget => {
	let start = 0;

	return {
		restart(pages) {
			start = pages;
		},
		allows(pages) {
			// The column was refreshed and holds fewer pages now
			if (pages < start) {
				start = 0;
			}

			return pages - start < limit;
		},
	};
};
