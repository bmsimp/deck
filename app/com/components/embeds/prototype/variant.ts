// PROTOTYPE (throwaway, never merge): media embed variants, map #126 ticket #131.
import { createSignal } from 'solid-js';

export const EMBED_VARIANTS = [
	{ key: 'A', label: 'Today' },
	{ key: 'B', label: 'Bluesky' },
	{ key: 'C', label: 'Compact (column-tuned)' },
	{ key: 'D', label: 'Adaptive (C in narrow columns, B in wider)' },
] as const;

export type EmbedVariant = (typeof EMBED_VARIANTS)[number]['key'];

const STORAGE = 'prototype-embed-variant';

const initial = (): EmbedVariant => {
	const v = new URLSearchParams(location.search).get('variant') ?? 'D'; // #132: media embeds are decided (D)
	return EMBED_VARIANTS.some((x) => x.key === v) ? (v as EmbedVariant) : 'D';
};

const [embedVariant, _set] = createSignal<EmbedVariant>(initial());

export { embedVariant };

export const setEmbedVariant = (v: EmbedVariant) => {
	_set(v);
	localStorage.setItem(STORAGE, v);
	document.documentElement.dataset.protoEmbed = v;

	const url = new URL(location.href);
	url.searchParams.set('variant', v);
	history.replaceState(history.state, '', url);
};

document.documentElement.dataset.protoEmbed = embedVariant();
