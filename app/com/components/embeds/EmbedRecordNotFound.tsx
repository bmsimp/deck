import TrashIcon from 'lucide-solid/icons/trash';

import { notFoundLabel } from './record-labels';
import { RecordPlaceholder } from './record-parts';

export interface EmbedRecordNotFoundProps {
	/** Expected to be static. The record's URI, to say whether it was a post, feed or list. A post if left out. */
	uri?: string;
}

const EmbedRecordNotFound = (props: EmbedRecordNotFoundProps) => {
	return <RecordPlaceholder icon={TrashIcon} label={/* @once */ notFoundLabel(props.uri)} />;
};

export default EmbedRecordNotFound;
