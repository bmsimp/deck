import { Show, createSignal, onCleanup } from 'solid-js';

import { getAccountHandle } from '~/api/globals/agent';
import { isMutedWordExpired } from '~/api/moderation/muted-words';
import {
	type MutedWordFields,
	type PreferencesEdit,
	addMutedWord,
	createMutedWordId,
	getMutedWordFields,
	removeMutedWord,
	sanitizeMutedWordValue,
	updateMutedWord,
} from '~/api/preferences';

import { openModal } from '~/com/globals/modals';

import { model } from '~/utils/input';
import { formatAbsDateTime } from '~/utils/intl/time';

import { Button } from '~/com/primitives/button';
import { IconButton } from '~/com/primitives/icon-button';
import { Input } from '~/com/primitives/input';
import { ListBox, ListBoxItemInteractive, ListGroup, ListGroupHeader } from '~/com/primitives/list-box';

import ConfirmDialog from '~/com/components/dialogs/ConfirmDialog';

import DateTimeDialog from '~/desktop/components/dialogs/DateTimeDialog';

import ArrowLeftIcon from '~/com/icons/baseline-arrow-left';

import { SelectionItem } from '../_components';
import { VIEW_MUTED_WORD_FORM, type ViewParams, useViewRouter } from '../_router';
import { PreferencesStatus, createPreferencesEditor } from '../account/_preferences';

/** Bluesky's limit is higher for most text, but counts differently. */
const MAX_LENGTH = 1_000;

