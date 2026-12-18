// PROTOTYPE (throwaway, never merge): floating switcher for the type and density variants.
import { createSignal, onCleanup, onMount } from 'solid-js';

import './type-density.css';

const VARIANTS = [
	{ key: 'today', label: 'Today (system font, 14px body)' },
	{ key: '15', label: 'Inter 15 (Bluesky)' },
	{ key: '14', label: 'Inter 14' },
	{ key: '13', label: 'Inter 13 (compact)' },
] as const;

const STORAGE = 'prototype-type-density';

const apply = (key: string) => {
	const root = document.documentElement;
	if (key === 'today') {
		delete root.dataset.protoType;
	} else {
		root.dataset.protoType = key;
	}
	localStorage.setItem(STORAGE, key);
};

const measure = () => {
	const heights: number[] = [];
	const widths = new Set<number>();
	for (const el of document.querySelectorAll<HTMLElement>('.proto-post')) {
		const rect = el.getBoundingClientRect();
		if (rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight) {
			heights.push(rect.height);
			widths.add(Math.round(rect.width));
		}
	}
	if (heights.length === 0) {
		return 'no posts on screen';
	}
	heights.sort((a, b) => a - b);
	const median = heights[heights.length >> 1];
	const mean = heights.reduce((a, b) => a + b, 0) / heights.length;
	const perScreen = (innerHeight - 56) / mean;
	return `median post ${Math.round(median)}px · mean ${Math.round(mean)}px · ~${perScreen.toFixed(1)} posts per column screen · ${heights.length} posts sampled · column ${[...widths].join('/')}px`;
};

const TypeDensitySwitcher = () => {
	const initial = new URLSearchParams(location.search).get('type') ?? localStorage.getItem(STORAGE) ?? 'today';
	const [index, setIndex] = createSignal(Math.max(0, VARIANTS.findIndex((v) => v.key === initial)));
	const [stats, setStats] = createSignal('');

	const go = (delta: number) => {
		const next = (index() + delta + VARIANTS.length) % VARIANTS.length;
		setIndex(next);
		apply(VARIANTS[next].key);
		requestAnimationFrame(() => requestAnimationFrame(() => setStats(measure())));
	};

	onMount(() => {
		apply(VARIANTS[index()].key);
		const timer = setInterval(() => setStats(measure()), 1000);
		const onKey = (ev: KeyboardEvent) => {
			const t = ev.target as HTMLElement | null;
			if (!ev.altKey || t?.closest('input, textarea, [contenteditable]')) {
				return;
			}
			if (ev.key === 'ArrowLeft') {
				ev.preventDefault();
				go(-1);
			} else if (ev.key === 'ArrowRight') {
				ev.preventDefault();
				go(1);
			}
		};
		addEventListener('keydown', onKey);
		onCleanup(() => {
			clearInterval(timer);
			removeEventListener('keydown', onKey);
		});
	});

	return (
		<div
			style={{
				position: 'fixed',
				bottom: '12px',
				left: '50%',
				transform: 'translateX(-50%)',
				'z-index': 2147483647,
				background: '#f0f',
				color: '#000',
				'font-family': 'ui-monospace, monospace',
				'font-size': '12px',
				'border-radius': '999px',
				padding: '6px 14px',
				'box-shadow': '0 4px 16px rgb(0 0 0 / 0.4)',
				display: 'flex',
				'align-items': 'center',
				gap: '10px',
				'white-space': 'nowrap',
			}}
		>
			<button onClick={() => go(-1)} title="Previous (Alt+←)">
				◀
			</button>
			<b>
				{index() + 1}/{VARIANTS.length} {VARIANTS[index()].label}
			</b>
			<button onClick={() => go(1)} title="Next (Alt+→)">
				▶
			</button>
			<span style={{ opacity: 0.8 }}>{stats()}</span>
		</div>
	);
};

export default TypeDensitySwitcher;
