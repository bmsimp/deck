import type { Did } from '@atcute/lexicons';

import type { NewPane, PaneConfig } from '../../../globals/panes';

export type AddFn = <T extends PaneConfig>(partial: NewPane<T>) => void;

export interface PaneCreatorProps {
	uid: Did;
	onAdd: AddFn;
}
