import { For, Match, Switch, createEffect, createSignal, on, onMount } from 'solid-js';

import { createInfiniteQuery } from '@mary/solid-query';

import { type Gif, type GifRating, getGifs, getGifsKey, registerGifShare } from '~/api/queries/get-gifs';

import { createDebouncedValue } from '~/utils/hooks';
import { ifIntersect } from '~/utils/refs';

import { Interactive } from '../../primitives/interactive';
import CircularProgress from '../CircularProgress';
import SearchInput from '../inputs/SearchInput';
import GenericErrorView from '../views/GenericErrorView';

const gifBtn = Interactive({ class: `h-28 overflow-hidden rounded-md bg-secondary/30` });

export interface GifPickerProps {
	rating: GifRating;
	onPick: (gif: Gif) => void;
}

const GifPicker = (props: GifPickerProps) => {
	let scrollRef: HTMLDivElement | undefined;

	const [search, setSearch] = createSignal('');
	const query = createDebouncedValue(() => search().trim(), 500);

	const listing = createInfiniteQuery(() => ({
		queryKey: getGifsKey(query(), props.rating),
		queryFn: getGifs,
		initialPageParam: undefined as string | undefined,
		getNextPageParam: (last) => last.cursor,
		// KLIPY doesn't allow its content to be cached
		gcTime: 0,
		// Requests are limited, and there's a button for trying again
		retry: false,
		refetchOnWindowFocus: false,
		refetchOnReconnect: false,
	}));

	const gifs = () => listing.data?.pages.flatMap((page) => page.gifs);

	createEffect(
		on(query, () => {
			if (scrollRef) {
				scrollRef.scrollTop = 0;
			}
		}),
	);

	return (
		<>
			<div class="shrink-0 p-2">
				<SearchInput
					ref={(node) => onMount(() => node.focus())}
					value={search()}
					onInput={(ev) => setSearch(ev.target.value)}
					placeholder="Search KLIPY"
					aria-label="Search KLIPY"
				/>
			</div>

			<div ref={scrollRef} class="min-h-0 grow overflow-y-auto border-y border-divider">
				{/* KLIPY requires results to be kept in the order they're returned */}
				<div class="grid grid-cols-2 gap-2 p-2 empty:hidden">
					<For each={gifs()}>
						{(gif) => (
							<button
								type="button"
								title={/* @once */ gif.title}
								onClick={() => {
									registerGifShare(gif, query());
									props.onPick(gif);
								}}
								class={gifBtn}
							>
								<picture>
									<source media="(prefers-reduced-motion: reduce)" srcset={/* @once */ gif.preview} />
									<img
										src={/* @once */ gif.animated}
										alt={/* @once */ gif.title}
										loading="lazy"
										class="h-full w-full object-cover"
									/>
								</picture>
							</button>
						)}
					</For>
				</div>

				<Switch>
					<Match when={!listing.isFetching && listing.error}>
						{(err) => (
							<GenericErrorView
								padded
								error={err()}
								onRetry={() => {
									if (listing.data) {
										listing.fetchNextPage();
									} else {
										listing.refetch();
									}
								}}
							/>
						)}
					</Match>

					{/* Pending but not fetching while offline */}
					<Match when={listing.isPending || listing.isFetching || listing.hasNextPage}>
						<div
							ref={ifIntersect(
								() => !listing.isFetching && listing.hasNextPage,
								() => listing.fetchNextPage(),
							)}
							class="grid h-13 place-items-center"
						>
							<CircularProgress />
						</div>
					</Match>

					<Match when={gifs()?.length === 0}>
						<p class="p-4 text-center text-sm text-muted-fg">No GIFs found</p>
					</Match>
				</Switch>
			</div>

			<p class="shrink-0 px-3 py-2 text-xs text-muted-fg">
				Powered by <b>KLIPY</b>
			</p>
		</>
	);
};

export default GifPicker;
