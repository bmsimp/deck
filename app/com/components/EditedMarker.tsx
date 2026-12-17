import { type JSX, lazy } from 'solid-js';

import type { SignalizedPost } from '~/api/stores/posts';

import { formatAbsDateTime } from '~/utils/intl/time';

import { openModal } from '../globals/modals';

import { LinkingContext, useLinking } from './Link';

const EditHistoryDialog = lazy(() => import('./dialogs/EditHistoryDialog'));

export interface EditedMarkerProps {
	/** When the post was last edited, renders nothing if it never was */
	editedAt: string | undefined;
	/**
	 * The post, for the marker to open its edit history. Left out inside quoted
	 * posts, where the whole quote is already a link, so the marker is plain text.
	 */
	post?: SignalizedPost;
}

/** Goes right after a post's timestamp */
const EditedMarker = (props: EditedMarkerProps) => {
	// Modals are shown outside of the column, so they're handed its links
	const linking = props.post ? useLinking() : undefined;

	return (() => {
		const editedAt = props.editedAt;
		const post = props.post;

		if (editedAt) {
			const title = `Edited ${formatAbsDateTime(editedAt)}`;

			return (
				<>
					<span aria-hidden="true" class="px-1">
						·
					</span>
					{post ? (
						<button
							type="button"
							title={title}
							aria-label={`${title}, show edit history`}
							onClick={() => {
								openModal(() => (
									<LinkingContext.Provider value={linking!}>
										<EditHistoryDialog post={post} />
									</LinkingContext.Provider>
								));
							}}
							class="whitespace-nowrap hover:underline"
						>
							edited
						</button>
					) : (
						<span title={title} class="whitespace-nowrap">
							edited
						</span>
					)}
				</>
			);
		}
	}) as unknown as JSX.Element;
};

export default EditedMarker;
