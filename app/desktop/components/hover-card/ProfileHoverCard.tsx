import { For, Show, createSignal, onCleanup, onMount } from 'solid-js';
import { Portal } from 'solid-js/web';

import { autoUpdate, computePosition, flip, offset, shift } from '@floating-ui/dom';
import { createQuery } from '@mary/solid-query';

import { getProfile, getProfileKey } from '~/api/queries/get-profile';
import type { SignalizedProfile } from '~/api/stores/profiles';

import { formatCount } from '~/utils/intl/number';
import { useMediaQuery } from '~/utils/media-query';

import ProfileAvatar from '~/com/components/ProfileAvatar';
import ProfileFollowButton from '~/com/components/ProfileFollowButton';
import { formatKnownFollowers } from '~/com/lib/known-followers';

import { createHoverIntent } from './hover-intent';
import { HOVER_TRIGGER, type HoverTrigger, openProfile, readHoverTrigger } from './triggers';

const CARD = '[data-hover-card]';

const isSameProfile = (a: HoverTrigger | null, b: HoverTrigger): a is HoverTrigger => {
	return a !== null && a.actor === b.actor && a.uid === b.uid;
};

/**
 * The profile hover card: one listener on the document watches for the mouse
 * resting on any profile trigger. Touch, pen and keyboard focus never open it.
 */
const ProfileHoverCardHost = () => {
	const [target, setTarget] = createSignal<HoverTrigger | null>(null);
	let pending: HoverTrigger | null = null;

	const intent = createHoverIntent<HoverTrigger>({
		openDelay: 500,
		closeDelay: 200,
		onChange: setTarget,
	});

	// The avatar and the name of one person are one trigger, so moving between
	// them neither restarts the delay nor closes the card.
	const resolve = (el: HTMLElement) => {
		const next = readHoverTrigger(el);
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
		const handlePointerOver = (ev: PointerEvent) => {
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
				pending = resolve(el);
				intent.enterTrigger(pending);
			}
		};

		const handlePointerOut = (ev: PointerEvent) => {
			if (ev.pointerType !== 'mouse') {
				return;
			}

			const node = ev.target as Element;
			const to = ev.relatedTarget as Element | null;

			if (node.closest(CARD)) {
				if (!to?.closest(CARD)) {
					intent.leaveCard();
				}
				return;
			}

			const from = node.closest<HTMLElement>(HOVER_TRIGGER);
			const into = to?.closest<HTMLElement>(HOVER_TRIGGER);

			if (!from || from === into) {
				return;
			}

			const left = resolve(from);
			if (into && resolve(into) === left) {
				return;
			}

			if (left === pending) {
				pending = null;
			}
			intent.leaveTrigger(left);
		};

		const handlePointerDown = (ev: PointerEvent) => {
			if (!(ev.target as Element).closest?.(CARD)) {
				pending = null;
				intent.press();
			}
		};

		const handleKeyDown = (ev: KeyboardEvent) => {
			if (ev.key === 'Escape') {
				pending = null;
				intent.close();
			}
		};

		document.addEventListener('pointerover', handlePointerOver);
		document.addEventListener('pointerout', handlePointerOut);
		document.addEventListener('pointerdown', handlePointerDown, true);
		document.addEventListener('keydown', handleKeyDown);

		onCleanup(() => {
			intent.close();
			document.removeEventListener('pointerover', handlePointerOver);
			document.removeEventListener('pointerout', handlePointerOut);
			document.removeEventListener('pointerdown', handlePointerDown, true);
			document.removeEventListener('keydown', handleKeyDown);
		});
	});

	return (
		<Show when={target()} keyed>
			{(trigger) => (
				<Portal>
					<ProfileHoverCard trigger={trigger} onClose={() => intent.close()} />
				</Portal>
			)}
		</Show>
	);
};

