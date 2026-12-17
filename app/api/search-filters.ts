import type { ActorIdentifier } from '@atcute/lexicons';
import { isActorIdentifier } from '@atcute/lexicons/syntax';

/** Narrows down a post search. A post has to match all of them, and any of the values in a list. */
export interface SearchFilters {
	authors?: ActorIdentifier[];
	mentions?: ActorIdentifier[];
	/** Websites that the post links to, without `www.` */
	domains?: string[];
	/** First day to include, as `YYYY-MM-DD` in the user's time zone */
	since?: string;
	/** Last day to include, same format as `since` */
	until?: string;
	/** Language codes */
	languages?: string[];
	hasMedia?: boolean;
	hasVideo?: boolean;
	/** Only from people the account follows */
	following?: boolean;
}

/** A plain copy of the filters that do something, or `undefined` if none of them do. */
export const getActiveSearchFilters = (filters: SearchFilters | undefined): SearchFilters | undefined => {
	const active = Object.entries(filters ?? {}).flatMap(([key, value]) => {
		if (Array.isArray(value)) {
			return value.length > 0 ? [[key, [...value]]] : [];
		}

		return value ? [[key, value]] : [];
	});

	return active.length > 0 ? Object.fromEntries(active) : undefined;
};

export interface ParsedList<T> {
	values: T[];
	/** What was typed, for the parts that can't be used */
	invalid: string[];
}

const parseList = <T>(input: string, parse: (item: string) => T | undefined): ParsedList<T> => {
	const values = new Set<T>();
	const invalid: string[] = [];

	for (const item of input.split(/[\s,]+/)) {
		if (!item) {
			continue;
		}

		const value = parse(item);

		if (value !== undefined) {
			values.add(value);
		} else {
			invalid.push(item);
		}
	}

	return { values: [...values], invalid };
};

/** Reads handles and DIDs separated by spaces or commas. */
export const parseActors = (input: string): ParsedList<ActorIdentifier> => {
	return parseList(input, (item) => {
		const actor = item.startsWith('did:') ? item : item.replace(/^@/, '').toLowerCase();
		return isActorIdentifier(actor) ? actor : undefined;
	});
};

const DOMAIN_RE = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9-]{2,}$/;

/** Reads domains or links separated by spaces or commas. */
export const parseDomains = (input: string): ParsedList<string> => {
	return parseList(input, (item) => {
		let domain: string;
		try {
			domain = new URL(/^https?:\/\//i.test(item) ? item : `https://${item}`).hostname;
		} catch {
			return;
		}

		domain = domain.replace(/^www\./, '');
		return DOMAIN_RE.test(domain) ? domain : undefined;
	});
};
