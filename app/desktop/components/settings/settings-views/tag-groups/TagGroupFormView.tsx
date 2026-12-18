import { createSignal } from 'solid-js';
import { createMutable, unwrap } from 'solid-js/store';

import { openModal } from '~/com/globals/modals';

import { preferences } from '~/desktop/globals/settings';

import { model } from '~/utils/input';

import { MAX_POST_TAGS, saveTagGroup } from '~/desktop/lib/settings/tag-groups';

import { Button } from '~/com/primitives/button';
import { IconButton } from '~/com/primitives/icon-button';
import { Input } from '~/com/primitives/input';
import {
	ListBox,
	ListBoxItemInteractive,
	ListGroup,
	ListGroupBlurb,
	ListGroupHeader,
} from '~/com/primitives/list-box';

import ConfirmDialog from '~/com/components/dialogs/ConfirmDialog';

import TagsInput from '~/desktop/components/composer/TagInput';

import ArrowLeftIcon from '~/com/icons/baseline-arrow-left';

import { VIEW_TAG_GROUP_FORM, type ViewParams, useViewRouter } from '../_router';

const TagGroupFormView = () => {
	let tagInput!: HTMLInputElement;

	const router = useViewRouter();
	const params = router.current as ViewParams<typeof VIEW_TAG_GROUP_FORM>;

	const groups = preferences.composer.tagGroups;
	const conf = groups.find((group) => group.name === params.name);

	const [name, setName] = createSignal(conf ? conf.name : '');
	const [error, setError] = createSignal<string>();
	const tags = createMutable<string[]>(conf ? [...conf.tags] : []);

	const handleSubmit = (ev: SubmitEvent) => {
		ev.preventDefault();

		const $name = name().trim();
		const pendingTag = tagInput.value.trim();

		if ($name === '') {
			setError(`Enter a name for this group.`);
		} else if (pendingTag !== '') {
			setError(`Press Enter to add "${pendingTag}", or clear it, before saving.`);
			tagInput.focus();
		} else if (tags.length === 0) {
			setError(`Add at least one tag, pressing Enter after each one.`);
		} else if (!saveTagGroup(groups, params.name, { name: $name, tags: [...unwrap(tags)] })) {
			setError(`Another group is already called "${$name}".`);
		} else {
			router.back();
		}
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

				<h2 class="grow text-base font-bold">{conf ? `Edit` : `Add`} hashtag group</h2>

				<button type="submit" class={/* @once */ Button({ variant: 'primary', size: 'xs' })}>
					Save
				</button>
			</div>

			<div class="flex grow flex-col gap-6 overflow-y-auto p-4">
				<div class={ListGroup}>
					<label for="tag-group-name" class={ListGroupHeader}>
						Group name
					</label>
					<input
						ref={model(name, setName)}
						id="tag-group-name"
						type="text"
						required
						class={/* @once */ Input()}
					/>
				</div>

				<div class={ListGroup}>
					<p class={ListGroupHeader}>Tags</p>
					<TagsInput tags={tags} limit={MAX_POST_TAGS} inputRef={(node) => (tagInput = node)} />
					<p class={ListGroupBlurb}>A post can have up to {MAX_POST_TAGS} hidden tags.</p>
				</div>

				{error() && (
					<p role="alert" class="text-de text-negative">
						{error()}
					</p>
				)}

				{conf && (
					<div class={ListGroup}>
						<div class={ListBox}>
							<button
								type="button"
								onClick={() => {
									openModal(() => (
										<ConfirmDialog
											title={`Delete this hashtag group?`}
											body={
												<>
													Are you sure you want to delete{' '}
													<span class="font-bold">{/* @once */ conf.name}</span>? Posts that already use its
													tags keep them.
												</>
											}
											confirmation={`Delete`}
											onConfirm={() => {
												const index = groups.findIndex((group) => group.name === params.name);

												if (index !== -1) {
													groups.splice(index, 1);
												}

												router.back();
											}}
										/>
									));
								}}
								class={ListBoxItemInteractive}
							>
								<span class="font-medium text-negative">Delete group</span>
							</button>
						</div>
					</div>
				)}
			</div>
		</form>
	);
};

export default TagGroupFormView;