const ProfileHoverCard = (props: { trigger: HoverTrigger; onClose: () => void }) => {
	let card!: HTMLDivElement;
	const trigger = props.trigger;
	const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');

	const query = createQuery(() => ({
		queryKey: getProfileKey(trigger.uid, trigger.actor),
		queryFn: getProfile,
		staleTime: 30_000,
	}));

	onMount(() => {
		const stop = autoUpdate(trigger.el, card, () => {
			// The trigger went away, for example when its column closed. Closed
			// on the next tick, since this first runs before `stop` is set.
			if (!trigger.el.isConnected) {
				queueMicrotask(props.onClose);
				return;
			}

			computePosition(trigger.el, card, {
				strategy: 'fixed',
				placement: 'bottom-start',
				middleware: [offset(6), flip(), shift({ padding: 8 })],
			}).then(({ x, y }) => {
				Object.assign(card.style, { left: `${x}px`, top: `${y}px` });
			});
		});
		onCleanup(stop);

		if (!reducedMotion()) {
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
		openProfile(trigger.opener, trigger.actor);
	};

	// Sizes in rem, so the card follows the app's font size rather than a column's.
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
	const profile = props.profile;
	const isSelf = profile.did === profile.uid;
	const name = () => profile.displayName.value || profile.handle.value;

	return (
		<div class="flex flex-col gap-2">
			<div class="flex items-start justify-between gap-2">
				<button
					onClick={props.open}
					aria-label={`Open ${name()}'s profile`}
					class="h-16 w-16 shrink-0 overflow-hidden rounded-full hover:opacity-80"
				>
					<ProfileAvatar
						uid={profile.uid}
						did={profile.did}
						src={profile.avatar.value}
						labels={profile.labels.value}
						class="h-full w-full object-cover"
					/>
				</button>

				<Show when={!isSelf}>
					<ProfileFollowButton profile={profile} />
				</Show>
			</div>

			<button onClick={props.open} class="flex min-w-0 flex-col text-left">
				<bdi class="w-full truncate text-[1.0625rem] font-bold leading-6 hover:underline">{name()}</bdi>
				<span class="flex w-full min-w-0 items-center gap-1.5 text-[0.9375rem] text-muted-fg">
					<span class="truncate">@{profile.handle.value}</span>
					<Show when={!isSelf && profile.viewer.followedBy.value}>
						<span class="shrink-0 rounded bg-muted px-1 py-0.5 text-[0.6875rem] font-medium leading-none">
							Follows you
						</span>
					</Show>
				</span>
			</button>

			<div class="flex gap-3 text-sm">
				<span>
					<b class="font-semibold">{formatCount(profile.followersCount.value) || '0'}</b>{' '}
					<span class="text-muted-fg">{profile.followersCount.value === 1 ? 'follower' : 'followers'}</span>
				</span>
				<span>
					<b class="font-semibold">{formatCount(profile.followsCount.value) || '0'}</b>{' '}
					<span class="text-muted-fg">following</span>
				</span>
			</div>

			<Show when={profile.description.value}>
				<p class="line-clamp-4 whitespace-pre-wrap break-words text-sm leading-[1.1875rem]">
					{profile.description.value}
				</p>
			</Show>

			<Show when={!isSelf && profile.viewer.knownFollowers.value}>
				{(known) => (
					<Show when={formatKnownFollowers(known())}>
						{(text) => (
							<div class="flex items-center gap-2 text-de text-muted-fg">
								<div class="flex shrink-0">
									<For each={known().followers.slice(0, 3)}>
										{(follower, index) => (
											<div
												class="h-5 w-5 shrink-0 overflow-hidden rounded-full border-2 border-background bg-muted-fg"
												style={{ 'margin-left': index() ? '-6px' : '0', 'z-index': 3 - index() }}
											>
												<ProfileAvatar
													uid={profile.uid}
													did={follower.did}
													src={follower.avatar}
													labels={follower.labels}
													class="h-full w-full object-cover"
												/>
											</div>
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

export default ProfileHoverCardHost;
