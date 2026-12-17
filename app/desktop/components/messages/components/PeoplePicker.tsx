import { For, Show, createMemo, createSignal } from 'solid-js';

import type { Did } from '@atcute/lexicons';
import { createInfiniteQuery, createQuery } from '@mary/solid-query';

import {
	getInitialProfileFollows,
	getProfileFollows,
	getProfileFollowsKey,
} from '~/api/queries/get-profile-follows';
import { searchProfilesTypeahead, searchProfilesTypeaheadKey } from '~/api/queries/search-profiles-typeahead';
import type { SignalizedProfile } from '~/api/stores/profiles';

import { getModerationOptions } from '~/com/globals/shared';

import { createDebouncedValue } from '~/utils/hooks';
import { autofocusIf, model, refs } from '~/utils/input';

import { canInviteToGroup } from '~/desktop/lib/messages/groups';

import List from '~/com/components/List';
import { VirtualContainer } from '~/com/components/VirtualContainer';
import Checkbox from '~/com/components/inputs/Checkbox';
import SearchInput from '~/com/components/inputs/SearchInput';
import ProfileItem from '~/com/components/items/ProfileItem';

import CloseIcon from '~/com/icons/baseline-close';

import { useChatPane } from '../contexts/chat';
import { getChatName } from '../utils/chat';

export interface PeoplePickerProps {
	selected: SignalizedProfile[];
	onChange: (next: SignalizedProfile[]) => void;
	/** Whether someone is in the group already */
	isMember?: (did: Did) => boolean;
	/** How many more people can be picked */
	limit?: number;
	disabled?: boolean;
	autofocus?: boolean;
}

/** Picks several people to add to a group */
const PeoplePicker = (props: PeoplePickerProps) => {
	const { did, isOpen } = useChatPane();

	const [search, setSearch] = createSignal('');
	const debouncedSearch = createDebouncedValue(() => search().trim(), 500);

	const follows = createInfiniteQuery(() => {
		const key = getProfileFollowsKey(did, did);

		return {
			enabled: debouncedSearch() === '',
			queryKey: key,
			queryFn: getProfileFollows,
			initialPageParam: undefined,
			getNextPageParam: (last) => last.cursor,
			placeholderData: () => getInitialProfileFollows(key),
			meta: {
				moderation: getModerationOptions(did),
			},
			select: (data) => data.pages.flatMap((page) => page.profiles),
		};
	});

	const typeahead = createQuery(() => {
		return {
			enabled: debouncedSearch() !== '',
			queryKey: searchProfilesTypeaheadKey(did, debouncedSearch(), 10),
			queryFn: searchProfilesTypeahead,
			meta: {
				moderation: getModerationOptions(did),
			},
		};
	});

	const isSearching = () => debouncedSearch() !== '';

	const isSelected = (profile: SignalizedProfile) => props.selected.some((p) => p.did === profile.did);
	const isFull = () => props.limit !== undefined && props.selected.length >= props.limit;

	const toggle = (profile: SignalizedProfile) => {
		if (isSelected(profile)) {
			props.onChange(props.selected.filter((p) => p.did !== profile.did));
		} else if (!isFull()) {
			props.onChange([...props.selected, profile]);
		}
	};

	return (
		<>
			<div class="flex shrink-0 flex-col gap-3 p-4">
				<SearchInput
					ref={refs(
						model(search, setSearch),
						autofocusIf(() => !!props.autofocus && isOpen()),
					)}
					placeholder="Search for people"
					disabled={props.disabled}
				/>

				<Show when={props.selected.length > 0}>
					<div class="flex flex-wrap gap-2">
						<For each={props.selected}>
							{(profile) => (
								<span class="flex min-w-0 items-center gap-1 rounded-full bg-secondary/20 py-0.5 pl-3 pr-1 text-sm">
									<span class="overflow-hidden text-ellipsis whitespace-nowrap">{getChatName(profile)}</span>
									<button
										title={`Remove ${getChatName(profile)}`}
										disabled={props.disabled}
										onClick={() => toggle(profile)}
										class="grid h-6 w-6 shrink-0 place-items-center rounded-full text-base hover:bg-secondary/40 disabled:opacity-50"
									>
										<CloseIcon />
									</button>
								</span>
							)}
						</For>
					</div>
				</Show>
			</div>

			<List
				data={isSearching() ? typeahead.data : follows.data}
				error={isSearching() ? typeahead.error : follows.error}
				render={(profile) => {
					const isMember = createMemo(() => !!props.isMember?.(profile.did));
					const canAdd = createMemo(() => !isMember() && canInviteToGroup(profile));

					return (
						<VirtualContainer class="shrink-0" estimateHeight={64}>
							<ProfileItem
								profile={profile}
								disabled={props.disabled || !canAdd() || (isFull() && !isSelected(profile))}
								onClick={() => toggle(profile)}
								small
								aside={{
									render: () => (
										<Checkbox
											checked={isSelected(profile)}
											disabled={!canAdd()}
											tabIndex={-1}
											aria-label={`Add ${getChatName(profile)}`}
											onClick={(ev) => ev.preventDefault()}
										/>
									),
								}}
								footer={{
									render() {
										if (isMember()) {
											return <p class="text-sm text-muted-fg">Already in this group</p>;
										}

										if (!canAdd()) {
											return <p class="text-sm text-muted-fg">You can't add this user to a group</p>;
										}
									},
								}}
							/>
						</VirtualContainer>
					);
				}}
				hasNextPage={!isSearching() && follows.hasNextPage}
				isFetchingNextPage={isSearching() ? typeahead.isFetching : follows.isFetching}
				onEndReached={() => !isSearching() && follows.fetchNextPage()}
			/>
		</>
	);
};

export default PeoplePicker;
