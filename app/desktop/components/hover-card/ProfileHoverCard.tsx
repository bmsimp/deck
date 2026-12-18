import { For, Show, createSignal, onCleanup, onMount } from 'solid-js';
import { Portal } from 'solid-js/web';

import { autoUpdate, computePosition, flip, offset, shift } from '@floating-ui/dom';
import type { Did } from '@atcute/lexicons';
import { createQuery } from '@mary/solid-query';

import { getProfile, getProfileKey } from '~/api/queries/get-profile';
import type { SignalizedProfile } from '~/api/stores/profiles';

import { formatCount } from '~/utils/intl/number';

import DefaultAvatar from '~/com/assets/default-user-avatar.svg?url';
import ProfileFollowButton from '~/com/components/ProfileFollowButton';

import { createHoverIntent } from './hover-intent';
import { formatKnownFollowers } from './known-followers';
import { openProfile } from './profile-openers';

/** Marks an element as opening a profile hover card. */
export const HOVER_TRIGGER = '[data-hover-actor]';
const CARD = '[data-hover-card]';

interface Target {
	el: HTMLElement;
	/** Profile shown */
	actor: Did;
	/** The column's account, which loads the profile and follows as itself */
	uid: Did;
	/** Opener of the column the trigger is in */
	opener: string;
}

/**
 * Data attributes that make an element open a profile hover card for `actor`,
 * seen by `uid` and opened through the column's opener `opener`.
 */
export const profileHoverAttrs = (actor: Did, uid: Did, opener: string) => ({
	'data-hover-actor': actor,
	'data-hover-uid': uid,
	'data-hover-opener': opener,
});

const readTarget = (el: HTMLElement): Target => {
	const data = el.dataset;
	return { el, actor: data.hoverActor as Did, uid: data.hoverUid as Did, opener: data.hoverOpener! };
};

const isSameProfile = (a: Target | null, b: Target): a is Target => {
	return a !== null && a.actor === b.actor && a.uid === b.uid;
};

/**
 * The profile hover card: one listener on the document watches for the mouse
 * resting on any profile trigger. Touch and pen never open it.
 */
const ProfileHoverCardHost = () => {
	const [target, setTarget] = createSignal<Target | null>(null);
	let pending: Target | null = null;

	const intent = createHoverIntent<Target>({
		openDelay: 500,
		closeDelay: 200,
		onChange: setTarget,
	});

	// Moving between the avatar and the name of the same person is one trigger,
	// so the card doesn't close and reopen.
	const resolve = (el: HTMLElement) => {
		const next = readTarget(el);
		const current = target();

		if (isSameProfile(current, next)) {
			return current;
		}
		if (isSameProfile(pending, next)) {
			return pending;
		}

		return next;
	};

	onMount(() => {
		const over = (ev: PointerEvent) => {
			if (ev.pointerType !== 'mouse') {
				return;
			}

			const node = ev.target as Element;

			if (node.closest(CARD)) {
				intent.enterCard();
				return;
			}

			const el = node.closest<HTMLElement>(HOVER_TRIGGER);
			if (el) {
				const next = resolve(el);
				pending = next;
				intent.enterTrigger(next);
			}
		};

		const out = (ev: PointerEvent) => {
			if (ev.pointerType !== 'mouse') {
				return;
			}

			const node = ev.target as Element;
			const to = ev.relatedTarget as Element | null;

			const fromCard = node.closest(CARD);
			if (fromCard) {
				if (!to?.closest(CARD)) {
					intent.leaveCard();
				}
				return;
			}

			const from = node.closest<HTMLElement>(HOVER_TRIGGER);
			if (from && from !== to?.closest(HOVER_TRIGGER)) {
				const left = resolve(from);
				if (left === pending) {
					pending = null;
				}
				intent.leaveTrigger(left);
			}
		};

		const down = (ev: PointerEvent) => {
			if (!(ev.target as Element).closest?.(CARD)) {
				pending = null;
				intent.press();
			}
		};

		const key = (ev: KeyboardEvent) => {
			if (ev.key === 'Escape') {
				pending = null;
				intent.close();
			}
		};

		document.addEventListener('pointerover', over);
		document.addEventListener('pointerout', out);
		document.addEventListener('pointerdown', down, true);
		document.addEventListener('keydown', key);

		onCleanup(() => {
			intent.close();
			document.removeEventListener('pointerover', over);
			document.removeEventListener('pointerout', out);
			document.removeEventListener('pointerdown', down, true);
			document.removeEventListener('keydown', key);
		});
	});

	return (
		<Show when={target()} keyed>
			{(t) => (
				<Portal>
					<ProfileHoverCard target={t} onClose={() => intent.close()} />
				</Portal>
			)}
		</Show>
	);
};

