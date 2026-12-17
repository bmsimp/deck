import { type JSX, Match, Switch, createEffect, createSignal, onCleanup } from 'solid-js';

import { renderPeopleCount } from '~/api/display';
import { getAccountHandle } from '~/api/globals/agent';
import { type FollowableStarterPack, createStarterPackFollower } from '~/api/mutations/follow-starter-pack';
import type { StarterPackSummary } from '~/api/queries/get-starter-pack';
import type { SignalizedProfile } from '~/api/stores/profiles';
import { formatQueryError } from '~/api/utils/misc';

import { useModalState } from '../../globals/modals';
import { Button } from '../../primitives/button';
import { DialogActions, DialogBody, DialogHeader, DialogRoot, DialogTitle } from '../../primitives/dialog';
import CircularProgress from '../CircularProgress';

import DialogOverlay from './DialogOverlay';

export interface FollowStarterPackDialogProps {
	/** Expected to be static */
	pack: StarterPackSummary & FollowableStarterPack;
}

type State =
	| { type: 'loading' }
	| { type: 'load-error'; error: unknown }
	| { type: 'confirm'; people: SignalizedProfile[] }
	| { type: 'following'; followed: number; total: number }
	| { type: 'follow-error'; followed: number; total: number; error: unknown }
	| { type: 'done'; followed: number };

const FollowStarterPackDialog = (props: FollowStarterPackDialogProps) => {
	const { close, disableBackdropClose } = useModalState();

	const pack = props.pack;
	const uid = pack.uid;

	const controller = new AbortController();
	const follower = createStarterPackFollower(uid, pack);

	const [state, setState] = createSignal<State>({ type: 'loading' });

	const stateOf = <T extends State['type']>(type: T) => {
		const $state = state();
		return $state.type === type ? ($state as Extract<State, { type: T }>) : undefined;
	};

	const load = async () => {
		setState({ type: 'loading' });

		try {
			setState({ type: 'confirm', people: await follower.load(controller.signal) });
		} catch (error) {
			if (!controller.signal.aborted) {
				console.error(error);
				setState({ type: 'load-error', error });
			}
		}
	};

	const follow = async (people: SignalizedProfile[]) => {
		const total = people.length;
		let followed = 0;

		setState({ type: 'following', followed, total });

		try {
			const count = await follower.follow(people, (count) => {
				followed = count;
				setState({ type: 'following', followed, total });
			});

			setState({ type: 'done', followed: count });
		} catch (error) {
			console.error(error);
			setState({ type: 'follow-error', followed, total, error });
		}
	};

	createEffect(() => {
		disableBackdropClose.value = state().type === 'following';
	});

	onCleanup(() => controller.abort());
	load();

	const renderActions = (dismiss: string, action?: JSX.Element) => (
		<div class={/* @once */ DialogActions()}>
			<button onClick={close} class={/* @once */ Button({ variant: action ? 'ghost' : 'primary' })}>
				{dismiss}
			</button>
			{action}
		</div>
	);

	const renderRetry = () => (
		<button onClick={load} class={/* @once */ Button({ variant: 'primary' })}>
			Try again
		</button>
	);

	const renderError = (error: unknown) => (
		<p role="alert" class="text-sm text-red-600 dark:text-red-400">
			That didn't work: {formatQueryError(error)}
		</p>
	);

	return (
		<DialogOverlay>
			<div class={/* @once */ DialogRoot({ size: 'sm' })}>
				<div class={/* @once */ DialogHeader()}>
					<h1 class={/* @once */ DialogTitle()}>Follow all</h1>
				</div>

				<Switch>
					<Match when={stateOf('loading')}>
						<div class={/* @once */ DialogBody({ class: 'flex flex-col items-center gap-4 pb-6' })}>
							<CircularProgress />
							<p class="text-sm text-muted-fg">Checking who's in {pack.name}</p>
						</div>
					</Match>

					<Match when={stateOf('load-error')} keyed>
						{({ error }) => [
							<div class={/* @once */ DialogBody()}>{renderError(error)}</div>,
							renderActions('Cancel', renderRetry()),
						]}
					</Match>

					<Match when={stateOf('confirm')} keyed>
						{({ people }) => {
							if (people.length === 0) {
								return [
									<div class={/* @once */ DialogBody()}>
										<p class="text-sm">
											There's nobody left to follow in <b>{pack.name}</b>.
										</p>
									</div>,
									renderActions('Close'),
								];
							}

							return [
								<div class={/* @once */ DialogBody({ class: 'flex flex-col gap-4' })}>
									<p class="break-words text-sm">
										<b>@{getAccountHandle(uid) ?? uid}</b> will follow{' '}
										<b>{renderPeopleCount(people.length)}</b> from <b>{pack.name}</b>.
									</p>
									<p class="text-sm text-muted-fg">
										This leaves out anyone the account already follows, mutes or blocks, and anyone who blocks
										it.
									</p>
								</div>,
								renderActions(
									'Cancel',
									<button
										onClick={() => follow(people)}
										class={/* @once */ Button({ variant: 'primary' })}
									>{`Follow ${renderPeopleCount(people.length)}`}</button>,
								),
							];
						}}
					</Match>

					<Match when={stateOf('following')}>
						{(progress) => (
							<div class={/* @once */ DialogBody({ class: 'flex flex-col gap-4 pb-6' })}>
								<div
									role="progressbar"
									aria-label="People followed"
									aria-valuemax={progress().total}
									aria-valuenow={progress().followed}
									class="h-1 w-full overflow-hidden rounded bg-muted"
								>
									<div
										class="h-full bg-accent"
										style={{ width: `${(progress().followed / progress().total) * 100}%` }}
									></div>
								</div>

								<p class="text-sm text-muted-fg">
									{`Followed ${progress().followed} of ${renderPeopleCount(progress().total)}`}
								</p>
							</div>
						)}
					</Match>

					<Match when={stateOf('follow-error')} keyed>
						{({ followed, total, error }) => [
							<div class={/* @once */ DialogBody({ class: 'flex flex-col gap-4' })}>
								<p class="text-sm">{`Followed ${followed} of ${renderPeopleCount(total)}.`}</p>
								{renderError(error)}
							</div>,
							renderActions('Close', renderRetry()),
						]}
					</Match>

					<Match when={stateOf('done')} keyed>
						{({ followed }) => [
							<div class={/* @once */ DialogBody()}>
								<p class="text-sm">{`Followed ${renderPeopleCount(followed)}.`}</p>
							</div>,
							renderActions('Close'),
						]}
					</Match>
				</Switch>
			</div>
		</DialogOverlay>
	);
};

export default FollowStarterPackDialog;
