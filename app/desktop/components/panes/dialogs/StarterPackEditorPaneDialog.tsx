import { For, type JSX, Show, createEffect, createMemo, createSignal } from 'solid-js';

import { ok } from '@atcute/client';
import type { Did, ResourceUri } from '@atcute/lexicons';
import { createMutation, createQuery, useQueryClient } from '@mary/solid-query';

import { multiagent } from '~/api/globals/agent';
import {
	STARTER_PACK_MAX_DESCRIPTION_LENGTH,
	STARTER_PACK_MAX_FEEDS,
	STARTER_PACK_MAX_NAME_LENGTH,
	type StarterPackPerson,
	countStarterPackPeople,
	createStarterPackWriter,
	getSaveBlocker,
	getStarterPackPeopleLimit,
	loadListPeople,
} from '~/api/mutations/starter-pack-editor';
import { getProfile, getProfileKey } from '~/api/queries/get-profile';
import type { StarterPack } from '~/api/queries/get-starter-pack';
import { searchProfilesTypeahead, searchProfilesTypeaheadKey } from '~/api/queries/search-profiles-typeahead';
import { finalizeRt, getRtLength, parseRt } from '~/api/richtext/composer';
import { graphemeLen } from '~/api/richtext/intl';
import { serializeRichText } from '~/api/richtext/utils';
import type { SignalizedList } from '~/api/stores/lists';
import type { SignalizedProfile } from '~/api/stores/profiles';
import { formatQueryError, getRecordId } from '~/api/utils/misc';

import { openModal } from '~/com/globals/modals';
import { getModerationOptions } from '~/com/globals/shared';

import { createDebouncedValue } from '~/utils/hooks';
import { model } from '~/utils/input';
import { clsx } from '~/utils/misc';

import { Button } from '~/com/primitives/button';
import { IconButton } from '~/com/primitives/icon-button';
import { Input } from '~/com/primitives/input';
import { Interactive } from '~/com/primitives/interactive';

import CircularProgress from '~/com/components/CircularProgress';
import { LINK_STARTER_PACK, useLinking } from '~/com/components/Link';
import ProfileAvatar from '~/com/components/ProfileAvatar';
import ConfirmDialog from '~/com/components/dialogs/ConfirmDialog';
import SearchInput from '~/com/components/inputs/SearchInput';
import RichtextComposer from '~/com/components/richtext/RichtextComposer';
import GenericErrorView from '~/com/components/views/GenericErrorView';

import CloseIcon from '~/com/icons/baseline-close';

import DefaultFeedAvatar from '~/com/assets/default-feed-avatar.svg?url';

import { usePaneModalState } from '../PaneContext';
import PaneDialog from '../PaneDialog';
import PaneDialogHeader from '../PaneDialogHeader';

export interface StarterPackEditorPaneDialogProps {
	/** The account the pack belongs to. Expected to be static. */
	uid: Did;
	/** The pack to edit. Expected to be static. */
	pack?: StarterPack;
	/** The curation list to start a new pack from. Expected to be static. */
	list?: SignalizedList;
}

interface EditorFeed {
	uri: ResourceUri;
	name: string;
	avatar: string | undefined;
}

const StarterPackEditorPaneDialog = (props: StarterPackEditorPaneDialogProps) => {
	const { uid, pack, list } = props;

	const title = pack ? `Edit starter pack` : `New starter pack`;
	const source = pack ? pack.list : list?.uri;

	const people = createQuery(() => ({
		queryKey: ['starterPackEditorPeople', uid, source] as const,
		queryFn: (ctx): Promise<StarterPackPerson[]> => {
			return source ? loadListPeople(uid, source, ctx.signal) : Promise.resolve([]);
		},
		// Loaded once: fetching again would start the editor over, losing what was typed
		staleTime: Infinity,
		gcTime: 0,
		refetchOnWindowFocus: false,
		refetchOnReconnect: false,
	}));

	return (
		<Show
			when={people.data}
			keyed
			fallback={
				<PaneDialog>
					<PaneDialogHeader title={title} />
					<Show
						when={people.error}
						fallback={
							<div class="grid h-13 place-items-center">
								<CircularProgress />
							</div>
						}
					>
						{(error) => <GenericErrorView error={error()} onRetry={() => people.refetch()} />}
					</Show>
				</PaneDialog>
			}
		>
			{(loaded) => <StarterPackEditor {...props} title={title} loaded={loaded} />}
		</Show>
	);
};

