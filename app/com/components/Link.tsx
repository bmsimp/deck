import { type JSX, createContext, useContext } from 'solid-js';

import type { Did } from '@atcute/lexicons';

import type { SignalizedProfile } from '~/api/stores/profiles';

export const LINK_EXTERNAL = 0;
export const LINK_FEED = 1;
export const LINK_FEED_LIKED_BY = 2;
export const LINK_LIST = 3;
export const LINK_POST = 4;
export const LINK_POST_LIKED_BY = 5;
export const LINK_POST_REPOSTED_BY = 6;
export const LINK_PROFILE = 7;
export const LINK_PROFILE_EDIT = 8;
export const LINK_PROFILE_FEEDS = 9;
export const LINK_PROFILE_FOLLOWERS = 10;
export const LINK_PROFILE_FOLLOWS = 11;
export const LINK_PROFILE_KNOWN_FOLLOWERS = 12;
export const LINK_PROFILE_LISTS = 13;
export const LINK_PROFILE_MESSAGE = 14;
export const LINK_QUOTE = 15;
export const LINK_REPLY = 16;
export const LINK_TAG = 17;
export const LINK_POST_QUOTED_BY = 18;
export const LINK_STARTER_PACK = 19;
export const LINK_PROFILE_STARTER_PACKS = 20;

export interface ExternalLinking {
	type: typeof LINK_EXTERNAL;
	url: string;
	text: string;
}

export interface FeedLinking {
	type: typeof LINK_FEED;
	actor: Did;
	rkey: string;
}

export interface FeedLikedByLinking {
	type: typeof LINK_FEED_LIKED_BY;
	actor: Did;
	rkey: string;
}

export interface ListLinking {
	type: typeof LINK_LIST;
	actor: Did;
	rkey: string;
}

export interface PostLinking {
	type: typeof LINK_POST;
	actor: Did;
	rkey: string;
}

export interface PostLikedByLinking {
	type: typeof LINK_POST_LIKED_BY;
	actor: Did;
	rkey: string;
}

export interface PostRepostedByLinking {
	type: typeof LINK_POST_REPOSTED_BY;
	actor: Did;
	rkey: string;
}

export interface PostQuotedByLinking {
	type: typeof LINK_POST_QUOTED_BY;
	actor: Did;
	rkey: string;
}

export interface ProfileLinking {
	type: typeof LINK_PROFILE;
	actor: Did;
}

export interface ProfileEditLinking {
	type: typeof LINK_PROFILE_EDIT;
	profile: SignalizedProfile;
}

export interface ProfileFeedsLinking {
	type: typeof LINK_PROFILE_FEEDS;
	actor: Did;
}

export interface ProfileFollowsLinking {
	type: typeof LINK_PROFILE_FOLLOWS;
	actor: Did;
}

export interface ProfileFollowersLinking {
	type: typeof LINK_PROFILE_FOLLOWERS;
	actor: Did;
}

export interface ProfileKnownFollowersLinking {
	type: typeof LINK_PROFILE_KNOWN_FOLLOWERS;
	actor: Did;
}

export interface ProfileListsLinking {
	type: typeof LINK_PROFILE_LISTS;
	actor: Did;
}

export interface ProfileStarterPacksLinking {
	type: typeof LINK_PROFILE_STARTER_PACKS;
	actor: Did;
}

export interface ProfileMessageLinking {
	type: typeof LINK_PROFILE_MESSAGE;
	actor: Did;
}

export interface QuoteLinking {
	type: typeof LINK_QUOTE;
	actor: Did;
	rkey: string;
}

export interface ReplyLinking {
	type: typeof LINK_REPLY;
	actor: Did;
	rkey: string;
}

export interface StarterPackLinking {
	type: typeof LINK_STARTER_PACK;
	actor: Did;
	rkey: string;
}

export interface TagLinking {
	type: typeof LINK_TAG;
	tag: string;
}

export type Linking =
	| ExternalLinking
	| FeedLinking
	| FeedLikedByLinking
	| ListLinking
	| PostLinking
	| PostLikedByLinking
	| PostRepostedByLinking
	| ProfileLinking
	| ProfileEditLinking
	| ProfileFeedsLinking
	| ProfileFollowsLinking
	| ProfileFollowersLinking
	| ProfileKnownFollowersLinking
	| ProfileListsLinking
	| ProfileStarterPacksLinking
	| ProfileMessageLinking
	| QuoteLinking
	| ReplyLinking
	| StarterPackLinking
	| TagLinking
	| PostQuotedByLinking;

export interface LinkingProps {
	to: Linking;
	tabindex?: string | number;
	ref?: HTMLElement | ((el: HTMLElement) => void);
	dir?: 'ltr' | 'rtl' | 'auto';
	class?: string;
	title?: string;
	children?: JSX.Element;
}

export interface LinkingContextObject {
	navigate(to: Linking, alt?: boolean): void;
	render(props: LinkingProps): JSX.Element;
	/**
	 * Attributes that make an element that isn't a profile link, such as a quote's
	 * author, open a profile hover card. Absent where there are no hover cards.
	 */
	profileHoverAttrs?(actor: Did): Record<string, string>;
}

export const LinkingContext = createContext<LinkingContextObject>();

/*#__NO_SIDE_EFFECTS__*/
export const useLinking = () => {
	return useContext(LinkingContext)!;
};

export const Link = (props: LinkingProps): JSX.Element => {
	const linking = useLinking();

	// @ts-expect-error
	return () => linking.render(props);
};
