// PROTOTYPE (throwaway, never merge): helpers for the post layout prototype, ticket #130.
import { type JSX, createEffect, createSignal, on } from 'solid-js';

import CheckIcon from 'lucide-solid/icons/check';
import ShareIcon from 'lucide-solid/icons/share';

import type { SignalizedPost } from '~/api/stores/posts';
import { getRecordId } from '~/api/utils/misc';

import './post-layout.css';

const small = new Intl.NumberFormat('en-US', {
	notation: 'compact',
	maximumFractionDigits: 1,
	roundingMode: 'trunc',
});
const big = new Intl.NumberFormat('en-US', {
	notation: 'compact',
	maximumFractionDigits: 0,
	roundingMode: 'trunc',
});

/** Bluesky's count format: 999, 1.2K, 9.9K, 12K, 1.5M. Empty at 0. */
export const formatCount = (value: number): string => {
	if (value <= 0) {
		return '';
	}
	// One decimal while the shortened number is below 10 (1.2K, 9.9K, 1.5M), none above (12K, 120K).
	const withDecimal = small.format(value);
	return parseFloat(withDecimal) < 10 ? withDecimal : big.format(value);
};

/** A count that rolls up or down to its new value. Hidden at 0. */
export const RollingCount = (props: { value: number }) => {
	const [cur, setCur] = createSignal(props.value);
	const [prev, setPrev] = createSignal<number | null>(null);
	const [up, setUp] = createSignal(true);
	let timer: number | undefined;

	createEffect(
		on(
			() => props.value,
			(next, old) => {
				if (old === undefined || next === old) {
					return;
				}
				setUp(next > old);
				setPrev(old);
				setCur(next);
				clearTimeout(timer);
				timer = setTimeout(() => setPrev(null), 300) as unknown as number;
			},
			{ defer: true },
		),
	);

	return (
		<span class="pl-roll pl-count">
			{prev() !== null && <span class={up() ? 'out-up' : 'out-down'}>{formatCount(prev()!)}</span>}
			<span class={prev() !== null ? (up() ? 'in-up' : 'in-down') : ''}>{formatCount(cur())}</span>
		</span>
	);
};

/** Share: copies the post's bsky.app link (web behaviour decided in #133). */
export const ShareButton = (props: { post: SignalizedPost }) => {
	const [copied, setCopied] = createSignal(false);

	const onClick = (ev: MouseEvent) => {
		ev.stopPropagation();
		const post = props.post;
		navigator.clipboard.writeText(`https://bsky.app/profile/${post.author.did}/post/${getRecordId(post.uri)}`);
		setCopied(true);
		setTimeout(() => setCopied(false), 1500);
	};

	return (
		<button title={copied() ? 'Link copied' : 'Copy link to post'} onClick={onClick} class="pl-btn">
			{copied() ? <CheckIcon /> : <ShareIcon />}
		</button>
	);
};

/** Re-runs a CSS animation class on an element each time `trigger` flips to true. */
export const popOn = (el: HTMLElement, cls: string) => {
	el.classList.remove(cls);
	void el.offsetWidth;
	el.classList.add(cls);
};

export type { JSX };
