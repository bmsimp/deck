import { describe, expect, it } from 'vitest';

import { PANE_TYPE_SEARCH, type PaneType, labelizePaneType } from './panes';

describe('labelizePaneType', () => {
	it('names search columns and columns from a newer version', () => {
		expect(labelizePaneType(PANE_TYPE_SEARCH)).toBe('Search');
		expect(labelizePaneType('hologram' as PaneType)).toBe('Unknown column');
	});
});
