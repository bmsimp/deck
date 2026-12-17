import { For, type JSX, createMemo, createSignal } from 'solid-js';

import type { Did } from '@atcute/lexicons';
import { createQuery } from '@mary/solid-query';

import { searchProfilesTypeahead, searchProfilesTypeaheadKey } from '~/api/queries/search-profiles-typeahead';
import type { SignalizedProfile } from '~/api/stores/profiles';

import { createDebouncedValue, createDerivedSignal } from '~/utils/hooks';
import { model } from '~/utils/input';
import { clsx } from '~/utils/misc';

import CircularProgress from '~/com/components/CircularProgress';
import LiveRing from '~/com/components/LiveRing';
import ProfileAvatar from '~/com/components/ProfileAvatar';
import VerificationBadge from '~/com/components/VerificationBadge';
import SearchInput from '~/com/components/inputs/SearchInput';

export interface SearchPostsSuggestionItem {
	type: 'search';
	query: string;
}

export interface SearchUsersSuggestionItem {
	type: 'user-search';
	query: string;
}

export interface ProfileSuggestionItem {
	type: 'profile';
	id: Did;
	profile: SignalizedProfile;
}

export type SuggestionItem = SearchPostsSuggestionItem | SearchUsersSuggestionItem | ProfileSuggestionItem;

export interface SearchFlyoutProps {
	uid: Did;
	onAccept: (item: SuggestionItem) => void;
}

const SearchFlyout = (props: SearchFlyoutProps) => {
	const [search, setSearch] = createSignal('');

	const debouncedSearch = createDebouncedValue(search, 500);

	const profileSuggestions = createQuery(() => {
		const $debouncedSearch = debouncedSearch().trim();

		return {
			queryKey: searchProfilesTypeaheadKey(props.uid, $debouncedSearch, 5),
			queryFn: searchProfilesTypeahead,
		};
	});

	const reconciledProfileSuggestions = createMemo((prev: ProfileSuggestionItem[]) => {
		const mapping = new Map(prev.map((x) => [x.id, x]));
		const next: ProfileSuggestionItem[] = [];

		const data = profileSuggestions.data;

		if (data) {
			for (let i = 0, il = data.length; i < il; i++) {
				const profile = data[i];

				if (mapping.has(profile.did)) {
					next.push(mapping.get(profile.did)!);
				} else {
					next.push({ type: 'profile', id: profile.did, profile: profile });
				}
			}
		}

		return next;
	}, []);

	const suggestions = createMemo((): SuggestionItem[] => {
		const $search = search().trim();
		const $profileSuggestions = reconciledProfileSuggestions();

		let items: SuggestionItem[] = [];

		if ($search) {
			items.push({ type: 'search', query: $search }, { type: 'user-search', query: $search });

			if ($profileSuggestions) {
				items = items.concat($profileSuggestions);
			}
		}

		return items;
	});

	const [selection, setSelection] = createDerivedSignal<number>(() => {
		// Reset index on suggestion changes
		return suggestions().length > 0 ? 0 : -1;
	});

	return (
		<div class="flex w-96 flex-col overflow-hidden rounded-lg bg-background pb-2 shadow-menu">
			<div class="p-4 pb-2">
				<SearchInput
					ref={(node) => {
						model(search, setSearch)(node);
						setTimeout(() => node.focus(), 0);
					}}
					onKeyDown={(ev) => {
						const key = ev.key;

						if (key === 'Enter' || key === 'ArrowUp' || key === 'ArrowDown') {
							const $index = selection();
							const $suggestions = suggestions();

							ev.preventDefault();

							if (key === 'Enter') {
								const item = $index !== -1 && $suggestions[$index];

								if (item) {
									props.onAccept(item);
								}
							} else if (key === 'ArrowUp') {
								setSelection(($index <= 0 ? $suggestions.length : $index) - 1);
							} else {
								setSelection(($index >= $suggestions.length - 1 ? -1 : $index) + 1);
							}
						}
					}}
				/>
			</div>
			<For each={suggestions()}>
				{(item, index) => {
					const type = item.type;
					let node: JSX.Element;

					if (type === 'search' || type === 'user-search') {
						node = (
							<p class="overflow-hidden text-ellipsis whitespace-nowrap px-4 py-3">
								Search {type === 'search' ? `posts` : `users`} matching{' '}
								<strong>{/* @once */ item.query}</strong>
							</p>
						);
					} else if (type === 'profile') {
						const profile = item.profile;

						node = (
							<div class="flex items-center gap-4 px-4 py-2">
								<div class="relative h-9 w-9 shrink-0 overflow-hidden rounded-full bg-muted-fg">
									<ProfileAvatar
										uid={profile.uid}
										did={profile.did}
										src={profile.avatar.value}
										labels={profile.labels.value}
										class="h-full w-full"
									/>
									<LiveRing uid={profile.uid} did={profile.did} status={profile.status.value} label />
								</div>

								<div class="flex min-w-0 grow flex-col text-sm">
									<div class="flex items-center gap-1">
										<p class="overflow-hidden text-ellipsis whitespace-nowrap font-bold empty:hidden">
											{profile.displayName.value}
										</p>

										<VerificationBadge uid={profile.uid} verification={profile.verification.value} />
									</div>
									<p class="overflow-hidden text-ellipsis whitespace-nowrap text-muted-fg">
										{'@' + profile.handle.value}
									</p>
								</div>
							</div>
						);
					}

					return (
						<button
							onClick={() => props.onAccept(item)}
							onPointerOver={() => setSelection(index())}
							class={clsx([`cursor-pointer text-left text-sm`, index() === selection() && `bg-secondary/30`])}
						>
							{node}
						</button>
					);
				}}
			</For>

			{(() => {
				if (profileSuggestions.isFetching) {
					return (
						<div class="grid h-14 place-items-center">
							<CircularProgress />
						</div>
					);
				}

				if (suggestions().length === 0) {
					return <p class="px-4 py-3 text-sm text-muted-fg">Start searching...</p>;
				}
			})()}
		</div>
	);
};

export default SearchFlyout;
