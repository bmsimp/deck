// PROTOTYPE (throwaway, never merge): record embed variants, map #126 ticket #132.
import { createSignal } from 'solid-js';

export const RECORD_VARIANTS = [
	{ key: 'A', label: 'Today' },
	{ key: 'B', label: 'Bluesky' },
	{ key: 'C', label: 'Compact (side thumbnail, one-row cards)' },
	{ key: 'D', label: 'Adaptive (C under 280px, B above)' },
] as const;

export type RecordVariant = (typeof RECORD_VARIANTS)[number]['key'];

const STORAGE = 'prototype-record-variant';

const initial = (): RecordVariant => {
	const v = new URLSearchParams(location.search).get('rvariant') ?? localStorage.getItem(STORAGE) ?? 'D';
	return RECORD_VARIANTS.some((x) => x.key === v) ? (v as RecordVariant) : 'D';
};

const [recordVariant, _set] = createSignal<RecordVariant>(initial());

export { recordVariant };

export const setRecordVariant = (v: RecordVariant) => {
	_set(v);
	localStorage.setItem(STORAGE, v);
	document.documentElement.dataset.protoRecord = v;

	const url = new URL(location.href);
	url.searchParams.set('rvariant', v);
	history.replaceState(history.state, '', url);
};

document.documentElement.dataset.protoRecord = recordVariant();

// Nested quote line ("Quoting @handle"): every width, never, or only in the compact layout
export const NESTED_MODES = ['all', 'never', 'narrow'] as const;
export type NestedMode = (typeof NESTED_MODES)[number];
const n0 = new URLSearchParams(location.search).get('nested') as NestedMode | null;
const [nestedMode, _setNested] = createSignal<NestedMode>(n0 && NESTED_MODES.includes(n0) ? n0 : 'all');
export { nestedMode };
export const setNestedMode = (m: NestedMode) => {
	_setNested(m);
	const url = new URL(location.href);
	url.searchParams.set('nested', m);
	history.replaceState(history.state, '', url);
};