const MutedWordFormView = () => {
	const router = useViewRouter();
	const { uid, word } = router.current as ViewParams<typeof VIEW_MUTED_WORD_FORM>;

	const editor = createPreferencesEditor(uid);
	const initial = word && getMutedWordFields(word);

	const [value, setValue] = createSignal(initial?.value ?? '');
	const [tagsOnly, setTagsOnly] = createSignal(initial?.tagsOnly ?? false);
	const [excludeFollowing, setExcludeFollowing] = createSignal(initial?.excludeFollowing ?? false);
	const [expiresAt, setExpiresAt] = createSignal(parseDate(initial?.expiresAt));

	const [invalid, setInvalid] = createSignal(false);
	const [saving, setSaving] = createSignal(false);

	// A save that failed may still have reached the server, so trying again has to
	// be about the same word, and has to include what was sent before.
	const newId = createMutedWordId();
	const sent = new Set<keyof MutedWordFields>();

	let closed = false;
	onCleanup(() => (closed = true));

	const save = async (edit: PreferencesEdit) => {
		setSaving(true);

		const saved = await editor.update(edit);

		setSaving(false);

		// Could've been closed already while it was saving
		if (saved && !closed) {
			router.back();
		}
	};

	const handleSubmit = (ev: SubmitEvent) => {
		ev.preventDefault();

		if (saving()) {
			return;
		}

		const isEmpty = sanitizeMutedWordValue(value()) === '';

		setInvalid(isEmpty);
		if (isEmpty) {
			return;
		}

		const fields: MutedWordFields = {
			value: value(),
			tagsOnly: tagsOnly(),
			excludeFollowing: excludeFollowing(),
			expiresAt: expiresAt()?.toISOString(),
		};

		if (!word) {
			save(addMutedWord(fields, newId));
			return;
		}

		// Only what was changed here, another app might've changed the rest
		const before = { ...initial!, expiresAt: parseDate(initial!.expiresAt)?.toISOString() };
		const changes: Partial<MutedWordFields> = {};

		const addChange = <K extends keyof MutedWordFields>(key: K) => {
			if (fields[key] !== before[key] || sent.has(key)) {
				sent.add(key);
				changes[key] = fields[key];
			}
		};

		addChange('value');
		addChange('tagsOnly');
		addChange('excludeFollowing');
		addChange('expiresAt');

		save(updateMutedWord(word, changes, newId));
	};

	return (
		<form onSubmit={handleSubmit} class="contents">
			<div class="flex h-13 shrink-0 items-center gap-2 border-b border-divider px-4">
				<button
					type="button"
					title="Return to previous screen"
					onClick={router.back}
					class={/* @once */ IconButton({ edge: 'left' })}
				>
					<ArrowLeftIcon />
				</button>

				<div class="flex min-w-0 grow flex-col gap-0.5">
					<h2 class="text-base font-bold leading-5">{word ? `Edit` : `Add`} muted word</h2>
					<p class="overflow-hidden text-ellipsis whitespace-nowrap text-xs text-muted-fg">
						@{getAccountHandle(uid)}
					</p>
				</div>

				<button
					type="submit"
					disabled={saving() || !editor.current}
					class={/* @once */ Button({ variant: 'primary', size: 'xs' })}
				>
					Save
				</button>
			</div>

			<div class="flex grow flex-col gap-6 overflow-y-auto p-4">
				<PreferencesStatus uid={uid} editor={editor} />

				<div class={ListGroup}>
					<label for="muted-word-value" class={ListGroupHeader}>
						Word, phrase or tag
					</label>
					<input
						ref={model(value, setValue)}
						id="muted-word-value"
						type="text"
						required
						maxlength={MAX_LENGTH}
						autocomplete="off"
						aria-invalid={invalid()}
						aria-describedby={invalid() ? `muted-word-error` : undefined}
						class={/* @once */ Input()}
					/>

					<Show when={invalid()}>
						<p id="muted-word-error" role="alert" class="text-de text-red-600 dark:text-red-400">
							Enter a word, phrase or tag to mute.
						</p>
					</Show>
				</div>

				<div class={ListGroup}>
					<p class={ListGroupHeader}>Options</p>

					<div class={ListBox}>
						<SelectionItem<boolean>
							title="Look in"
							value={tagsOnly()}
							onChange={setTagsOnly}
							options={[
								{ value: false, label: `Text and tags` },
								{ value: true, label: `Tags only` },
							]}
						/>

						<SelectionItem<boolean>
							title="Mute posts from"
							value={excludeFollowing()}
							onChange={setExcludeFollowing}
							options={[
								{ value: false, label: `Everyone` },
								{ value: true, label: `People you don't follow` },
							]}
						/>

						<button
							type="button"
							onClick={() =>
								openModal(() => (
									<DateTimeDialog value={expiresAt()} minDate={new Date()} onChange={setExpiresAt} />
								))
							}
							class={ListBoxItemInteractive}
						>
							<span class="grow font-medium">Expire after</span>
							<span class="text-de text-muted-fg">
								{(() => {
									const date = expiresAt();

									if (!date) {
										return `Never`;
									}

									const text = formatAbsDateTime(date.getTime());
									return date.getTime() < Date.now() ? `Expired ${text}` : text;
								})()}
							</span>
						</button>
					</div>

					<Show when={word && isMutedWordExpired(word)}>
						<p class="text-de text-muted-fg">
							This word has expired and no longer hides anything. Set another date, or none, to mute it again.
						</p>
					</Show>
				</div>

				{word && (
					<div class={ListGroup}>
						<div class={ListBox}>
							<button
								type="button"
								disabled={saving() || !editor.current}
								onClick={() => {
									openModal(() => (
										<ConfirmDialog
											title={`Remove this muted word?`}
											body={
												<>
													Are you sure you want to remove{' '}
													<span class="font-bold">{/* @once */ word.value}</span>? Posts that it hides will
													show up again, also in the official app.
												</>
											}
											confirmation={`Remove`}
											onConfirm={() => save(removeMutedWord(word, newId))}
										/>
									));
								}}
								class={ListBoxItemInteractive}
							>
								<span class="font-medium text-red-400">Remove muted word</span>
							</button>
						</div>
					</div>
				)}
			</div>
		</form>
	);
};

export default MutedWordFormView;

const parseDate = (value: string | undefined): Date | undefined => {
	const time = value !== undefined ? Date.parse(value) : NaN;
	return !Number.isNaN(time) ? new Date(time) : undefined;
};
