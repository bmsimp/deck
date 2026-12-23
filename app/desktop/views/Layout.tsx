import { offset } from '@floating-ui/dom';
import { type RouteComponentProps, location, navigate } from '@pkg/solid-page-router';
import { DragDropProvider, DragDropSensors, SortableProvider, createSortable } from '@thisbeyond/solid-dnd';
import DownloadIcon from 'lucide-solid/icons/download';
import FeatherIcon from 'lucide-solid/icons/feather';
import MailIcon from 'lucide-solid/icons/mail';
import SearchIcon from 'lucide-solid/icons/search';
import SettingsIcon from 'lucide-solid/icons/settings';
import TableIcon from 'lucide-solid/icons/table';
import { For, Show, Suspense, batch, createEffect, createMemo, createSignal, lazy } from 'solid-js';

import * as TID from '@atcute/tid';
import { ShowFreeze } from '@mary/solid-freeze';

import { getPrivilegedAccounts, multiagent } from '~/api/globals/agent';
import { getProfile, getProfileKey } from '~/api/queries/get-profile';

import { openModal } from '~/com/globals/modals';

import { clsx } from '~/utils/misc';
import { updateButton, updateSW } from '~/utils/service-worker';

import { Title } from '~/com/lib/meta';

import { Interactive } from '~/com/primitives/interactive';

import CircularProgress from '~/com/components/CircularProgress';
import { Flyout } from '~/com/components/Flyout';
import Keyed from '~/com/components/Keyed';

import AccountNotices from '../components/AccountNotices';
import { useComposer } from '../components/composer/ComposerContext';
import { useMessages } from '../components/messages/MessagesContext';
import {
	PANE_TYPE_PROFILE,
	PANE_TYPE_SEARCH,
	PANE_TYPE_STARTER_PACK_SEARCH,
	PANE_TYPE_USER_SEARCH,
	type ProfilePaneConfig,
	ProfilePaneTab,
	type SearchPaneConfig,
	type StarterPackSearchPaneConfig,
	type UserSearchPaneConfig,
} from '../globals/panes';
import { queryClient } from '../globals/query';
import { addPane, preferences } from '../globals/settings';
import { createAccountProfileRefresher } from '../lib/account-profiles';
import { ConstrainXDragAxis } from '../utils/dnd';

const ComposerPane = lazy(() => import('../components/composer/ComposerPane'));
const MessagesPane = lazy(() => import('../components/messages/MessagesPane'));

const AddDeckDialog = lazy(() => import('../components/settings/AddDeckDialog'));
const SettingsDialog = lazy(() => import('../components/settings/SettingsDialog'));

const SearchFlyout = lazy(() => import('../components/flyouts/SearchFlyout'));

const brandName = import.meta.env.VITE_BRAND_NAME;

const deckButton = Interactive({
	class: `group relative grid h-11 shrink-0 select-none place-items-center text-lg`,
});

const menuIconButton = Interactive({
	class: `relative grid h-11 shrink-0 place-items-center text-lg disabled:opacity-50`,
});

const updateButtonClass = Interactive({
	variant: 'none',
	class: `relative grid h-11 shrink-0 place-items-center overflow-hidden text-lg`,
});

const enum ShowState {
	COMPOSER,
	CHAT,
}

