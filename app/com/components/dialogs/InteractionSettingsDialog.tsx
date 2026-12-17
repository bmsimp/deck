import { Match, Switch, createSignal } from 'solid-js';

import { createQuery } from '@mary/solid-query';

import type { InteractionSettings } from '~/api/interaction-settings';
import {
	canLimitReplies,
	getInteractionSettings,
	updateInteractionSettings,
} from '~/api/mutations/update-gates';
import type { SignalizedPost } from '~/api/stores/posts';
import { formatQueryError } from '~/api/utils/misc';

import { Button } from '../../primitives/button';
import CircularProgress from '../CircularProgress';
import InteractionSettingsFields from '../InteractionSettingsFields';

import AsyncConfirmDialog from './AsyncConfirmDialog';

export interface InteractionSettingsDialogProps {
	/** Expected to be static, has to be by the account that loaded it */
	post: SignalizedPost;
}

const InteractionSettingsDialog = (props: InteractionSettingsDialogProps) => {
	const post = props.post;

	const [changes, setChanges] = createSignal<Partial<InteractionSettings>>({});

	const saved = createQuery(() => ({
		queryKey: ['getInteractionSettings', post.uid, post.uri],
		queryFn: () => getInteractionSettings(post),
		// Always start from what's on the server
		gcTime: 0,
		refetchOnWindowFocus: false,
	}));

	const settings = (): InteractionSettings | undefined => saved.data && { ...saved.data, ...changes() };

	return (
		<AsyncConfirmDialog
			title="Interaction settings"
			confirmation="Save"
			disabled={!saved.data}
			onConfirm={() => updateInteractionSettings(post, settings()!)}
		>
			<Switch>
				<Match when={settings()}>
					{(settings) => (
						<>
							{!canLimitReplies(post) && (
								<p class="text-sm text-muted-fg">Who can reply is up to the author of this thread.</p>
							)}

							<InteractionSettingsFields
								gate={settings().gate}
								onGateChange={
									canLimitReplies(post) ? (next) => setChanges({ ...changes(), gate: next }) : undefined
								}
								quotesDisabled={settings().quotesDisabled}
								onQuotesDisabledChange={(next) => setChanges({ ...changes(), quotesDisabled: next })}
							/>
						</>
					)}
				</Match>

				<Match when={saved.error}>
					{(err) => (
						<div role="alert" class="flex flex-col items-start gap-3 text-sm">
							<p class="text-red-600 dark:text-red-400">
								The current settings couldn't be read: {formatQueryError(err())}
							</p>
							<button
								onClick={() => saved.refetch()}
								class={/* @once */ Button({ variant: 'outline', size: 'xs' })}
							>
								Try again
							</button>
						</div>
					)}
				</Match>

				<Match when>
					<div class="grid place-items-center">
						<CircularProgress />
					</div>
				</Match>
			</Switch>
		</AsyncConfirmDialog>
	);
};

export default InteractionSettingsDialog;
