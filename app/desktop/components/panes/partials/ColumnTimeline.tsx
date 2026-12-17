import { Show } from 'solid-js';

import type { Did } from '@atcute/lexicons';

import type { TimelineParams } from '~/api/queries/get-timeline';

import TimelineGalleryList from '~/com/components/lists/TimelineGalleryList';
import TimelineList from '~/com/components/lists/TimelineList';

export interface ColumnTimelineProps {
	uid: Did;
	params: TimelineParams;
}

/** A column's timeline, as full posts or as a grid view */
const ColumnTimeline = (props: ColumnTimelineProps) => {
	return (
		<Show
			when={'grid' in props.params && props.params.grid}
			fallback={<TimelineList uid={props.uid} params={props.params} />}
		>
			<TimelineGalleryList uid={props.uid} params={props.params} loadOnScroll />
		</Show>
	);
};

export default ColumnTimeline;
