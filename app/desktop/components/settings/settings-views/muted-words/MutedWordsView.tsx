import { For, Show } from 'solid-js';

import { getAccountHandle } from '~/api/globals/agent';
import { isMutedWordExpired } from '~/api/moderation/muted-words';
import { type MutedWord, getMutedWordFields } from '~/api/preferences';

import { formatAbsDateTime } from '~/utils/intl/time';

import { IconButton } from '~/com/primitives/icon-button';
import {
	ListBox,
	ListBoxItemChevron,
	ListBoxItemInteractive,
	ListGroup,
	ListGroupBlurb,
} from '~/com/primitives/list-box';

import AddIcon from '~/com/icons/baseline-add';
import ArrowLeftIcon from '~/com/icons/baseline-arrow-left';
import ChevronRightIcon from '~/com/icons/baseline-chevron-right';

import { VIEW_MUTED_WORDS, VIEW_MUTED_WORD_FORM, type ViewParams, useViewRouter } from '../_router';
import { PreferencesStatus, createPreferencesEditor } from '../account/_preferences';

const MutedWordsView = () => {
	const router = useViewRouter();
	const { uid } = router.current as ViewParams<typeof VIEW_MUTED_WORDS>;

	const editor = createPreferencesEditor(uid);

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

				<div class="flex min-w-0 grow flex-col gap-0.5">
					<h2 class="text-base font-bold leading-5">Muted words</h2>
					<p class="overflow-hidden text-ellipsis whitespace-nowrap text-xs text-muted-fg">
						@{getAccountHandle(uid)}
					</p>
				</div>

				<button
					title="Mute a word"
					disabled={!editor.current}
					onClick={() => router.to({ type: VIEW_MUTED_WORD_FORM, uid: uid, word: undefined })}
					class={/* @once */ IconButton({ edge: 'right' })}
				>
					<AddIcon />
				</button>
			</div>

			<div class="flex grow flex-col gap-6 overflow-y-auto p-4">
				<PreferencesStatus uid={uid} editor={editor} />

				<Show when={editor.current}>
					{(prefs) => (
						<div class={ListGroup}>
							<div class={ListBox + ' empty:hidden'}>
								{/* Newest first, like in the official app */}
								<For each={prefs().mutedWords.toReversed()}>
									{(word) => (
										<button
											onClick={() => router.to({ type: VIEW_MUTED_WORD_FORM, uid: uid, word: word })}
											class={ListBoxItemInteractive}
										>
											<div class="min-w-0 grow">
												<p class="break-words font-bold">{word.value}</p>
												<p class="text-de text-muted-fg">{describeMutedWord(word)}</p>
											</div>

											<ChevronRightIcon class={ListBoxItemChevron} />
										</button>
									)}
								</For>
							</div>

							<Show when={prefs().mutedWords.length === 0}>
								<p class="text-center text-sm text-muted-fg">No muted words added.</p>
							</Show>

							<p class={ListGroupBlurb}>
								These hide posts from this account's columns only, and also apply in the official app. To hide
								posts for all of your accounts, use keyword filters.
							</p>
						</div>
					)}
				</Show>
			</div>
		</div>
	);
};

export default MutedWordsView;

const describeMutedWord = (word: MutedWord): string => {
	const { tagsOnly, excludeFollowing, expiresAt } = getMutedWordFields(word);
	const parts = [tagsOnly ? `Tags only` : `Text and tags`];

	if (excludeFollowing) {
		parts.push(`People you don't follow`);
	}

	if (expiresAt !== undefined) {
		parts.push(`${isMutedWordExpired(word) ? `Expired` : `Until`} ${formatExpiry(expiresAt)}`);
	}

	return parts.join(' · ');
};

const formatExpiry = (expiresAt: string): string => {
	// Formatting an invalid date throws
	return !Number.isNaN(Date.parse(expiresAt)) ? formatAbsDateTime(expiresAt) : expiresAt;
};
