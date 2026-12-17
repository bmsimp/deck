import { Show } from 'solid-js';

import type { Did } from '@atcute/lexicons';

import type { InteractionSettings } from '~/api/interaction-settings';
import { setInteractionDefaults } from '~/api/preferences';

import { preferences } from '~/desktop/globals/settings';

import { ListGroupBlurb } from '~/com/primitives/list-box';

import InteractionSettingsFields from '~/com/components/InteractionSettingsFields';

import { resolveInteractionSettings } from '~/desktop/components/composer/utils/interaction';

import { PreferencesStatus, createPreferencesEditor } from './_preferences';

export interface AccountPostingSettingsProps {
	/** Expected to be static */
	uid: Did;
}

/** Who can interact with the account's new posts, kept on Bluesky. */
const AccountPostingSettings = (props: AccountPostingSettingsProps) => {
	const uid = props.uid;
	const editor = createPreferencesEditor(uid);

	/** What the composer starts out with */
	const settings = () => {
		return resolveInteractionSettings(
			{ reply: undefined, gate: undefined, quotesDisabled: undefined },
			editor.current?.interactionDefaults,
			preferences.ui.defaultReplyGate,
		);
	};

	const update = (changes: Partial<InteractionSettings>) => {
		editor.update(setInteractionDefaults({ ...settings(), ...changes }));
	};

	return (
		<Show when={editor.current}>
			<div class="flex flex-col gap-4">
				<InteractionSettingsFields
					gate={settings().gate}
					onGateChange={(next) => update({ gate: next })}
					quotesDisabled={settings().quotesDisabled}
					onQuotesDisabledChange={(next) => update({ quotesDisabled: next })}
				/>

				{editor.error !== undefined && <PreferencesStatus uid={uid} editor={editor} />}

				<p class={ListGroupBlurb}>
					{editor.current?.interactionDefaults
						? `These are the defaults for new posts from this account. They're saved to your Bluesky account, and won't affect existing posts.`
						: `This account has no defaults on Bluesky yet, so new posts use the ones from this device. Changing something here saves them to your account.`}
				</p>
			</div>
		</Show>
	);
};

export default AccountPostingSettings;
