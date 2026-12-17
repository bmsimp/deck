import type { JSX } from 'solid-js';

import { formatAbsDateTime } from '~/utils/intl/time';

export interface EditedMarkerProps {
	/** When the post was last edited, renders nothing if it never was */
	editedAt: string | undefined;
}

/** Goes right after a post's timestamp */
const EditedMarker = (props: EditedMarkerProps) => {
	return (() => {
		const editedAt = props.editedAt;

		if (editedAt) {
			return (
				<>
					<span class="px-1">·</span>
					<span title={/* @once */ `Edited ${formatAbsDateTime(editedAt)}`} class="whitespace-nowrap">
						edited
					</span>
				</>
			);
		}
	}) as unknown as JSX.Element;
};

export default EditedMarker;