export default StarterPackEditorPaneDialog;

const sectionTitle = `mx-4 mt-6 flex items-center justify-between gap-2 text-sm font-medium leading-6 text-primary`;

const StarterPackEditor = (
	props: StarterPackEditorPaneDialogProps & { title: string; loaded: StarterPackPerson[] },
) => {
	const { uid, pack, list, loaded } = props;

	const queryClient = useQueryClient();
	const linking = useLinking();
	const modal = usePaneModalState();

	// The creator is always in the pack, so they aren't one of the people to remove
	const optedOut = new Set(loaded.filter((person) => person.optedOut).map((person) => person.profile.did));
	const initialPeople = loaded.map((person) => person.profile).filter((profile) => profile.did !== uid);

	const initialName = pack ? pack.name : list ? list.name.value : '';
	const initialDesc = pack
		? serializeRichText(pack.description ?? '', pack.descriptionFacets, false)
		: list
			? serializeRichText(list.description.value ?? '', list.descriptionFacets.value, false)
			: '';
	const initialFeeds: EditorFeed[] = (pack?.feeds ?? []).map((feed) => ({
		uri: feed.uri as ResourceUri,
		name: feed.name.value,
		avatar: feed.avatar.value,
	}));

	const original = pack
		? {
				peopleCount: countStarterPackPeople(
					uid,
					loaded.map((person) => person.profile.did),
					optedOut,
				),
			}
		: undefined;

	const [name, setName] = createSignal(initialName);
	const [desc, setDesc] = createSignal(initialDesc);
	const [people, setPeople] = createSignal(initialPeople);
	const [feeds, setFeeds] = createSignal(initialFeeds);

	const rt = createMemo(() => parseRt(desc()));
	const descLength = () => getRtLength(rt());
	const nameLength = () => graphemeLen(name().trim());

	const dids = () => people().map((profile) => profile.did);
	const peopleCount = () => countStarterPackPeople(uid, dids(), optedOut);
	const peopleLimit = getStarterPackPeopleLimit(original);

	const blocker = createMemo(() => {
		return getSaveBlocker(
			{
				creator: uid,
				name: name(),
				descriptionLength: descLength(),
				people: dids(),
				optedOut: optedOut,
				feeds: feeds().length,
			},
			original,
		);
	});

	const isDirty = createMemo(() => {
		return (
			name() !== initialName ||
			desc() !== initialDesc ||
			dids().join() !== initialPeople.map((profile) => profile.did).join() ||
			feeds()
				.map((feed) => feed.uri)
				.join() !== initialFeeds.map((feed) => feed.uri).join()
		);
	});

	// Made once, so that trying again picks up where the last try stopped
	const writer = createStarterPackWriter(uid, pack ? { uri: pack.uri, list: pack.list! } : undefined);

	const refresh = () => {
		for (const key of ['getStarterPack', 'getProfileStarterPacks', 'searchStarterPacks', 'getListMembers']) {
			queryClient.invalidateQueries({ queryKey: [key] });
		}
	};

	const saveMutation = createMutation(() => ({
		mutationFn: async () => {
			// Saved as it was if it wasn't edited, so that the records aren't rewritten for nothing
			const { text, facets } =
				desc() === initialDesc && (pack || list)
					? pack
						? { text: pack.description ?? '', facets: pack.descriptionFacets }
						: { text: list!.description.value ?? '', facets: list!.descriptionFacets.value }
					: await finalizeRt(uid, rt());

			await writer.save({
				name: name(),
				description: text,
				descriptionFacets: facets,
				feeds: feeds().map((feed) => feed.uri),
				people: dids(),
				optedOut: optedOut,
			});
		},
		onSuccess: () => {
			refresh();
			modal.close();

			if (!pack) {
				linking.navigate({ type: LINK_STARTER_PACK, actor: uid, rkey: getRecordId(writer.uri) });
			}
		},
	}));

	const deleteMutation = createMutation(() => ({
		mutationFn: () => writer.delete(),
		onSuccess: () => {
			refresh();
			// The pack's own dialog is gone too
			modal.reset();
		},
	}));

	const isPending = () => saveMutation.isPending || deleteMutation.isPending;
	// Saving after a delete that failed partway would bring the pack back
	const isDeleting = () => !deleteMutation.isIdle;

	createEffect(() => {
		modal.disableBackdropClose.value = isPending() || isDirty();
	});

	const handleClose = () => {
		if (!isDirty()) {
			modal.close();
			return;
		}

		openModal(() => (
			<ConfirmDialog
				title="Discard changes?"
				body={pack ? `Your changes to this starter pack won't be saved.` : `This starter pack won't be made.`}
				confirmation="Discard"
				onConfirm={modal.close}
			/>
		));
	};

	const handleSubmit = (ev?: Event) => {
		ev?.preventDefault();

		if (blocker() || isPending() || isDeleting()) {
			return;
		}

		saveMutation.mutate();
	};

	const addPerson = (profile: SignalizedProfile) => {
		if (profile.did !== uid && !optedOut.has(profile.did) && !dids().includes(profile.did)) {
			setPeople([profile, ...people()]);
		}
	};

	return (
		<PaneDialog>
			<form onSubmit={handleSubmit} class="contents">
				<PaneDialogHeader title={props.title} disabled={isPending()} onClose={handleClose}>
					<button
						type="submit"
						disabled={!!blocker() || isDeleting()}
						title={blocker()}
						class={/* @once */ Button({ variant: 'primary', size: 'xs' })}
					>
						{saveMutation.isPending ? `Saving…` : `Save`}
					</button>
				</PaneDialogHeader>

				{(() => {
					const error = saveMutation.error || deleteMutation.error;

					if (error) {
						return (
							<div title={formatQueryError(error)} class="shrink-0 bg-danger px-4 py-3 text-sm text-white">
								{saveMutation.error
									? `Couldn't save the starter pack. Your changes are still here, try saving again.`
									: `Couldn't delete the starter pack, try again.`}
							</div>
						);
					}

					const $blocker = blocker();
					if ($blocker && !isDeleting()) {
						return <p class="shrink-0 border-b border-divider px-4 py-2 text-sm text-muted-fg">{$blocker}</p>;
					}
				})()}

				<fieldset disabled={isPending()} class="flex min-h-0 grow flex-col overflow-y-auto pb-4">
					<label class="mx-4 mt-4 block">
						<span class="mb-2 flex items-center justify-between gap-2 text-sm font-medium leading-6 text-primary">
							<span>Name</span>
							<LengthCounter length={nameLength()} max={STARTER_PACK_MAX_NAME_LENGTH} />
						</span>
						<input ref={model(name, setName)} type="text" class={/* @once */ Input()} />
					</label>

					<label class="mx-4 mt-4 block">
						<span class="mb-2 flex items-center justify-between gap-2 text-sm font-medium leading-6 text-primary">
							<span>Description</span>
							<LengthCounter length={descLength()} max={STARTER_PACK_MAX_DESCRIPTION_LENGTH} />
						</span>

						<RichtextComposer
							type="textarea"
							uid={uid}
							value={desc()}
							rt={rt()}
							onChange={setDesc}
							onSubmit={handleSubmit}
							minRows={3}
						/>
					</label>

					<h2 class={sectionTitle}>
						<span>Feeds</span>
						<LengthCounter length={feeds().length} max={STARTER_PACK_MAX_FEEDS} />
					</h2>

					<For each={feeds()}>
						{(feed) => (
							<div class="flex items-center gap-3 px-4 py-2">
								<img src={feed.avatar || DefaultFeedAvatar} class="h-9 w-9 shrink-0 rounded-md" />
								<p class="min-w-0 grow overflow-hidden text-ellipsis whitespace-nowrap text-sm font-bold">
									{feed.name}
								</p>
								<RemoveButton
									label={`Remove ${feed.name}`}
									onClick={() => setFeeds(feeds().filter((f) => f !== feed))}
								/>
							</div>
						)}
					</For>

					<Show when={feeds().length < STARTER_PACK_MAX_FEEDS}>
						<FeedSearch
							uid={uid}
							isAdded={(uri) => feeds().some((feed) => feed.uri === uri)}
							onAdd={(feed) => setFeeds([...feeds(), feed])}
						/>
					</Show>

					<h2 class={sectionTitle}>
						<span>People</span>
						<LengthCounter length={peopleCount()} max={peopleLimit} />
					</h2>

					<PeopleSearch
						uid={uid}
						isAdded={(did) => did === uid || dids().includes(did)}
						isOptedOut={(did) => optedOut.has(did)}
						onAdd={addPerson}
					/>

					<CreatorRow uid={uid} />

					<For each={people()}>
						{(profile) => (
							<PersonRow
								profile={profile}
								note={optedOut.has(profile.did) ? `Opted out, not counted` : undefined}
							>
								<RemoveButton
									label={`Remove @${profile.handle.value}`}
									onClick={() => setPeople(people().filter((p) => p !== profile))}
								/>
							</PersonRow>
						)}
					</For>

					<Show when={pack}>
						<button
							type="button"
							onClick={() => {
								openModal(() => (
									<ConfirmDialog
										title="Delete starter pack?"
										body={
											<>
												<b>{pack!.name}</b> and its list of people will be deleted, this can't be undone.
											</>
										}
										confirmation="Delete"
										onConfirm={() => {
											saveMutation.reset();
											deleteMutation.mutate();
										}}
									/>
								));
							}}
							class={
								/* @once */ Interactive({
									variant: 'danger',
									class: `mt-6 border-t border-divider p-4 text-sm text-negative disabled:opacity-50`,
								})
							}
						>
							Delete starter pack
						</button>
					</Show>
				</fieldset>
			</form>
		</PaneDialog>
	);
};

