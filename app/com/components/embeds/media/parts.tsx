import GlobeIcon from 'lucide-solid/icons/globe';
import PlayIcon from 'lucide-solid/icons/play';

// Small pieces shared by the media embeds. Styling lives in `~/com/styles/embeds.css`.

/** 48px circle, black at 60%, with a white play glyph (36px on side thumbnails) */
export const PlayButton = () => (
	<div class="media-play">
		<PlayIcon fill="currentColor" />
	</div>
);

export const Globe = () => <GlobeIcon class="media-globe" />;

/** The ALT and GIF badges, on a solid background */
export const Badge = (props: { label: string; left?: boolean }) => (
	<div class={`media-badge` + (props.left ? ` media-badge-left` : ``)} aria-hidden="true">
		{props.label}
	</div>
);
