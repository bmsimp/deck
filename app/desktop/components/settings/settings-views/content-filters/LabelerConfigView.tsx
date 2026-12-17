import { For, Match, Show, Switch, createMemo, lazy } from 'solid-js';

import { createQuery } from '@mary/solid-query';

import { DEFAULT_MODERATION_LABELER } from '~/api/globals/defaults';
import { labelerDefinitions } from '~/api/globals/moderation';
import { FlagsAdultOnly, GLOBAL_LABELS, PreferenceHide } from '~/api/moderation';
import {
	MAX_LABELERS,
	getAccountLabelers,
	isLabelerLimitReached,
	toLabelPreference,
	toLabelVisibility,
} from '~/api/moderation/options';
import { addLabeler, removeLabeler, setLabelVisibility } from '~/api/preferences';
import { getLabelerInfo, getLabelerInfoKey } from '~/api/queries/get-labeler-info';
import { formatQueryError } from '~/api/utils/misc';

import { openModal } from '~/com/globals/modals';

import { formatAbsDateTime } from '~/utils/intl/time';

import { IconButton } from '~/com/primitives/icon-button';
import { ListBox, ListGroup, ListGroupBlurb, ListGroupHeader } from '~/com/primitives/list-box';

import CircularProgress from '~/com/components/CircularProgress';

import AddIcon from '~/com/icons/baseline-add';
import ArrowLeftIcon from '~/com/icons/baseline-arrow-left';
import DeleteIcon from '~/com/icons/baseline-delete';

import DefaultLabelerAvatar from '~/com/assets/default-labeler-avatar.svg?url';

import { VIEW_LABELER_CONFIG, type ViewParams, useViewRouter } from '../_router';
import { PreferencesStatus, createPreferencesEditor } from '../account/_preferences';

import LabelItem from './components/LabelItem';

const ConfirmDialog = lazy(() => import('~/com/components/dialogs/ConfirmDialog'));

