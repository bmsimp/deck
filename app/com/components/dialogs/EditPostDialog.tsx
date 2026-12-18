import { For, createMemo, createSignal } from 'solid-js';
import { createMutable } from 'solid-js/store';
import TextareaAutosize from 'solid-textarea-autosize';

import {
	EditNotAcceptedError,
	PostChangedError,
	createEditTimeLeft,
	editPost,
} from '~/api/mutations/edit-post';
import { graphemeLen } from '~/api/richtext/intl';
import type { SignalizedPost } from '~/api/stores/posts';
import { formatQueryError } from '~/api/utils/misc';
import {
	CONTENT_WARNINGS,
	MAX_POST_LENGTH,
	type PostEdit,
	applyPostEdit,
	describeEditProblem,
	formatEditTimeLeft,
	getEditableMedia,
	getPostEdit,
} from '~/api/utils/post-edit';

import { languageNames } from '~/utils/intl/display-names';
import { formatLong } from '~/utils/intl/number';

import PostLanguageAction from '~/desktop/components/composer/actions/PostLanguageAction';

import { Interactive } from '../../primitives/interactive';
import { Textarea } from '../../primitives/textarea';
import Checkbox from '../inputs/Checkbox';

import AsyncConfirmDialog from './AsyncConfirmDialog';

export interface EditPostDialogProps {
	/** Expected to be static, loaded by the account that wrote it */
	post: SignalizedPost;
}

const WARNING_NAMES: Record<(typeof CONTENT_WARNINGS)[number], string> = {
	sexual: `Sexually suggestive`,
	nudity: `Nudity`,
	porn: `Pornography`,
	'graphic-media': `Graphic media`,
};

const formatError = (err: unknown): string => {
	if (err instanceof PostChangedError || err instanceof EditNotAcceptedError) {
		return err.message;
	}

	return formatQueryError(err);
};

const EditPostDialog = (props: EditPostDialogProps) => {
	const post = props.post;
	// What the edit starts from, which saving checks is still what's on the server
	const original = post.record.peek();
	const initial = getPostEdit(original);
	const media = getEditableMedia(original);

	const [text, setText] = createSignal(initial.text);
	const [alts, setAlts] = createSignal(initial.alts);
	const [labels, setLabels] = createSignal(initial.labels);
	const state = createMutable({ langs: initial.langs });

	// Also zero once Bluesky didn't accept an edit, which can't be tried again
	const timeLeft = createEditTimeLeft(post);
	const [rejected, setRejected] = createSignal(false);

	const edit = (): PostEdit => ({ text: text(), langs: state.langs.slice(), alts: alts(), labels: labels() });
	const result = createMemo(() => applyPostEdit(original, edit()));

	const note = () => {
		if (rejected()) {
			return undefined;
		}
		if (timeLeft() === 0) {
			return `The edit window has closed, so this post can't be edited anymore.`;
		}

		const $result = result();
		return !$result.ok ? describeEditProblem($result.problem) : undefined;
	};

	const length = createMemo(() => graphemeLen(text()));

	return (
		<AsyncConfirmDialog
			title="Edit post"
			confirmation="Save"
			disabled={rejected() || timeLeft() === 0 || !result().ok}
			onConfirm={() =>
				editPost(post, edit()).catch((err) => {
					if (err instanceof EditNotAcceptedError) {
						setRejected(true);
					}
					throw err;
				})
			}
			formatError={formatError}
		>
			<p class="text-sm text-muted-fg">
				{timeLeft() > 0 ? `${formatEditTimeLeft(timeLeft())} left to edit. ` : ``}A post can be edited once, within
				five minutes of posting.
			</p>

			<label class="flex flex-col gap-2">
				<span class="flex items-center justify-between gap-2 text-sm font-medium leading-6 text-primary">
					<span>Text</span>
					<span
						class={
							'text-xs' +
							(length() > MAX_POST_LENGTH ? ' font-bold text-red-500' : ' font-normal text-muted-fg')
						}
					>
						{formatLong(length())}/{/* @once */ formatLong(MAX_POST_LENGTH)}
					</span>
				</span>

				<TextareaAutosize
					value={text()}
					onInput={(ev) => setText(ev.target.value)}
					autofocus
					minRows={3}
					maxRows={10}
					class={/* @once */ Textarea()}
				/>
			</label>

			<div class="flex items-center justify-between gap-2">
				<span class="text-sm font-medium leading-6 text-primary">Language</span>

				<PostLanguageAction languages={state.langs}>
					<button
						class={
							/* @once */ Interactive({
								class: `flex h-9 min-w-0 items-center rounded-md px-2 text-sm text-muted-fg`,
							})
						}
					>
						<span class="overflow-hidden text-ellipsis whitespace-nowrap">
							{state.langs.length > 0 ? state.langs.map((code) => languageNames.of(code)).join(', ') : `None`}
						</span>
					</button>
				</PostLanguageAction>
			</div>

			<For each={media}>
				{(item, index) => {
					const label =
						item.kind === 'video'
							? `Video alt text`
							: media.length > 1
								? `Alt text for image ${index() + 1}`
								: `Image alt text`;

					return (
						<label class="flex flex-col gap-2">
							<span class="text-sm font-medium leading-6 text-primary">{label}</span>

							<TextareaAutosize
								value={alts()[index()]}
								onInput={(ev) => setAlts(alts().with(index(), ev.target.value))}
								minRows={2}
								maxRows={6}
								class={/* @once */ Textarea()}
							/>
						</label>
					);
				}}
			</For>

			<fieldset class="flex flex-col gap-2">
				<legend class="mb-2 text-sm font-medium leading-6 text-primary">Content warnings</legend>

				<For each={CONTENT_WARNINGS}>
					{(value) => {
						// Ones that are already on the post can't be taken off
						const existing = initial.labels.includes(value);

						return (
							<label class="flex items-center gap-3 text-sm">
								<Checkbox
									checked={labels().includes(value)}
									disabled={existing}
									onChange={(ev) => {
										const checked = ev.currentTarget.checked;
										setLabels(checked ? [...labels(), value] : labels().filter((v) => v !== value));
									}}
								/>
								<span>{WARNING_NAMES[value]}</span>
							</label>
						);
					}}
				</For>

				{initial.labels.length > 0 && (
					<p class="text-de text-muted-fg">Content warnings can be added, but not removed.</p>
				)}
			</fieldset>

			{(() => {
				const $note = note();
				if ($note) {
					return (
						<p role="status" class="text-sm text-red-600 dark:text-red-400">
							{$note}
						</p>
					);
				}
			})()}
		</AsyncConfirmDialog>
	);
};

export default EditPostDialog;
