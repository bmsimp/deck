import { For, Match, Show, Switch, createEffect, createMemo, createSignal } from 'solid-js';

import type { Did } from '@atcute/lexicons';

import { getAccountHandle, multiagent } from '~/api/globals/agent';
import { getAccountModerationStatus, labelerDefinitions } from '~/api/globals/moderation';
import { accountPreferences } from '~/api/globals/preferences';
import {
	MAX_LABELERS,
	getAccountLabelers,
	getMissingLabelers,
	isLabelerLimitReached,
} from '~/api/moderation/options';
import type { ModerationStatus } from '~/api/moderation/status';
import { addLabeler } from '~/api/preferences';
import { formatQueryError } from '~/api/utils/misc';

import { sequal } from '~/utils/dequal';

import { Button } from '~/com/primitives/button';

import { resetAccountQueries } from '../globals/query';
import { preferences } from '../globals/settings';

import RetryModerationButton from './RetryModerationButton';

const Notice = `flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-divider px-4 py-2 text-sm`;

/** What the user should know about how content looks to their accounts. */
const AccountNotices = () => {
	// Accounts are objects that get replaced on sign-in, their DIDs stay the same
	const dids = createMemo(() => multiagent.accounts.map((acc) => acc.did));

	return (
		<div class="shrink-0 bg-background empty:hidden">
			<For each={dids()}>
				{(did) => (
					<>
						<StatusNotice did={did} />
						<LabelerNotice did={did} />
					</>
				)}
			</For>
		</div>
	);
};

export default AccountNotices;

const StatusNotice = ({ did }: { did: Did }) => {
	const status = createMemo(() => getAccountModerationStatus(did));
	const labelers = createMemo(() => getAccountLabelers(accountPreferences.get(did)), undefined, {
		equals: sequal,
	});

	// The server only sends labels from labelers that we asked for, and posts that
	// the defaults hide aren't kept around. So what's on screen has to be loaded
	// again after adding a labeler, or once we know more than we did before.
	createEffect((prev: { status: ModerationStatus; labelers: Did[] } | undefined) => {
		const current = status();

		if (current === 'loading' || current === 'signed-out') {
			return prev;
		}

		const next = { status: current, labelers: labelers() };

		if (
			prev &&
			((prev.status !== 'ready' && prev.status !== next.status) ||
				next.labelers.some((labeler) => !prev.labelers.includes(labeler)))
		) {
			resetAccountQueries(did);
		}

		return next;
	}, undefined);

	return (
		<Show when={status() === 'defaults' || status() === 'incomplete'}>
			<div role="status" class={Notice}>
				<p class="min-w-0 grow basis-60">
					<Switch>
						<Match when={status() === 'defaults'}>
							The preferences of @{getAccountHandle(did)} couldn't be read from Bluesky. Its muted words and
							label settings aren't applied yet, and its columns use Bluesky's defaults.
						</Match>
						<Match when={status() === 'incomplete'}>
							Some labelers of @{getAccountHandle(did)} couldn't be read, so their labels aren't applied yet.
						</Match>
					</Switch>
				</p>

				<RetryModerationButton did={did} />
			</div>
		</Show>
	);
};

/** Labelers used to be shared by all accounts, now each of them has its own. */
const LabelerNotice = ({ did }: { did: Did }) => {
	const moderation = preferences.moderation;

	const [error, setError] = createSignal<unknown>();
	const [saving, setSaving] = createSignal(0);

	const isSeen = () => !!moderation.labelerNoticeSeen?.includes(did);

	const missing = createMemo(() => {
		const prefs = accountPreferences.get(did);
		return prefs && !isSeen() ? getMissingLabelers(moderation.services, prefs) : undefined;
	});

	const markSeen = () => {
		moderation.labelerNoticeSeen = [...(moderation.labelerNoticeSeen ?? []), did];
	};

	const handleAdd = async (labeler: Did) => {
		setError(undefined);
		setSaving((count) => count + 1);

		try {
			await accountPreferences.update(did, addLabeler(labeler));
		} catch (err) {
			setError(() => err);
		} finally {
			setSaving((count) => count - 1);
		}
	};

	// Removing a labeler later on shouldn't bring this up. Ones that are still
	// being saved may yet turn out to be missing.
	createEffect(() => {
		if (missing()?.length === 0 && saving() === 0) {
			markSeen();
		}
	});

	return (
		<Show when={missing()?.length}>
			<div role="status" class={Notice}>
				<div class="min-w-0 grow basis-60">
					<p>
						Labelers now come from each Bluesky account. @{getAccountHandle(did)} doesn't have these that you
						used here before:
					</p>

					<ul class="mt-2 flex flex-wrap gap-2">
						<For each={missing()}>
							{(labeler) => (
								<li class="flex items-center gap-2 rounded-md border border-divider py-1 pl-3 pr-1">
									<span>
										{(() => {
											const profile = (labelerDefinitions.get(labeler.did) ?? labeler).profile;
											return profile.displayName || `@${profile.handle}`;
										})()}
									</span>

									<button
										disabled={isLabelerLimitReached(accountPreferences.get(did))}
										title={
											isLabelerLimitReached(accountPreferences.get(did))
												? `This account already has ${MAX_LABELERS} labelers`
												: `Add to @${getAccountHandle(did)}`
										}
										onClick={() => handleAdd(labeler.did)}
										class={/* @once */ Button({ variant: 'outline', size: 'xs' })}
									>
										Add
									</button>
								</li>
							)}
						</For>
					</ul>

					<Show when={error()}>
						{(err) => (
							<p role="alert" class="mt-2 text-de text-red-600 dark:text-red-400">
								The labeler wasn't added: {formatQueryError(err())}
							</p>
						)}
					</Show>
				</div>

				<button onClick={markSeen} class={/* @once */ Button({ variant: 'outline', size: 'xs' })}>
					Dismiss
				</button>
			</div>
		</Show>
	);
};