const LabelerConfigView = () => {
	const router = useViewRouter();
	const { uid, did } = router.current as ViewParams<typeof VIEW_LABELER_CONFIG>;

	const isBuiltIn = did === DEFAULT_MODERATION_LABELER;

	const editor = createPreferencesEditor(uid);
	const isAdded = createMemo(() => getAccountLabelers(editor.current).includes(did));

	const query = createQuery(() => {
		return {
			queryKey: getLabelerInfoKey(did),
			queryFn: getLabelerInfo,
			enabled: labelerDefinitions.get(did) === undefined,
		};
	});

	const data = createMemo(() => labelerDefinitions.get(did) ?? query.data);

	const getName = () => {
		const profile = data()?.profile;
		return profile ? profile.displayName || profile.handle : did;
	};

	const handleToggle = () => {
		if (isAdded()) {
			openModal(() => (
				<ConfirmDialog
					title={`Remove ${getName()}?`}
					body="Its labels will stop applying to this account."
					confirmation="Remove"
					onConfirm={() => editor.update(removeLabeler(did))}
				/>
			));
		} else if (isLabelerLimitReached(editor.current)) {
			openModal(() => (
				<ConfirmDialog
					title="Maximum labelers reached"
					body={`An account can have up to ${MAX_LABELERS} labelers. Remove one of them first if you want to add this one.`}
					confirmation="Okay"
				/>
			));
		} else {
			editor.update(addLabeler(did));
		}
	};

	return (
		<div class="contents">
			<div class="flex h-13 shrink-0 items-center gap-2 border-b border-divider px-4">
				<button
					title="Return to previous screen"
					onClick={router.back}
					class={/* @once */ IconButton({ edge: 'left' })}
				>
					<ArrowLeftIcon />
				</button>

				<div class="min-w-0 grow">
					<h2 class="overflow-hidden text-ellipsis whitespace-nowrap text-base font-bold leading-5">
						{getName()}
					</h2>
					<p class="overflow-hidden text-ellipsis whitespace-nowrap text-xs text-muted-fg">Labeler</p>
				</div>

				{/* One that can't be read can still be removed */}
				{!isBuiltIn && editor.current && (isAdded() || data()) && (
					<button
						title={!isAdded() ? `Add this labeler` : `Remove this labeler`}
						onClick={handleToggle}
						class={/* @once */ IconButton({ edge: 'right' })}
					>
						{(() => {
							const Icon = isAdded() ? DeleteIcon : AddIcon;
							return <Icon />;
						})()}
					</button>
				)}
			</div>

			<div class="flex grow flex-col gap-6 overflow-y-auto p-4">
				<div class="contents">
					<PreferencesStatus uid={uid} editor={editor} />
				</div>

				<Switch>
					<Match when={data()} keyed>
						{(service) => {
							const profile = service.profile;

							return (
								<>
									<div class={ListGroup}>
										<p class={ListGroupHeader}>About this labeler</p>

										<div class="mt-2">
											<div class="flex items-start gap-4">
												<img
													src={profile.avatar || DefaultLabelerAvatar}
													class="h-12 w-12 shrink-0 self-start rounded-md"
												/>

												<div class="mt-0.5 flex min-w-0 grow flex-col text-sm">
													<p class="overflow-hidden text-ellipsis text-base font-medium empty:hidden">
														{profile.displayName}
													</p>
													<p class="overflow-hidden text-ellipsis text-sm text-muted-fg">
														{'@' + profile.handle}
													</p>
												</div>
											</div>

											<p class="mt-4 text-ellipsis whitespace-pre-wrap text-sm empty:hidden">
												{profile.description}
											</p>

											{isBuiltIn && (
												<p class="mt-4 text-de text-muted-fg">
													This labeler always applies, and can't be removed.
												</p>
											)}
										</div>
									</div>

									<div class={ListGroup}>
										<p class={ListGroupHeader}>Available policies</p>

										{(() => {
											const indexedAt = service.indexedAt;
											if (indexedAt !== undefined) {
												const fmt = formatAbsDateTime(indexedAt);
												return <p class={ListGroupBlurb}>Last updated on {fmt}</p>;
											}
										})()}

										<div class={ListBox}>
											<For each={service.vals.filter((v) => v[0] !== '!')}>
												{(identifier) => {
													const isGlobal = !(identifier in service.defs);
													const def = isGlobal ? GLOBAL_LABELS[identifier] : service.defs[identifier];

													const isLocked = () => {
														return !!(def.f & FlagsAdultOnly) && !editor.current?.adultContentEnabled;
													};

													const value = () => {
														if (isLocked()) {
															return PreferenceHide;
														}

														const prefs = editor.current;
														const own = prefs?.labelerLabels[did]?.[identifier];

														return toLabelPreference(
															own ?? (isGlobal ? prefs?.labels[identifier] : undefined),
														);
													};

													const note = () => {
														if (isLocked()) {
															return `Adult content is turned off for this account`;
														}

														return isGlobal ? `Configured in this account's content labels` : undefined;
													};

													return (
														<Show when={def}>
															<LabelItem
																def={def}
																value={value()}
																showDefault={!isGlobal}
																disabled={!editor.current || !isAdded() || isGlobal || isLocked()}
																note={note()}
																onChange={(next) => {
																	editor.update(setLabelVisibility(identifier, toLabelVisibility(next), did));
																}}
															/>
														</Show>
													);
												}}
											</For>
										</div>
									</div>
								</>
							);
						}}
					</Match>

					<Match when={query.error}>
						{(err) => (
							<p role="alert" class="text-de text-red-600 dark:text-red-400">
								This labeler couldn't be read: {formatQueryError(err())}
							</p>
						)}
					</Match>

					<Match when={query.isFetching}>
						<div class="grid place-items-center p-4">
							<CircularProgress />
						</div>
					</Match>
				</Switch>
			</div>
		</div>
	);
};

export default LabelerConfigView;