const DashboardLayout = (props: RouteComponentProps) => {
	const params = props.params as { deck: string | undefined };

	const decks = preferences.decks;

	const composer = useComposer();
	const messages = useMessages();
	const [show, setShow] = createSignal<ShowState>();
	const hasPrivilegedAccounts = createMemo(() => getPrivilegedAccounts().length > 0);
	const needsReauth = createMemo(() => multiagent.accounts.some((acc) => acc.kind === 'oauth' && acc.reauth));

	const refreshAccountProfiles = createAccountProfileRefresher((did) =>
		queryClient.fetchQuery({ queryKey: getProfileKey(did, did), queryFn: getProfile }),
	);
	createEffect(() => refreshAccountProfiles(multiagent.accounts));

	composer._onDisplay((next) => {
		if (next) {
			setShow(ShowState.COMPOSER);
		} else if (show() === ShowState.COMPOSER) {
			setShow(undefined);
		}
	});
	messages.onShow(() => setShow(ShowState.CHAT));

	return (
		<div class="flex h-screen w-screen overflow-hidden">
			<Title render="Atmosdeck" />

			<div hidden={preferences.onboarding} class="flex w-13 shrink-0 flex-col border-r border-divider">
				<Show when={multiagent.active}>
					{(uid) => (
						<>
							<button
								disabled={show() === ShowState.COMPOSER}
								title="Post..."
								onClick={() => {
									setShow(ShowState.COMPOSER);
								}}
								class={menuIconButton}
							>
								<FeatherIcon />
							</button>

							{(() => {
								if (!hasPrivilegedAccounts()) {
									return;
								}

								return (
									<button
										disabled={show() === ShowState.CHAT}
										title="Chat"
										onClick={() => {
											setShow(ShowState.CHAT);
										}}
										class={menuIconButton}
									>
										<MailIcon />

										{show() !== ShowState.CHAT && messages.unreadCount() > 0 && (
											<div class="absolute right-3.5 top-3 h-2 w-2 rounded-full bg-negative"></div>
										)}
									</button>
								);
							})()}

							<Flyout
								button={
									<button title="Search..." class={menuIconButton}>
										<SearchIcon />
									</button>
								}
								placement="bottom-start"
								middleware={[offset({ crossAxis: 8, mainAxis: -18 - 13 })]}
							>
								{({ close, menuProps }) => (
									<div {...menuProps}>
										<SearchFlyout
											uid={uid()}
											onAccept={(item) => {
												const $deck = params.deck;
												const $uid = uid();

												let deck = decks.find((deck) => deck.id === $deck);

												if (!deck) {
													decks.push({
														id: TID.now(),
														name: 'New deck',
														emoji: '⭐',
														panes: [],
													});

													deck = decks.at(-1)!;
													navigate(`/decks/${deck.id}`);
												}

												if (item.type === 'search') {
													addPane<SearchPaneConfig>(deck, {
														type: PANE_TYPE_SEARCH,
														query: item.query,
														sort: 'latest',
														uid: $uid,
													});
												} else if (item.type === 'user-search') {
													addPane<UserSearchPaneConfig>(deck, {
														type: PANE_TYPE_USER_SEARCH,
														query: item.query,
														uid: $uid,
													});
												} else if (item.type === 'starter-pack-search') {
													addPane<StarterPackSearchPaneConfig>(deck, {
														type: PANE_TYPE_STARTER_PACK_SEARCH,
														query: item.query,
														uid: $uid,
													});
												} else if (item.type === 'profile') {
													addPane<ProfilePaneConfig>(deck, {
														type: PANE_TYPE_PROFILE,
														profile: {
															did: item.profile.did,
															handle: item.profile.handle.peek(),
														},
														tab: ProfilePaneTab.POSTS,
														tabVisible: true,
														uid: $uid,
													});
												}

												close();
											}}
										/>
									</div>
								)}
							</Flyout>

							<hr class="border-divider" />
						</>
					)}
				</Show>

				<p class="py-3 text-center text-xs font-medium text-muted-fg">Decks</p>

				<div class="flex min-h-0 grow flex-col overflow-y-auto border-b border-divider scrollbar-hide">
					<button
						title="Add new deck"
						onClick={() => {
							openModal(() => <AddDeckDialog />);
						}}
						class={menuIconButton}
					>
						<TableIcon class="mx-auto" />
					</button>

					<DragDropProvider
						onDragEnd={({ draggable, droppable }) => {
							if (draggable && droppable) {
								const fromIndex = decks.findIndex((deck) => deck.id === draggable.id);
								const toIndex = decks.findIndex((deck) => deck.id === droppable.id);

								if (fromIndex !== toIndex) {
									batch(() => {
										decks.splice(toIndex, 0, ...decks.splice(fromIndex, 1));
									});
								}
							}
						}}
					>
						<DragDropSensors />
						<ConstrainXDragAxis enabled />

						<SortableProvider ids={decks.map((deck) => deck.id)}>
							<For each={preferences.decks}>
								{(deck) => {
									const id = deck.id;

									const sortable = createSortable(id);
									const href = `/decks/${id}`;

									return (
										<div ref={sortable} class={clsx([sortable.isActiveDraggable && `z-10 cursor-grabbing`])}>
											<a
												title={deck.name}
												href={href}
												class={deckButton}
												data-link="replace"
												draggable="false"
												inert={sortable.isActiveDraggable}
											>
												<div
													class={clsx([
														`pointer-events-none absolute inset-0 border-l-3 border-link`,
														location.pathname !== href && `hidden`,
													])}
												></div>

												<span>{deck.emoji}</span>
											</a>
										</div>
									);
								}}
							</For>
						</SortableProvider>
					</DragDropProvider>
				</div>

				{updateButton() !== 'hidden' && (
					<button
						title={
							updateButton() === 'ready'
								? `${brandName} update is ready, click here to reload`
								: `Loading the new version of ${brandName}...`
						}
						disabled={updateButton() !== 'ready'}
						onClick={() => {
							updateSW();
						}}
						class={updateButtonClass + ` bg-green-700 text-white hover:bg-green-900`}
					>
						<DownloadIcon />
					</button>
				)}

				<button
					title={
						needsReauth()
							? `Open application settings (an account needs to sign in again)`
							: `Open application settings`
					}
					onClick={() => {
						openModal(() => <SettingsDialog />);
					}}
					class={menuIconButton}
				>
					<SettingsIcon />

					{needsReauth() && <div class="absolute right-3.5 top-3 h-2 w-2 rounded-full bg-negative"></div>}
				</button>
			</div>

			<Show when={multiagent.active}>
				<ShowFreeze when={show() === ShowState.COMPOSER}>
					<Suspense
						fallback={
							<div class="grid w-96 shrink-0 place-items-center border-r border-divider">
								<CircularProgress />
							</div>
						}
					>
						<Keyed key={composer._key()}>
							<ComposerPane />
						</Keyed>
					</Suspense>
				</ShowFreeze>
				<ShowFreeze when={hasPrivilegedAccounts() && show() === ShowState.CHAT}>
					<Suspense
						fallback={
							<div class="grid w-96 shrink-0 place-items-center border-r border-divider">
								<CircularProgress />
							</div>
						}
					>
						<MessagesPane isOpen={() => show() === ShowState.CHAT} onClose={() => setShow(undefined)} />
					</Suspense>
				</ShowFreeze>
			</Show>

			<div class="flex min-w-0 grow flex-col">
				<Show when={!preferences.onboarding}>
					<AccountNotices />
				</Show>

				<Suspense
					fallback={
						<div class="grid grow place-items-center bg-background-dark">
							<CircularProgress />
						</div>
					}
				>
					{props.children}
				</Suspense>
			</div>
		</div>
	);
};

export default DashboardLayout;
