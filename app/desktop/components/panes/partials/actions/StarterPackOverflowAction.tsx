import type { JSX } from 'solid-js';

import type { StarterPackSummary } from '~/api/queries/get-starter-pack';
import { getStarterPackUrl } from '~/api/utils/links';

import { MenuItem, MenuItemIcon, MenuRoot } from '~/com/primitives/menu';

import { Flyout } from '~/com/components/Flyout';

import LaunchIcon from '~/com/icons/baseline-launch';
import LinkIcon from '~/com/icons/baseline-link';

export interface StarterPackOverflowActionProps {
	pack: StarterPackSummary;
	children: JSX.Element;
}

const StarterPackOverflowAction = (props: StarterPackOverflowActionProps) => {
	return (() => {
		const url = getStarterPackUrl(props.pack.uri);

		return (
			<Flyout button={props.children} placement="bottom-end">
				{({ close, menuProps }) => (
					<div {...menuProps} class={/* @once */ MenuRoot()}>
						<a href={url} target="_blank" onClick={close} class={/* @once */ MenuItem()}>
							<LaunchIcon class={/* @once */ MenuItemIcon()} />
							<span>Open in Bluesky app</span>
						</a>

						<button
							onClick={() => {
								close();
								navigator.clipboard.writeText(url);
							}}
							class={/* @once */ MenuItem()}
						>
							<LinkIcon class={/* @once */ MenuItemIcon()} />
							<span>Copy link</span>
						</button>
					</div>
				)}
			</Flyout>
		);
	}) as unknown as JSX.Element;
};

export default StarterPackOverflowAction;
