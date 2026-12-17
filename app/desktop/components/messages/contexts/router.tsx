import type { Did } from '@atcute/lexicons';

export const enum ViewKind {
	CHANNEL_LISTING,
	REQUESTS,
	CHANNEL,
	NEW_CHANNEL,
	RESOLVE_CHANNEL,
	SETTINGS,
}

export type View =
	| { kind: ViewKind.CHANNEL_LISTING }
	| { kind: ViewKind.REQUESTS }
	| { kind: ViewKind.CHANNEL; id: string }
	| { kind: ViewKind.NEW_CHANNEL }
	| { kind: ViewKind.RESOLVE_CHANNEL; members: Did[] }
	| { kind: ViewKind.SETTINGS };

export type ViewParams<K extends ViewKind, V = View> = V extends { kind: K } ? Omit<V, 'kind'> : never;