export default ProfileHoverCardHost;

const ProfileHoverCard = (props: { target: Target; onClose: () => void }) => {
	let card!: HTMLDivElement;
	const t = props.target;

	const query = createQuery(() => ({
		queryKey: getProfileKey(t.uid, t.actor),
		queryFn: getProfile,
		staleTime: 30_000,
	}));

	onMount(() => {
		const cleanup = autoUpdate(t.el, card, () => {
			// The trigger went away, for example when its column closed.
			if (!t.el.isConnected) {
				props.onClose();
				return;
			}

			computePosition(t.el, card, {
				strategy: 'fixed',
				placement: 'bottom-start',
				middleware: [offset(6), flip(), shift({ padding: 8 })],
			}).then(({ x, y }) => {
				Object.assign(card.style, { left: `${x}px`, top: `${y}px` });
			});
		});
		onCleanup(cleanup);

		if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
			card.animate(
				[
					{ opacity: 0, transform: 'translateY(4px)' },
					{ opacity: 1, transform: 'none' },
				],
				{ duration: 140, easing: 'ease-out' },
			);
		}
	});

	const open = () => {
		props.onClose();
		openProfile(t.opener, t.actor);
	};

	return (
		<div
			ref={card}
			data-hover-card
			class="fixed z-50 w-[300px] rounded-xl border border-divider bg-background p-4 text-primary shadow-menu"
			style={{ left: '0px', top: '0px' }}
		>
			<Show
				when={query.data}
				fallback={
					<div class="py-6 text-center text-de text-muted-fg">
						{query.isError ? `Couldn't load this profile` : `Loading…`}
					</div>
				}
			>
				{(profile) => <CardBody profile={profile()} open={open} />}
			</Show>
		</div>
	);
};

const CardBody = (props: { profile: SignalizedProfile; open: () => void }) => {
	const p = props.profile;
	const isSelf = p.did === p.uid;

	return (
		<div class="flex flex-col gap-2">
			<div class="flex items-start justify-between gap-2">
				<button
					onClick={props.open}
					aria-label={`Open profile`}
					class="h-16 w-16 shrink-0 overflow-hidden rounded-full hover:opacity-80"
				>
					<img src={p.avatar.value || DefaultAvatar} class="h-full w-full object-cover" />
				</button>

				<Show when={!isSelf}>
					<ProfileFollowButton profile={p} />
				</Show>
			</div>

			<button onClick={props.open} class="flex min-w-0 flex-col text-left">
				<bdi class="w-full truncate text-[17px] font-bold leading-6 hover:underline">
					{p.displayName.value || p.handle.value}
				</bdi>
				<span class="flex w-full min-w-0 items-center gap-1.5 text-[15px] text-muted-fg">
					<span class="truncate">@{p.handle.value}</span>
					<Show when={!isSelf && p.viewer.followedBy.value}>
						<span class="shrink-0 rounded bg-muted px-1 py-0.5 text-[11px] font-medium leading-none">
							Follows you
						</span>
					</Show>
				</span>
			</button>

			<div class="flex gap-3 text-[14px]">
				<span>
					<b class="font-semibold">{formatCount(p.followersCount.value) || '0'}</b>{' '}
					<span class="text-muted-fg">{p.followersCount.value === 1 ? 'follower' : 'followers'}</span>
				</span>
				<span>
					<b class="font-semibold">{formatCount(p.followsCount.value) || '0'}</b>{' '}
					<span class="text-muted-fg">following</span>
				</span>
			</div>

			<Show when={p.description.value}>
				<p class="line-clamp-4 whitespace-pre-wrap break-words text-[14px] leading-[19px]">{p.description.value}</p>
			</Show>

			<Show when={!isSelf && p.viewer.knownFollowers.value}>
				{(known) => (
					<Show when={formatKnownFollowers(known())}>
						{(text) => (
							<div class="flex items-center gap-2 text-[13px] text-muted-fg">
								<div class="flex shrink-0">
									<For each={known().followers.slice(0, 3)}>
										{(f, i) => (
											<img
												src={f.avatar || DefaultAvatar}
												class="h-5 w-5 rounded-full border-2 border-background object-cover"
												style={{ 'margin-left': i() ? '-6px' : '0' }}
											/>
										)}
									</For>
								</div>
								<span class="line-clamp-2">{text()}</span>
							</div>
						)}
					</Show>
				)}
			</Show>
		</div>
	);
};
