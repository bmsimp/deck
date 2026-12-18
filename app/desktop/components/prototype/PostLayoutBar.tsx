// PROTOTYPE (#130, branch prototype/130-post-layout): throwaway. Never merge.
//
// Decided 2026-12-17: every option's first value is Brian's pick (see #130).
// A panel of per-part options for the Bluesky-style post layout, plus the
// profile hover card host. Options are data attributes on <html>, saved in
// localStorage under `proto-post`.

import { For, Show, createEffect, createSignal, onCleanup, onMount } from 'solid-js';
import { Portal } from 'solid-js/web';

import { autoUpdate, computePosition, flip, offset, shift } from '@floating-ui/dom';
import type { Did } from '@atcute/lexicons';
import { createQuery } from '@mary/solid-query';

import { getProfile, getProfileKey } from '~/api/queries/get-profile';
import type { SignalizedProfile } from '~/api/stores/profiles';

import DefaultAvatar from '~/com/assets/default-user-avatar.svg?url';
import ProfileFollowButton from '~/com/components/ProfileFollowButton';
import { formatCount } from '~/com/components/items/prototype/proto-bits';

import { appDensity, setAppDensity } from '../../prototype/density';

type Opts = Record<string, string>;

const OPTIONS: { key: string; label: string; values: [string, string][] }[] = [
	{ key: 'dc', label: '#139 Compact candidate', values: [['a', 'A: 36px avatar, 12px sides'], ['b', 'B: 32px avatar, 10px sides']] },
	{ key: 'reason', label: 'Reason row', values: [['bsky', 'Bluesky (icon hangs by text)'], ['gutter', 'Deck (icon in avatar column)']] },
	{ key: 'time', label: 'Time', values: [['inline', 'Inline · 5m'], ['right', 'Right-aligned']] },
	{ key: 'actions', label: 'Action bar', values: [['bsky', 'Left group max 320px'], ['full', 'Left group fills']] },
	{ key: 'actioncolor', label: 'Action colour', values: [['500', 'Bluesky 500 (decided; counts miss 4.5:1)'], ['muted', 'Muted text (passes)']] },
	{ key: 'active', label: 'Liked/reposted colour', values: [['all', 'Icon and count'], ['icon', 'Icon only']] },
	{ key: 'reply', label: 'Reply icon', values: [['arrow', 'Reply arrow (decided)'], ['bubble', 'Speech bubble']] },
	{ key: 'stroke', label: 'Icon stroke', values: [['2', '2'], ['1.75', '1.75'], ['1.5', '1.5']] },
	{ key: 'thread', label: 'Thread line', values: [['soft', 'Bluesky (softer)'], ['divider', 'Divider colour']] },
	{ key: 'hover', label: 'Post hover fill', values: [['on', 'On'], ['off', 'Off']] },
	{ key: 'delay', label: 'Hover card delay', values: [['500', '500ms'], ['300', '300ms'], ['800', '800ms']] },
	{ key: 'motion', label: 'Motion', values: [['on', 'On'], ['off', 'Off (reduced motion)']] },
];

const KEY = 'proto-post';
const defaults: Opts = Object.fromEntries(OPTIONS.map((o) => [o.key, o.values[0][0]]));

const load = (): Opts & { open?: string } => {
	try {
		return { ...defaults, open: '1', ...JSON.parse(localStorage.getItem(KEY) || '{}') };
	} catch {
		return { ...defaults, open: '1' };
	}
};

