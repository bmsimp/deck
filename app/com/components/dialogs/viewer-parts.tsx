import EyeIcon from 'lucide-solid/icons/eye';
import EyeOffIcon from 'lucide-solid/icons/eye-off';
import XIcon from 'lucide-solid/icons/x';

import { clsx } from '~/utils/misc';

import { closeModal } from '../../globals/modals';
import { Interactive } from '../../primitives/interactive';

// Controls shared by the image and the video viewer

export const viewerIconButton = Interactive({
	class: `pointer-events-auto grid h-8 w-8 place-items-center rounded-full bg-black/70 text-base text-white`,
});

const altButton = Interactive({
	class: `group pointer-events-auto flex h-8 place-items-center rounded-full bg-black/70 px-2 text-base text-white`,
});

export const ViewerCloseButton = () => (
	<button title="Close viewer" onClick={() => closeModal()} class={viewerIconButton}>
		<XIcon class="drop-shadow" />
	</button>
);

export interface ViewerAltButtonProps {
	shown: boolean;
	onToggle: () => void;
}

export const ViewerAltButton = (props: ViewerAltButtonProps) => (
	<button
		title="Toggle alternative text display"
		onClick={() => props.onToggle()}
		class={clsx([altButton, props.shown && `is-active`])}
	>
		<span class="pl-0.5 pr-2 text-xs font-bold drop-shadow">ALT</span>
		<EyeOffIcon class="drop-shadow group-[.is-active]:hidden" />
		<EyeIcon class="hidden drop-shadow group-[.is-active]:block" />
	</button>
);
