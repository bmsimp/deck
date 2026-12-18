import LinkOffIcon from 'lucide-solid/icons/link-off';

import type { Did } from '@atcute/lexicons';

import { detachedLabel } from './record-labels';
import { RecordPlaceholder } from './record-parts';

export interface EmbedRecordDetachedProps {
	/** Expected to be static. The account of the column it's shown in. */
	uid: Did;
	/** Expected to be static. The quoted post's URI. */
	uri: string;
}

/** A quote that the quoted author removed their post from */
const EmbedRecordDetached = (props: EmbedRecordDetachedProps) => {
	return <RecordPlaceholder icon={LinkOffIcon} label={/* @once */ detachedLabel(props.uri, props.uid)} />;
};

export default EmbedRecordDetached;
