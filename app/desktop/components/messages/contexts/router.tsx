import type { Did } from '@atcute/lexicons';

export const enum ViewKind {
	CHANNEL_LISTING,
	REQUESTS,
	CHANNEL,
	NEW_CHANNEL,
	RESOLVE_CHANNEL,
	SETTINGS,
	NEW_GROUP,
	GROUP_DETAILS,
	ADD_GROUP_MEMBERS,
	JOIN_REQUESTS,
}

export type View =
	| { kind: ViewKind.CHANNEL_LISTING }
	| { kind: ViewKind.REQUESTS }
	| { kind: ViewKind.CHANNEL; id: string }
	| { kind: ViewKind.NEW_CHANNEL }
	| { kind: ViewKind.RESOLVE_CHANNEL; members: Did[] }
	| { kind: ViewKind.SETTINGS }
	| { kind: ViewKind.NEW_GROUP }
	| { kind: ViewKind.GROUP_DETAILS; id: string }
	| { kind: ViewKind.ADD_GROUP_MEMBERS; id: string }
	| { kind: ViewKind.JOIN_REQUESTS; id: string };

export type ViewParams<K extends ViewKind, V = View> = V extends { kind: K } ? Omit<V, 'kind'> : never;
