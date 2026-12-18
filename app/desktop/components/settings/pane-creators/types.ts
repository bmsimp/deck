import type { Did } from '@atcute/lexicons';

import type { DeckConfig, NewPane, PaneConfig } from '../../../globals/panes';

export type AddFn = <T extends PaneConfig>(partial: NewPane<T>) => void;

export interface PaneCreatorProps {
	uid: Did;
	/** The deck that columns are added to */
	deck: DeckConfig;
	onAdd: AddFn;
	/** Adds several columns at once, in this order */
	onAddMany: (partials: NewPane<PaneConfig>[]) => void;
}