const LengthCounter = (props: { length: number; max: number }) => (
	<span
		class={clsx([
			`text-xs`,
			props.length <= props.max ? `font-normal text-muted-fg` : `font-bold text-negative`,
		])}
	>
		{props.length}/{props.max}
	</span>
);

const RemoveButton = (props: { label: string; onClick: () => void }) => (
	<button
		type="button"
		title={props.label}
		aria-label={props.label}
		onClick={props.onClick}
		class={/* @once */ IconButton({ edge: 'right' })}
	>
		<CloseIcon />
	</button>
);

const PersonRow = (props: { profile: SignalizedProfile; note?: string; children?: JSX.Element }) => {
	const profile = props.profile;

	return (
		<div class="flex items-center gap-3 px-4 py-2">
			<div class="h-9 w-9 shrink-0 overflow-hidden rounded-full">
				<ProfileAvatar
					uid={profile.uid}
					did={profile.did}
					src={profile.avatar.value}
					labels={profile.labels.value}
					class="h-full w-full"
				/>
			</div>

			<div class="flex min-w-0 grow flex-col text-sm">
				<p class="overflow-hidden text-ellipsis whitespace-nowrap font-bold empty:hidden">
					{profile.displayName.value}
				</p>
				<p class="overflow-hidden text-ellipsis whitespace-nowrap text-muted-fg">@{profile.handle.value}</p>
				<Show when={props.note}>
					<p class="text-muted-fg">{props.note}</p>
				</Show>
			</div>

			{props.children}
		</div>
	);
};