const PostLayoutBar = () => {
	const [opts, setOpts] = createSignal(load());

	createEffect(() => {
		const o = opts();
		const root = document.documentElement;
		// Inter 15 is decided (#128); keep the type-density CSS on its "15" variant.
		root.dataset.protoType = '15';
		for (const { key } of OPTIONS) {
			root.setAttribute(`data-pl-${key}`, o[key]);
		}
		localStorage.setItem(KEY, JSON.stringify(o));
	});

	const set = (key: string, value: string) => setOpts({ ...opts(), [key]: value });

	return (
		<>
			<HoverCardHost delay={() => +opts().delay} />
			<div
				style={{
					position: 'fixed',
					left: '12px',
					bottom: '12px',
					'z-index': 2147483646,
					background: '#111',
					color: '#eee',
					'font-family': 'ui-monospace, monospace',
					'font-size': '11px',
					'border-radius': '10px',
					padding: '8px 10px',
					'box-shadow': '0 4px 16px rgb(0 0 0 / 0.4)',
					'max-width': '300px',
				}}
			>
				<button
					style={{ 'font-weight': 'bold', color: '#f0f' }}
					onClick={() => set('open', opts().open === '1' ? '0' : '1')}
				>
					#130/#139 post layout + density {opts().open === '1' ? '▾' : '▸'}
				</button>
				<Show when={opts().open === '1'}>
					<div style={{ display: 'grid', gap: '6px', 'margin-top': '6px' }}>
						<div>
							<div style={{ opacity: 0.7 }}>#139 App density (columns can override in their settings)</div>
							<div style={{ display: 'flex', gap: '4px' }}>
								<For each={['comfortable', 'compact'] as const}>
									{(value) => (
										<button
											onClick={() => setAppDensity(value)}
											style={{
												padding: '1px 6px',
												'border-radius': '6px',
												border: '1px solid #555',
												background: appDensity() === value ? '#f0f' : 'transparent',
												color: appDensity() === value ? '#000' : '#eee',
											}}
										>
											{value === 'comfortable' ? 'Comfortable' : 'Compact'}
										</button>
									)}
								</For>
							</div>
						</div>
						<For each={OPTIONS}>
							{(o) => (
								<div>
									<div style={{ opacity: 0.7 }}>{o.label}</div>
									<div style={{ display: 'flex', gap: '4px', 'flex-wrap': 'wrap' }}>
										<For each={o.values}>
											{([value, label]) => (
												<button
													onClick={() => set(o.key, value)}
													style={{
														padding: '1px 6px',
														'border-radius': '6px',
														border: '1px solid #555',
														background: opts()[o.key] === value ? '#f0f' : 'transparent',
														color: opts()[o.key] === value ? '#000' : '#eee',
													}}
												>
													{label}
												</button>
											)}
										</For>
									</div>
								</div>
							)}
						</For>
						<button
							style={{ 'text-decoration': 'underline', 'text-align': 'left', opacity: 0.7 }}
							onClick={() => setOpts({ ...defaults, open: '1' })}
						>
							reset to defaults
						</button>
					</div>
				</Show>
			</div>
		</>
	);
};

export default PostLayoutBar;

// ---- Profile hover card (decided in #133: desktop only, full card, column's account) ----

interface Target {
	el: HTMLElement;
	uid: Did;
	actor: Did;
}

const HoverCardHost = (props: { delay: () => number }) => {
	const [target, setTarget] = createSignal<Target | null>(null);
	let showTimer: number | undefined;
	let hideTimer: number | undefined;
	let pending: HTMLElement | null = null;

	const scheduleHide = () => {
		clearTimeout(hideTimer);
		hideTimer = setTimeout(() => setTarget(null), 200) as unknown as number;
	};

	onMount(() => {
		const over = (ev: MouseEvent) => {
			const node = ev.target as HTMLElement;
			if (node.closest?.('.pl-card')) {
				clearTimeout(hideTimer);
				return;
			}
			const el = node.closest?.<HTMLElement>('[data-hover-actor]');
			if (!el || el === pending) {
				return;
			}
			pending = el;
			clearTimeout(showTimer);
			showTimer = setTimeout(() => {
				clearTimeout(hideTimer);
				setTarget({ el, uid: el.dataset.hoverUid as Did, actor: el.dataset.hoverActor as Did });
			}, props.delay()) as unknown as number;
		};
		const out = (ev: MouseEvent) => {
			const from = (ev.target as HTMLElement).closest?.('[data-hover-actor], .pl-card');
			const to = (ev.relatedTarget as HTMLElement | null)?.closest?.('[data-hover-actor], .pl-card');
			if (from && from !== to) {
				if (from === pending) {
					pending = null;
					clearTimeout(showTimer);
				}
				if (target()) {
					scheduleHide();
				}
			}
		};
		const down = () => {
			clearTimeout(showTimer);
			pending = null;
		};
		document.addEventListener('mouseover', over);
		document.addEventListener('mouseout', out);
		document.addEventListener('mousedown', down, true);
		onCleanup(() => {
			document.removeEventListener('mouseover', over);
			document.removeEventListener('mouseout', out);
			document.removeEventListener('mousedown', down, true);
		});
	});

	return (
		<Show when={target()} keyed>
			{(t) => (
				<Portal>
					<HoverCard target={t} onClose={() => setTarget(null)} />
				</Portal>
			)}
		</Show>
	);
};

