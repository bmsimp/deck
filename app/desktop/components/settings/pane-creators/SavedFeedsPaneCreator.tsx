import { For, Match, Show, Switch, createSignal, createUniqueId } from 'solid-js';

import { createQuery } from '@mary/solid-query';

import { type SavedFeedInfo, getSavedFeeds, getSavedFeedsKey } from '~/api/queries/get-saved-feeds';

import { Button } from '~/com/primitives/button';
import { DialogActions, DialogBody } from '~/com/primitives/dialog';

import CircularProgress from '~/com/components/CircularProgress';
import Checkbox from '~/com/components/inputs/Checkbox';
import GenericErrorView from '~/com/components/views/GenericErrorView';

import DefaultFeedAvatar from '~/com/assets/default-feed-avatar.svg?url';
import DefaultListAvatar from '~/com/assets/default-list-avatar.svg?url';
import HomeOutlinedIcon from '~/com/icons/outline-home';

import { createSavedFeedPane, isSavedFeedInDeck } from '../../../lib/settings/saved-feeds';

import type { PaneCreatorProps } from './types';

const rowKey = (row: SavedFeedInfo) => {
	return row.type === 'timeline' ? 'timeline' : `${row.type}:${row.uri}`;
};

const SavedFeedsPaneCreator = (props: PaneCreatorProps) => {
	const [selected, setSelected] = createSignal<ReadonlySet<string>>(new Set());

	// Read from Bluesky every time the screen opens, so that feeds pinned
	// elsewhere show up without reloading.
	const query = createQuery(() => ({
		queryKey: getSavedFeedsKey(props.uid),
		queryFn: getSavedFeeds,
		staleTime: 0,
		gcTime: 0,
	}));

	const isInDeck = (row: SavedFeedInfo) => isSavedFeedInDeck(props.deck, props.uid, row);

	const toggle = (row: SavedFeedInfo, checked: boolean) => {
		const next = new Set(selected());
		if (checked) {
			next.add(rowKey(row));
		} else {
			next.delete(rowKey(row));
		}
		setSelected(next);
	};

	const selectAll = (rows: SavedFeedInfo[]) => {
		const next = new Set(selected());
		for (const row of rows) {
			if (!isInDeck(row)) {
				next.add(rowKey(row));
			}
		}
		setSelected(next);
	};

	const add = () => {
		const data = query.data;
		if (!data) {
			return;
		}

		const set = selected();
		const rows = [...data.pinned, ...data.unpinned].filter((row) => set.has(rowKey(row)));

		props.onAddMany(rows.map(createSavedFeedPane));
	};

	const renderSection = (title: string, rows: SavedFeedInfo[]) => {
		return (
			<Show when={rows.length > 0}>
				<div class="flex items-center justify-between gap-4 px-4 pb-1 pt-4">
					<h2 class="text-base font-bold leading-5">{title}</h2>

					<button onClick={() => selectAll(rows)} class={/* @once */ Button({ variant: 'ghost', size: 'xs' })}>
						Select all
					</button>
				</div>

				<For each={rows}>
					{(row) => {
						const id = createUniqueId();

						return (
						<div class="flex items-center gap-4 px-4 py-3 text-sm hover:bg-secondary/10">
							<Checkbox
								id={id}
								checked={selected().has(rowKey(row))}
								onChange={(ev) => toggle(row, ev.target.checked)}
							/>

							<label for={id} class="flex min-w-0 grow cursor-pointer items-center gap-4">

							{row.type === 'timeline' ? (
								<div class="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-muted">
									<HomeOutlinedIcon class="text-xl" />
								</div>
							) : (
								<img
									src={row.avatar || (row.type === 'list' ? DefaultListAvatar : DefaultFeedAvatar)}
									class="h-9 w-9 shrink-0 rounded-md"
								/>
							)}

							<div class="min-w-0 grow">
								<p class="overflow-hidden text-ellipsis whitespace-nowrap font-bold">{row.name}</p>
								<p class="overflow-hidden text-ellipsis whitespace-nowrap text-muted-fg">
									{row.type === 'timeline' ? 'Your home timeline' : `by @${row.creator}`}
								</p>
								<Show when={isInDeck(row)}>
									<p class="text-muted-fg">Already in this deck</p>
								</Show>
							</div>
							</label>
						</div>
						);
					}}
				</For>
			</Show>
		);
	};

	return (
		<>
			<div class={/* @once */ DialogBody({ padded: false, scrollable: true })}>
				<Switch>
					<Match when={query.isLoading}>
						<div class="flex h-13 items-center justify-center">
							<CircularProgress />
						</div>
					</Match>

					<Match when={query.error}>
						{(error) => <GenericErrorView error={error()} onRetry={() => query.refetch()} />}
					</Match>

					<Match when={query.data}>
						{(data) => (
							<>
								<Show when={data().pinned.length === 0 && data().unpinned.length === 0}>
									<p class="p-4 text-sm text-muted-fg">This account has no pinned or saved feeds.</p>
								</Show>

								{renderSection('Pinned', data().pinned)}
								{renderSection('Saved', data().unpinned)}

								<Show when={data().failed > 0}>
									<p class="p-4 text-sm text-muted-fg">
										{data().failed === 1
											? "1 feed or list couldn't be loaded."
											: `${data().failed} feeds or lists couldn't be loaded.`}
									</p>
								</Show>
							</>
						)}
					</Match>
				</Switch>
			</div>

			<div class={/* @once */ DialogActions()}>
				<button
					disabled={selected().size === 0}
					onClick={add}
					class={/* @once */ Button({ variant: 'primary' })}
				>
					{selected().size === 1 ? 'Add 1 column' : `Add ${selected().size} columns`}
				</button>
			</div>
		</>
	);
};

export default SavedFeedsPaneCreator;