/** The pack's creator, who is always in it */
const CreatorRow = (props: { uid: Did }) => {
	const creator = createQuery(() => ({
		queryKey: getProfileKey(props.uid, props.uid),
		queryFn: getProfile,
	}));

	return (
		<Show when={creator.data}>
			{(profile) => <PersonRow profile={profile()} note="You, always included" />}
		</Show>
	);
};

/** The search fields are inside the editor's form, Enter there shouldn't save it */
const preventSubmit = (ev: KeyboardEvent) => {
	if (ev.key === 'Enter') {
		ev.preventDefault();
	}
};

const resultItem = Interactive({
	variant: 'muted',
	class: `flex w-full items-center gap-3 px-4 py-2 text-left text-sm disabled:opacity-50`,
});

const PeopleSearch = (props: {
	uid: Did;
	isAdded: (did: Did) => boolean;
	isOptedOut: (did: Did) => boolean;
	onAdd: (profile: SignalizedProfile) => void;
}) => {
	const [search, setSearch] = createSignal('');
	const debounced = createDebouncedValue(() => search().trim(), 500);

	const results = createQuery(() => ({
		enabled: debounced() !== '',
		queryKey: searchProfilesTypeaheadKey(props.uid, debounced(), 10),
		queryFn: searchProfilesTypeahead,
		meta: {
			moderation: getModerationOptions(props.uid),
		},
	}));

	return (
		<>
			<div class="flex px-4 py-2">
				<SearchInput
					ref={model(search, setSearch)}
					placeholder="Search for people to add"
					onKeyDown={preventSubmit}
				/>
			</div>

			<Show when={debounced() !== '' && results.data}>
				{(profiles) => (
					<div class="mx-4 mb-2 overflow-hidden rounded-md border border-divider">
						<For each={profiles()} fallback={<p class="px-4 py-3 text-sm text-muted-fg">No one found</p>}>
							{(profile) => {
								const reason = () =>
									props.isOptedOut(profile.did)
										? `Opted out of this pack`
										: props.isAdded(profile.did)
											? `Already in this pack`
											: undefined;

								return (
									<button
										type="button"
										disabled={!!reason()}
										onClick={() => {
											props.onAdd(profile);
											setSearch('');
										}}
										class={resultItem}
									>
										<div class="h-8 w-8 shrink-0 overflow-hidden rounded-full">
											<ProfileAvatar
												uid={profile.uid}
												did={profile.did}
												src={profile.avatar.value}
												labels={profile.labels.value}
												class="h-full w-full"
											/>
										</div>
										<div class="flex min-w-0 grow flex-col">
											<span class="overflow-hidden text-ellipsis whitespace-nowrap font-bold empty:hidden">
												{profile.displayName.value}
											</span>
											<span class="overflow-hidden text-ellipsis whitespace-nowrap text-muted-fg">
												@{profile.handle.value}
											</span>
										</div>
										<Show when={reason()}>
											<span class="shrink-0 text-xs text-muted-fg">{reason()}</span>
										</Show>
									</button>
								);
							}}
						</For>
					</div>
				)}
			</Show>
		</>
	);
};

