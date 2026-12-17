import { type DBSchema, type IDBPDatabase, openDB } from 'idb';

import type { Did, ResourceUri } from '@atcute/lexicons';

import type { GateState } from '~/api/interaction-settings';

import type { MissingMedia } from './state';

export interface SerializedImage {
	blob: Blob;
	ratio: { width: number; height: number };
	alt: string;
}

export interface SerializedGif {
	uri: string;
	title: string;
	preview: Blob | string | undefined;
	alt: string;
}

export interface SerializedVideo {
	file: Blob;
	ratio: { width: number; height: number } | undefined;
	alt: string;
	captions: { lang: string; file: File }[];
}

export interface SerializedPostState {
	text: string;
	external: string | undefined;
	/** Missing from drafts saved before GIFs could be added */
	gif?: SerializedGif;
	/** Missing from drafts saved before videos could be added */
	video?: SerializedVideo;
	record: ResourceUri | undefined;
	images: SerializedImage[];
	tags: string[];
	labels: string[];
	languages: string[];
	/** Media of a synced draft that this browser didn't have, left out if there's none */
	missing?: MissingMedia[];
}

export interface SerializedComposerState {
	/** What it's replying to */
	reply: string | undefined;
	/** Posts to send, up to a max of 9 posts */
	posts: SerializedPostState[];
	/** Who can reply to the thread, `undefined` if it wasn't chosen */
	gate: GateState | undefined;
	/** Missing from drafts saved before this could be chosen */
	quotesDisabled?: boolean;
}

export interface ComposerDraft {
	id: string;
	title: string;
	createdAt: number;
	/** Missing if it was never changed */
	updatedAt?: number;

	/** Which user are we using to send these posts */
	author: Did | undefined;
	/** State of the composer */
	state: SerializedComposerState;
}

interface DraftDB extends DBSchema {
	drafts: {
		key: string;
		value: ComposerDraft;
	};
}

let dbp: Promise<IDBPDatabase<DraftDB>>;
export const getDraftDb = () => {
	return (dbp ||= openDB<DraftDB>('skeetdrafts', 1, {
		upgrade(db, oldVersion) {
			if (oldVersion < 1) {
				db.createObjectStore('drafts');
			}
		},
	}));
};