const HoverCard = (props: { target: Target; onClose: () => void }) => {
	let card!: HTMLDivElement;
	const t = props.target;

	const query = createQuery(() => ({
		queryKey: getProfileKey(t.uid, t.actor),
		queryFn: getProfile,
		staleTime: 30_000,
	}));

	onMount(() => {
		const cleanup = autoUpdate(t.el, card, () => {
			computePosition(t.el, card, {
				placement: 'bottom-start',
				middleware: [offset(6), flip(), shift({ padding: 8 })],
			}).then(({ x, y }) => {
				Object.assign(card.style, { left: `${x}px`, top: `${y}px` });
			});
		});
		onCleanup(cleanup);
	});

	const open = () => {
		props.onClose();
		t.el.click();
	};

	return (
		<div
			ref={card}
			class="pl-card fixed z-50 w-[300px] rounded-xl border border-divider bg-background p-4 text-primary shadow-menu"
			style={{ left: '0px', top: '0px' }}
		>
			<Show
				when={query.data}
				fallback={<div class="py-6 text-center text-de text-muted-fg">Loading…</div>}
			>
				{(profile) => <CardBody profile={profile()} open={open} />}
			</Show>
		</div>
	);
};

const CardBody = (props: { profile: SignalizedProfile; open: () => void }) => {
	const p = props.profile;
	const known = () => p.viewer.knownFollowers.value;

	return (
		<div class="flex flex-col gap-2">
			<div class="flex items-start justify-between gap-2">
				<button onClick={props.open} class="h-16 w-16 shrink-0 overflow-hidden rounded-full hover:opacity-80">
					<img src={p.avatar.value || DefaultAvatar} class="h-full w-full object-cover" />
				</button>
				<Show when={p.did !== p.uid}>
					<ProfileFollowButton profile={p} />
				</Show>
			</div>

			<button onClick={props.open} class="flex min-w-0 flex-col text-left">
				<span class="truncate text-[17px] font-bold leading-6 hover:underline">
					{p.displayName.value || p.handle.value}
				</span>
				<span class="truncate text-[15px] text-muted-fg">
					@{p.handle.value}
					<Show when={p.viewer.followedBy.value}>
						<span class="ml-1.5 rounded bg-muted px-1 py-0.5 text-[11px] font-medium text-muted-fg">
							Follows you
						</span>
					</Show>
				</span>
			</button>

			<div class="flex gap-3 text-[14px]">
				<span>
					<b class="font-semibold">{formatCount(p.followersCount.value) || '0'}</b>{' '}
					<span class="text-muted-fg">followers</span>
				</span>
				<span>
					<b class="font-semibold">{formatCount(p.followsCount.value) || '0'}</b>{' '}
					<span class="text-muted-fg">following</span>
				</span>
			</div>

			<Show when={p.description.value}>
				<p class="line-clamp-4 whitespace-pre-wrap break-words text-[14px] leading-[19px]">{p.description.value}</p>
			</Show>

			<Show when={p.did !== p.uid && known()}>
				{(k) => (
					<div class="flex items-center gap-2 text-[13px] text-muted-fg">
						<div class="flex shrink-0">
							<For each={k().followers.slice(0, 3)}>
								{(f, i) => (
									<img
										src={f.avatar || DefaultAvatar}
										class="h-5 w-5 rounded-full border-2 border-background object-cover"
										style={{ 'margin-left': i() ? '-6px' : '0' }}
									/>
								)}
							</For>
						</div>
						<span class="line-clamp-2">
							{(() => {
								const slice = k().followers.slice(0, 2);
								const count = k().count - slice.length;
								const names = slice.map((f) => f.displayName || f.handle);
								if (count > 0) {
									names.push(`${count} others you follow`);
								}
								return `Followed by ` + new Intl.ListFormat('en-US').format(names);
							})()}
						</span>
					</div>
				)}
			</Show>
		</div>
	);
};
