import { Match, Switch, createSignal } from 'solid-js';

import type { Did } from '@atcute/lexicons';

import { retryAccountModeration } from '~/api/globals/moderation';
import { accountPreferences } from '~/api/globals/preferences';
import type { AccountPreferences, PreferencesEdit } from '~/api/preferences';
import { formatQueryError } from '~/api/utils/misc';

import { Button } from '~/com/primitives/button';

import CircularProgress from '~/com/components/CircularProgress';

export interface PreferencesEditor {
	/** `undefined` while they couldn't be read, nothing can be changed then. Reactive. */
	readonly current: AccountPreferences | undefined;
	/** Why the last change wasn't saved. Reactive. */
	readonly error: unknown;
	update: (edit: PreferencesEdit) => void;
}

/** Changes show right away, and are undone if they can't be saved to the account. */
export const createPreferencesEditor = (uid: Did): PreferencesEditor => {
	const [error, setError] = createSignal<unknown>();

	return {
		get current() {
			return accountPreferences.get(uid);
		},
		get error() {
			return error();
		},
		update: (edit) => {
			setError(undefined);
			accountPreferences.update(uid, edit).catch((err) => setError(() => err));
		},
	};
};

export interface PreferencesStatusProps {
	/** Expected to be static */
	uid: Did;
	editor: PreferencesEditor;
}

/** Explains why the preferences can't be changed, or why a change went away again. */
export const PreferencesStatus = (props: PreferencesStatusProps) => {
	const uid = props.uid;
	const [retrying, setRetrying] = createSignal(false);

	return (
		<Switch>
			<Match when={props.editor.error}>
				{(err) => (
					<p role="alert" class="text-de text-red-600 dark:text-red-400">
						Your change wasn't saved: {formatQueryError(err())}
					</p>
				)}
			</Match>

			<Match when={!props.editor.current && accountPreferences.getError(uid)}>
				{(err) => (
					<div role="alert" class="flex items-center justify-between gap-4">
						<p class="text-de text-red-600 dark:text-red-400">
							This account's preferences couldn't be read: {formatQueryError(err())}
						</p>
						<button
							disabled={retrying()}
							onClick={() => {
								setRetrying(true);
								retryAccountModeration(uid).finally(() => setRetrying(false));
							}}
							class={/* @once */ Button({ variant: 'outline', size: 'xs' })}
						>
							Retry
						</button>
					</div>
				)}
			</Match>

			<Match when={!props.editor.current}>
				<div class="grid place-items-center">
					<CircularProgress />
				</div>
			</Match>
		</Switch>
	);
};
