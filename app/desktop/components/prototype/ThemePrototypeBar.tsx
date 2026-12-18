// PROTOTYPE (#129, branch prototype/129-themes): throwaway theme switcher. Never merge.
//
// Models the two-control picker Brian chose (mode System/Light/Dark, plus a
// "dark theme" of Dim or Dark), an accent picker, and a "current look" toggle
// that swaps back to the pre-Bluesky palette for side-by-side comparison.
// State lives in localStorage under `proto-theme` so it survives reloads.

import { For, createEffect, createSignal } from 'solid-js';

import { useMediaQuery } from '~/utils/media-query';

type Mode = 'system' | 'light' | 'dark';
type DarkTheme = 'dim' | 'dark';
type Lines = '100' | 'mix' | '200' | '300';
type Accent = 'blue' | 'classic' | 'violet' | 'green' | 'orange' | 'pink';

interface ProtoState {
	mode: Mode;
	darkTheme: DarkTheme;
	accent: Accent;
	lines: Lines;
	old: boolean;
	open: boolean;
}

const KEY = 'proto-theme';
const initial: ProtoState = { mode: 'system', darkTheme: 'dim', accent: 'blue', lines: '300', old: false, open: true };

const load = (): ProtoState => {
	try {
		return { ...initial, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
	} catch {
		return initial;
	}
};

const VARS = [
	'background',
	'background-dark',
	'primary',
	'muted-fg',
	'secondary',
	'muted',
	'input',
	'divider',
	'accent',
	'accent-dark',
	'link',
	'positive',
	'negative',
	'like',
];

const ACCENTS: { v: Accent; label: string; swatch: string }[] = [
	{ v: 'blue', label: 'Bluesky blue', swatch: '#006AFF' },
	{ v: 'classic', label: 'Classic blue', swatch: '#2563EB' },
	{ v: 'violet', label: 'Violet', swatch: '#7C3AED' },
	{ v: 'green', label: 'Green', swatch: '#059669' },
	{ v: 'orange', label: 'Orange', swatch: '#EA580C' },
	{ v: 'pink', label: 'Pink', swatch: '#DB2777' },
];

const ThemePrototypeBar = () => {
	const [state, setState] = createSignal(load());
	const [values, setValues] = createSignal<string[]>([]);
	const systemDark = useMediaQuery('(prefers-color-scheme: dark)');

	const update = (patch: Partial<ProtoState>) => {
		const next = { ...state(), ...patch };
		setState(next);
		localStorage.setItem(KEY, JSON.stringify(next));
	};

	const resolved = () => {
		const s = state();
		const isDark = s.mode === 'dark' || (s.mode === 'system' && systemDark());
		if (s.old) {
			return { isDark, theme: isDark ? 'old-dark' : 'old-light' };
		}
		return { isDark, theme: isDark ? s.darkTheme : 'light' };
	};

	createEffect(() => {
		const { isDark, theme } = resolved();
		const root = document.documentElement;
		root.classList.toggle('is-dark', isDark);
		root.dataset.theme = theme;
		root.dataset.accent = state().accent;
		root.dataset.lines = state().lines;

		const cs = getComputedStyle(root);
		setValues(VARS.map((v) => cs.getPropertyValue(`--${v}`).trim()));
	});

	const seg = (active: boolean) =>
		`rounded px-2 py-0.5 ${active ? 'bg-white text-black' : 'text-white/80 hover:bg-white/15'}`;

	return (
		<div
			style={{ "font-family": "ui-sans-serif, system-ui, sans-serif", "border-color": "#FDE047" }}
			class="fixed bottom-3 left-1/2 z-[9999] -translate-x-1/2 rounded-lg border-2 border-dashed bg-black/90 p-2 text-xs text-white shadow-2xl"
		>
			<div class="flex flex-wrap items-center gap-3">
				<span class="font-bold" style={{ color: "#FDE047" }}>PROTOTYPE #129</span>

				<div class="flex items-center gap-1">
					<span class="text-white/60">Mode</span>
					<For each={['system', 'light', 'dark'] as Mode[]}>
						{(m) => (
							<button class={seg(state().mode === m)} onClick={() => update({ mode: m })}>
								{m === 'system' ? 'System' : m === 'light' ? 'Light' : 'Dark'}
							</button>
						)}
					</For>
				</div>

				<div class="flex items-center gap-1">
					<span class="text-white/60">Dark theme</span>
					<For each={['dim', 'dark'] as DarkTheme[]}>
						{(d) => (
							<button class={seg(state().darkTheme === d)} onClick={() => update({ darkTheme: d })}>
								{d === 'dim' ? 'Dim' : 'Dark'}
							</button>
						)}
					</For>
				</div>

				<div class="flex items-center gap-1">
					<span class="text-white/60">Accent</span>
					<For each={ACCENTS}>
						{(a) => (
							<button
								title={a.label}
								onClick={() => update({ accent: a.v })}
								class={`h-5 w-5 rounded-full ${state().accent === a.v ? 'ring-2 ring-white ring-offset-1 ring-offset-black' : ''}`}
								style={{ background: a.swatch }}
							/>
						)}
					</For>
				</div>

				<div class="flex items-center gap-1">
					<span class="text-white/60">Light lines</span>
					<For each={[['100', 'Bluesky'], ['mix', '200 + light gutter'], ['200', '200'], ['300', '300']] as [Lines, string][]}>
						{([l, label]) => (
							<button class={seg(state().lines === l)} onClick={() => update({ lines: l })}>
								{label}
							</button>
						)}
					</For>
				</div>

				<label class="flex items-center gap-1">
					<input type="checkbox" checked={state().old} onChange={(ev) => update({ old: ev.target.checked })} />
					Current look
				</label>

				<button class="text-white/60 hover:text-white" onClick={() => update({ open: !state().open })}>
					{state().open ? 'Hide values' : 'Values'}
				</button>
			</div>

			{state().open && (
				<div class="mt-2 flex flex-wrap gap-x-3 gap-y-1 border-t border-white/20 pt-2 font-mono text-[10px]">
					<span style={{ color: "#FDE047" }}>theme={resolved().theme}</span>
					<For each={VARS}>
						{(v, i) => (
							<span class="flex items-center gap-1">
								<span
									class="inline-block h-3 w-3 rounded-sm border border-white/40"
									style={{ background: `rgb(${values()[i()]})` }}
								/>
								{v}
							</span>
						)}
					</For>
				</div>
			)}
		</div>
	);
};

export default ThemePrototypeBar;
