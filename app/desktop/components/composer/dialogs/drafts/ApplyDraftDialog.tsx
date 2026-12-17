import { createSignal } from 'solid-js';

import type { GateState } from '~/api/interaction-settings';

import { preferences } from '~/desktop/globals/settings';

import { modelChecked } from '~/utils/input';
import { signal } from '~/utils/signals';

import ConfirmDialog from '~/com/components/dialogs/ConfirmDialog';
import Checkbox from '~/com/components/inputs/Checkbox';

import { useComposer } from '../../ComposerContext';
import { type ComposerDraft, type SerializedPostState, getDraftDb } from '../../utils/draft-db';
import { getDraftGate } from '../../utils/interaction';
import type { PostState } from '../../utils/state';

export interface ApplyDraftDialogProps {
	draft: ComposerDraft;
	onApply: (shouldRemove: boolean) => void;
}

const hydratePostState = (state: SerializedPostState): PostState => {
	return {
		text: state.text,
		external: state.external,
		gif: state.gif && { ...state.gif, alt: signal(state.gif.alt) },
		video: state.video && { ...state.video, alt: signal(state.video.alt) },
		record: state.record,
		images: state.images.map((img) => {
			return {
				blob: img.blob,
				ratio: img.ratio,
				alt: signal(img.alt),
			};
		}),
		tags: [...state.tags],
		labels: [...state.labels],
		languages: [...state.languages],

		_parsed: null,
	};
};

const hydrateGateState = (state: GateState | undefined): GateState | undefined => {
	if (!state) {
		return undefined;
	}

	const type = state.type;

	if (type === 'c') {
		return {
			type: type,
			follows: state.follows,
			mentions: state.mentions,
			followers: state.followers,
			lists: state.lists,
		};
	}

	return { type: type };
};

const ApplyDraftDialog = (props: ApplyDraftDialogProps) => {
	const composer = useComposer();

	const [remove, setRemove] = createSignal(true);

	const draft = props.draft;

	return (
		<ConfirmDialog
			title={`Use draft?`}
			unwrap
			body={
				<>
					<p class="text-sm">
						<b>{/* @once */ draft.title}</b> will replace your current work.
					</p>

					<label class="flex items-center gap-3 pb-2">
						<Checkbox ref={modelChecked(remove, setRemove)} />
						<span class="text-sm">Remove draft copy</span>
					</label>
				</>
			}
			confirmation="Confirm"
			onConfirm={() => {
				const shouldRemove = remove();
				const state = draft.state;

				// Prevent reusing the serialized objects for use in hydrated state
				composer.replace({
					author: draft.author,
					reply: state.reply,
					posts: state.posts.map((post) => hydratePostState(post)),
					gate: hydrateGateState(getDraftGate(state, preferences.ui.defaultReplyGate)),
					quotesDisabled: state.quotesDisabled,
				});

				if (shouldRemove) {
					const dbp = getDraftDb();

					dbp.then((db) => db.delete('drafts', draft.id)).then(() => props.onApply(shouldRemove));
				} else {
					props.onApply(shouldRemove);
				}
			}}
		/>
	);
};

export default ApplyDraftDialog;