const FeedSearch = (props: {
	uid: Did;
	isAdded: (uri: string) => boolean;
	onAdd: (feed: EditorFeed) => void;
}) => {
	const [search, setSearch] = createSignal('');
	const debounced = createDebouncedValue(() => search().trim(), 500);

	const results = createQuery(() => ({
		enabled: debounced() !== '',
		queryKey: ['starterPackEditorFeeds', props.uid, debounced(), 10] as const,
		queryFn: async (ctx) => {
			const [, uid, query, limit] = ctx.queryKey;
			const { rpc } = await multiagent.connect(uid);

			const data = await ok(
				rpc.get('app.bsky.unspecced.getPopularFeedGenerators', {
					signal: ctx.signal,
					params: { query: query, limit: limit },
				}),
			);

			return data.feeds;
		},
	}));

	return (
		<>
			<div class="flex px-4 py-2">
				<SearchInput
					ref={model(search, setSearch)}
					placeholder="Search for feeds to add"
					onKeyDown={preventSubmit}
				/>
			</div>

			<Show when={debounced() !== '' && results.data}>
				{(feeds) => (
					<div class="mx-4 mb-2 overflow-hidden rounded-md border border-divider">
						<For each={feeds()} fallback={<p class="px-4 py-3 text-sm text-muted-fg">No feeds found</p>}>
							{(feed) => (
								<button
									type="button"
									disabled={props.isAdded(feed.uri)}
									onClick={() => {
										props.onAdd({ uri: feed.uri, name: feed.displayName, avatar: feed.avatar });
										setSearch('');
									}}
									class={resultItem}
								>
									<img src={feed.avatar || DefaultFeedAvatar} class="h-8 w-8 shrink-0 rounded-md" />
									<div class="flex min-w-0 grow flex-col">
										<span class="overflow-hidden text-ellipsis whitespace-nowrap font-bold">
											{feed.displayName}
										</span>
										<span class="overflow-hidden text-ellipsis whitespace-nowrap text-muted-fg">
											by @{feed.creator.handle}
										</span>
									</div>
									<Show when={props.isAdded(feed.uri)}>
										<span class="shrink-0 text-xs text-muted-fg">Already added</span>
									</Show>
								</button>
							)}
						</For>
					</div>
				)}
			</Show>
		</>
	);
};
