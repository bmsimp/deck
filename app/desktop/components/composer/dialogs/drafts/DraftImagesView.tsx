import { lazy, onCleanup } from 'solid-js';

import { openModal } from '~/com/globals/modals';

import BlobImage from '~/com/components/BlobImage';
import type { EmbeddedImage } from '~/com/components/dialogs/ImageViewerDialog';

import type { SerializedImage } from '../../utils/draft-db';

const ImageViewerDialog = lazy(() => import('~/com/components/dialogs/ImageViewerDialog'));

export type DraftImage = Pick<SerializedImage, 'blob' | 'alt'>;

const DraftImagesView = ({ images }: { images: DraftImage[] }) => {
	const render = (index: number, standalone: boolean) => {
		const img = images[index];

		return (
			<BlobImage
				src={/* @once */ img.blob}
				alt={/* @once */ img.alt}
				class={`object-cover ` + (standalone ? ` aspect-square w-full` : `min-h-0 grow basis-0`)}
			/>
		);
	};

	return (
		<button
			onClick={() => {
				openModal(() => {
					const array = images.map((img): EmbeddedImage => {
						return {
							fullsize: URL.createObjectURL(img.blob),
							alt: img.alt,
						};
					});

					onCleanup(() => {
						for (let i = 0, il = array.length; i < il; i++) {
							const img = array[i];
							URL.revokeObjectURL(img.fullsize);
						}
					});

					return <ImageViewerDialog images={array} />;
				});
			}}
			class="w-16 overflow-hidden rounded-md border border-divider"
		>
			{(() => {
				if (images.length >= 4) {
					return (
						<div class="flex aspect-square gap-0.5">
							<div class="flex grow basis-0 flex-col gap-0.5">
								{/* @once */ render(0, false)}
								{/* @once */ render(2, false)}
							</div>

							<div class="flex grow basis-0 flex-col gap-0.5">
								{/* @once */ render(1, false)}
								{/* @once */ render(3, false)}
							</div>
						</div>
					);
				}

				if (images.length >= 3) {
					return (
						<div class="flex aspect-square gap-0.5">
							<div class="flex grow basis-0 flex-col gap-0.5">
								{/* @once */ render(0, false)}
								{/* @once */ render(1, false)}
							</div>

							<div class="flex grow basis-0 flex-col gap-0.5">{/* @once */ render(2, false)}</div>
						</div>
					);
				}

				if (images.length >= 2) {
					return (
						<div class="flex aspect-video gap-0.5">
							<div class="flex grow basis-0 flex-col gap-0.5">{/* @once */ render(0, false)}</div>
							<div class="flex grow basis-0 flex-col gap-0.5">{/* @once */ render(1, false)}</div>
						</div>
					);
				}

				if (images.length === 1) {
					return render(0, true);
				}
			})()}
		</button>
	);
};

export default DraftImagesView;
