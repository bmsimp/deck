import { type JSX, Suspense, lazy } from 'solid-js';

import type { Gif, GifRating } from '~/api/queries/get-gifs';

import CircularProgress from '../CircularProgress';
import { Flyout, offsetlessMiddlewares } from '../Flyout';

const GifPicker = lazy(() => import('./GifPicker'));

export interface GifFlyoutProps {
	children: JSX.Element;
	rating: GifRating;
	onPick: (gif: Gif) => void;
}

const GifFlyout = (props: GifFlyoutProps) => {
	return (
		<Flyout button={props.children} middleware={offsetlessMiddlewares} placement="bottom-start">
			{({ close, menuProps }) => (
				<div
					{...menuProps}
					class="flex flex-col overflow-hidden rounded-lg bg-background shadow-menu"
					style={{ ...menuProps.style, width: '340px', height: '420px' }}
				>
					<Suspense
						fallback={
							<div class="grid grow place-items-center">
								<CircularProgress />
							</div>
						}
					>
						<GifPicker
							rating={props.rating}
							onPick={(gif) => {
								close();
								props.onPick(gif);
							}}
						/>
					</Suspense>
				</div>
			)}
		</Flyout>
	);
};

export default GifFlyout;
