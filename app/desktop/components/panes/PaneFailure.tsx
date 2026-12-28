import TrashIcon from 'lucide-solid/icons/trash';

import { IconButton } from '~/com/primitives/icon-button';

import { labelizePaneType } from '../../globals/panes';

import FailureMessage, { type FailureMessageProps } from './FailureMessage';
import Pane from './Pane';
import { usePaneContext } from './PaneContext';
import { confirmDeletePane } from './confirm-delete-pane';

/**
 * Stands in for a column that can't be shown. Nothing here can be lazy-loaded,
 * since it's also what shows when code can't be fetched.
 */
const PaneFailure = (props: FailureMessageProps) => {
	const { pane, deletePane } = usePaneContext();

	return (
		<Pane
			title={/* @once */ labelizePaneType(pane.type)}
			actions={
				<button
					title="Delete column"
					onClick={() => confirmDeletePane(deletePane)}
					class={/* @once */ IconButton({ edge: 'right', color: 'muted' })}
				>
					<TrashIcon />
				</button>
			}
		>
			<FailureMessage {...props} />
		</Pane>
	);
};

export default PaneFailure;
