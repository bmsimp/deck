import { For } from 'solid-js';

import type { Did } from '@atcute/lexicons';

import { DEFAULT_MODERATION_LABELER } from '~/api/globals/defaults';
import { labelerDefinitions } from '~/api/globals/moderation';
import { GLOBAL_LABELS, PreferenceHide } from '~/api/moderation';
import {
	createUnknownLabeler,
	getAccountLabelers,
	isLabelLocked,
	toLabelPreference,
	toLabelVisibility,
} from '~/api/moderation/options';
import { setAdultContentEnabled, setHideVerificationBadges, setLabelVisibility } from '~/api/preferences';

import {
	ListBox,
	ListBoxItemChevron,
	ListBoxItemInteractive,
	ListGroup,
	ListGroupBlurb,
	ListGroupHeader,
} from '~/com/primitives/list-box';

import AddIcon from '~/com/icons/baseline-add';
import ChevronRightIcon from '~/com/icons/baseline-chevron-right';

import DefaultLabelerAvatar from '~/com/assets/default-labeler-avatar.svg?url';

import { CheckItem } from '../_components';
import { VIEW_LABELER_CONFIG, VIEW_LABELER_POPULAR, VIEW_MUTED_WORDS, useViewRouter } from '../_router';
import LabelItem from '../content-filters/components/LabelItem';

import { PreferencesStatus, createPreferencesEditor } from './_preferences';

// System labels can't be changed, and `gore` follows `graphic-media`
const CONFIGURABLE_LABELS = ['porn', 'sexual', 'graphic-media', 'nudity'].map((id) => GLOBAL_LABELS[id]);

export interface AccountModerationSettingsProps {
	/** Expected to be static */
	uid: Did;
}

/** The part of the account's settings that's kept on Bluesky. */
const AccountModerationSettings = (props: AccountModerationSettingsProps) => {
	const router = useViewRouter();

	const uid = props.uid;
	const editor = createPreferencesEditor(uid);

	return (
		<>
			<p class={ListGroupBlurb}>
				The settings below are saved to your Bluesky account, and also apply in the official app.
			</p>

			<div class="contents">
				<PreferencesStatus uid={uid} editor={editor} />
			</div>

			<fieldset disabled={!editor.current} class={ListGroup}>
				<p class={ListGroupHeader}>Muted words</p>

				<div class={ListBox}>
					<button
						onClick={() => router.to({ type: VIEW_MUTED_WORDS, uid: uid })}
						class={ListBoxItemInteractive}
					>
						<span class="grow font-medium">Words, phrases and tags</span>
						<span class="text-de text-muted-fg">{editor.current?.mutedWords.length}</span>
						<ChevronRightIcon class={ListBoxItemChevron} />
					</button>
				</div>
			</fieldset>

			<fieldset disabled={!editor.current} class={ListGroup}>
				<p class={ListGroupHeader}>Content labels</p>

				<div class={ListBox}>
					<CheckItem
						title="Enable adult content"
						description="While this is off, adult content is always hidden"
						value={!!editor.current?.adultContentEnabled}
						disabled={!editor.current}
						onChange={(next) => editor.update(setAdultContentEnabled(next))}
					/>

					{CONFIGURABLE_LABELS.map((def) => {
						const isLocked = () => isLabelLocked(def, editor.current);

						return (
							<LabelItem
								def={def}
								value={isLocked() ? PreferenceHide : toLabelPreference(editor.current?.labels[def.i])}
								disabled={!editor.current || isLocked()}
								onChange={(next) => editor.update(setLabelVisibility(def.i, toLabelVisibility(next)))}
							/>
						);
					})}
				</div>
			</fieldset>

			<fieldset disabled={!editor.current} class={ListGroup}>
				<p class={ListGroupHeader}>Labelers</p>

				<div class={ListBox}>
					<For each={getAccountLabelers(editor.current)}>
						{(did) => {
							const labeler = () => labelerDefinitions.get(did) ?? createUnknownLabeler(did);
							const profile = () => labeler().profile;

							return (
								<button
									onClick={() => router.to({ type: VIEW_LABELER_CONFIG, uid: uid, did: did })}
									class={ListBoxItemInteractive}
								>
									<img
										src={profile().avatar || DefaultLabelerAvatar}
										class="mt-1 h-8 w-8 shrink-0 self-start rounded-md"
									/>

									<div class="flex min-w-0 grow flex-col text-sm">
										<p class="overflow-hidden text-ellipsis whitespace-nowrap font-medium empty:hidden">
											{profile().displayName}
										</p>
										<p class="overflow-hidden text-ellipsis whitespace-nowrap text-de text-muted-fg">
											{'@' + profile().handle}
										</p>
										<p class="text-de text-muted-fg empty:hidden">
											{did === DEFAULT_MODERATION_LABELER
												? `Always applies`
												: labeler().deleted
													? `No longer available`
													: null}
										</p>
									</div>

									<ChevronRightIcon class="mt-2.5 shrink-0 self-start text-xl text-muted-fg" />
								</button>
							);
						}}
					</For>

					<button
						onClick={() => router.to({ type: VIEW_LABELER_POPULAR, uid: uid })}
						class={ListBoxItemInteractive}
					>
						<AddIcon class="w-8 shrink-0 text-lg text-muted-fg" />
						<span class="grow font-medium">Explore new labelers</span>
					</button>
				</div>

				<p class={ListGroupBlurb}>
					Labelers are services that aim to provide curated social experiences by annotating the content that
					you see on Bluesky.
				</p>
			</fieldset>

			<fieldset disabled={!editor.current} class={ListGroup}>
				<p class={ListGroupHeader}>Verification</p>

				<div class={ListBox}>
					<CheckItem
						title="Hide verification badges"
						description="Don't show a badge next to the names of verified accounts and trusted verifiers"
						value={!!editor.current?.hideVerificationBadges}
						disabled={!editor.current}
						onChange={(next) => editor.update(setHideVerificationBadges(next))}
					/>
				</div>
			</fieldset>
		</>
	);
};

export default AccountModerationSettings;
