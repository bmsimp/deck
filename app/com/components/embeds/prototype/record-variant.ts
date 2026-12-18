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
	const v = new URLSearchParams(location.search).get('rvariant') ?? localStorage.getItem(STORAGE) ?? 'B';
	return RECORD_VARIANTS.some((x) => x.key === v) ? (v as RecordVariant) : 'B';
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
