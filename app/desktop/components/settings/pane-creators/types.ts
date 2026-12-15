import type { Did } from '@atcute/lexicons';

import type { PaneConfig } from '../../../globals/panes';

export type AddFn = <T extends PaneConfig>(partial: Omit<T, 'id' | 'size' | 'title' | 'uid'>) => void;

export interface PaneCreatorProps {
	uid: Did;
	onAdd: AddFn;
}
