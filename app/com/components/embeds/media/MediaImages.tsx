import { type JSX, lazy } from 'solid-js';

import type { AppBskyEmbedImages } from '@atcute/bluesky';

import { openModal } from '~/com/globals/modals';

import { imageLayout, singleImageRatios, stripItemRatio } from './layout';
import { Badge } from './parts';

const ImageViewerDialog = lazy(() => import('~/com/components/dialogs/ImageViewerDialog'));

export interface MediaImagesProps {
	/** Expected to be static */
	embed: AppBskyEmbedImages.View;
	/** Expected to be static. The images came from a gallery, shown as a strip. */
	gallery?: boolean;
}

/**
 * A post's images: one on its own, 2–4 as tiles, a gallery as a sideways
 * strip. Clicking one opens the image viewer.
 */
const MediaImages = (props: MediaImagesProps) => {
	const images = props.embed.images;
	const layout = imageLayout(images.length, !!props.gallery);

	const tile = (index: number) => {
		const { alt, thumb } = images[index];

		return (
			<button
				title={alt || undefined}
				onClick={() => openModal(() => <ImageViewerDialog active={index} images={images} />)}
				class="media-tile"
			>
				<img src={thumb} alt={alt} loading="lazy" />
				{alt && <Badge label="ALT" />}
			</button>
		);
	};

	if (layout === 'single') {
		const { wide, compact } = singleImageRatios(images[0].aspectRatio);

		return (
			<div class="media-single" style={{ '--r-wide': wide, '--r-compact': compact } as JSX.CSSProperties}>
				<div class="media-box">{tile(0)}</div>
			</div>
		);
	}

	if (layout === 'strip') {
		return (
			<div class="media-strip">
				{images.map((img, index) => (
					<div
						class="media-strip-item"
						style={{ '--r': stripItemRatio(img.aspectRatio) } as JSX.CSSProperties}
					>
						{tile(index)}
					</div>
				))}
			</div>
		);
	}

	return <div class={`media-tiles ${layout}`}>{images.map((_, index) => tile(index))}</div>;
};

export default MediaImages;
