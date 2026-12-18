import type { Component, ComponentProps, JSX } from 'solid-js';

import { Interactive } from '../../primitives/interactive';

/** The link around a feed, list or starter pack card: a focus ring, no fill */
export const recordLink = Interactive({ variant: 'none', class: `record-link rounded-[12px]` });

export interface RecordPlaceholderProps {
	icon: Component<ComponentProps<'svg'>>;
	label: string;
	/** A "View" pill on the right */
	action?: JSX.Element;
}

/** One row standing in for a record that can't be shown. The same in every width. */
export const RecordPlaceholder = (props: RecordPlaceholderProps) => {
	const Icon = props.icon;

	return (
		<div class="embed-card record-placeholder">
			<Icon />
			<span class="record-placeholder-label">{props.label}</span>
			{props.action}
		</div>
	);
};
