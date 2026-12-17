import type { AppBskyActorDefs } from '@atcute/bluesky';
import type { $type, Did } from '@atcute/lexicons';

import { EQUALS_DEQUAL } from '~/utils/dequal';
import { type Signal, signal } from '~/utils/signals';

type Profile = AppBskyActorDefs.ProfileView;
type ProfileBasic = AppBskyActorDefs.ProfileViewBasic;
type ProfileDetailed = AppBskyActorDefs.ProfileViewDetailed;
type ProfileViewer = AppBskyActorDefs.ViewerState;

type ProfileAssociated = Required<
	Pick<
		$type.omit<AppBskyActorDefs.ProfileAssociated>,
		'feedgens' | 'labeler' | 'lists' | 'chat' | 'starterPacks' | 'activitySubscription'
	>
>;

type KnownFollowers = AppBskyActorDefs.KnownFollowers;

export const profiles: Record<string, WeakRef<SignalizedProfile>> = {};

const gc = new FinalizationRegistry<string>((id) => {
	const ref = profiles[id];

	if (!ref || !ref.deref()) {
		delete profiles[id];
	}
});

export class SignalizedProfile {
	readonly uid: Did;
	_key?: number;

	readonly did: ProfileDetailed['did'];
	readonly handle: Signal<ProfileDetailed['handle']>;
	readonly displayName: Signal<ProfileDetailed['displayName']>;
	readonly pronouns: Signal<ProfileDetailed['pronouns']>;
	readonly description: Signal<ProfileDetailed['description']>;
	readonly avatar: Signal<ProfileDetailed['avatar']>;
	readonly banner: Signal<ProfileDetailed['banner'] | ''>;
	readonly followersCount: Signal<NonNullable<ProfileDetailed['followersCount']>>;
	readonly followsCount: Signal<NonNullable<ProfileDetailed['followsCount']>>;
	readonly postsCount: Signal<NonNullable<ProfileDetailed['postsCount']>>;
	readonly associated: Signal<ProfileAssociated>;
	readonly labels: Signal<NonNullable<ProfileDetailed['labels']>>;
	readonly verification: Signal<ProfileDetailed['verification']>;
	readonly status: Signal<ProfileDetailed['status']>;
	readonly links: Signal<NonNullable<ProfileDetailed['links']>>;

	readonly viewer: {
		readonly muted: Signal<ProfileViewer['muted']>;
		// @todo: perhaps change this to reference SignalizedList?
		readonly mutedByList: Signal<ProfileViewer['mutedByList']>;
		/** Only someone's reposts are muted. False while `muted` is true */
		readonly mutedOnlyReposts: Signal<ProfileViewer['mutedOnlyReposts']>;
		/** Only someone's quote posts are muted. False while `muted` is true */
		readonly mutedOnlyQuoteposts: Signal<ProfileViewer['mutedOnlyQuoteposts']>;
		readonly blockedBy: Signal<ProfileViewer['blockedBy']>;
		readonly blocking: Signal<ProfileViewer['blocking']>;
		// @todo: perhaps change this to reference SignalizedList?
		readonly blockingByList: Signal<ProfileViewer['blockingByList']>;
		readonly following: Signal<ProfileViewer['following']>;
		readonly followedBy: Signal<ProfileViewer['followedBy']>;
		readonly knownFollowers: Signal<KnownFollowers | null | undefined>;
		/** Only known once a detailed view or the list of subscriptions has been loaded */
		readonly activitySubscription: Signal<ProfileViewer['activitySubscription']>;
	};

	constructor(uid: Did, profile: Profile | ProfileBasic | ProfileDetailed, key?: number) {
		const isProfile = 'description' in profile;
		const isDetailed = 'postsCount' in profile;

		this.uid = uid;
		this._key = key;

		this.did = profile.did;
		this.handle = signal(profile.handle);
		this.displayName = signal(profile.displayName);
		this.pronouns = signal(profile.pronouns);
		this.description = signal(isProfile ? profile.description : '');
		this.avatar = signal(profile.avatar);
		this.banner = signal(isDetailed ? profile.banner : '');
		this.followersCount = signal((isDetailed && profile.followersCount) || 0);
		this.followsCount = signal((isDetailed && profile.followsCount) || 0);
		this.postsCount = signal((isDetailed && profile.postsCount) || 0);
		this.associated = signal(getAssociated(profile.associated), EQUALS_DEQUAL);
		this.labels = signal(profile.labels || [], EQUALS_DEQUAL);
		this.verification = signal(profile.verification, EQUALS_DEQUAL);
		this.status = signal(profile.status, EQUALS_DEQUAL);
		this.links = signal((isDetailed && profile.links) || [], EQUALS_DEQUAL);

		this.viewer = {
			muted: signal(profile.viewer?.muted),
			mutedByList: signal(profile.viewer?.mutedByList),
			mutedOnlyReposts: signal(profile.viewer?.mutedOnlyReposts),
			mutedOnlyQuoteposts: signal(profile.viewer?.mutedOnlyQuoteposts),
			blockedBy: signal(profile.viewer?.blockedBy),
			blocking: signal(profile.viewer?.blocking),
			blockingByList: signal(profile.viewer?.blockingByList),
			following: signal(profile.viewer?.following),
			followedBy: signal(profile.viewer?.followedBy),
			knownFollowers: signal<KnownFollowers | null | undefined>(
				isDetailed ? profile.viewer?.knownFollowers || null : undefined,
				EQUALS_DEQUAL,
			),
			activitySubscription: signal(profile.viewer?.activitySubscription, EQUALS_DEQUAL),
		};
	}
}

export const createProfileId = (uid: Did, actor: Did) => {
	return uid + '|' + actor;
};

export const getCachedProfile = (uid: Did, actor: Did) => {
	const id = createProfileId(uid, actor);
	const ref = profiles[id];

	return ref && ref.deref();
};

export const mergeProfile = (uid: Did, profile: Profile | ProfileBasic | ProfileDetailed, key?: number) => {
	let id = createProfileId(uid, profile.did);

	let ref: WeakRef<SignalizedProfile> | undefined = profiles[id];
	let val: SignalizedProfile;

	if (!ref || !(val = ref.deref()!)) {
		val = new SignalizedProfile(uid, profile, key);
		profiles[id] = new WeakRef(val);

		gc.register(val, id);
	} else if (!key || val._key !== key) {
		val._key = key;

		val.handle.value = profile.handle;
		val.displayName.value = profile.displayName;
		val.pronouns.value = profile.pronouns;
		val.avatar.value = profile.avatar;
		val.labels.value = profile.labels || [];
		val.verification.value = profile.verification;
		val.status.value = profile.status;

		val.viewer.muted.value = profile.viewer?.muted;
		val.viewer.mutedByList.value = profile.viewer?.mutedByList;
		val.viewer.mutedOnlyReposts.value = profile.viewer?.mutedOnlyReposts;
		val.viewer.mutedOnlyQuoteposts.value = profile.viewer?.mutedOnlyQuoteposts;
		val.viewer.blockedBy.value = profile.viewer?.blockedBy;
		val.viewer.blocking.value = profile.viewer?.blocking;
		val.viewer.blockingByList.value = profile.viewer?.blockingByList;
		val.viewer.following.value = profile.viewer?.following;
		val.viewer.followedBy.value = profile.viewer?.followedBy;

		// Other views leave it out, even when there is a subscription
		if ('postsCount' in profile || profile.viewer?.activitySubscription) {
			val.viewer.activitySubscription.value = profile.viewer?.activitySubscription;
		}

		if ('description' in profile) {
			val.description.value = profile.description;
		}

		if ('postsCount' in profile) {
			val.banner.value = profile.banner;
			val.followersCount.value = profile.followersCount ?? 0;
			val.followsCount.value = profile.followsCount ?? 0;
			val.postsCount.value = profile.postsCount ?? 0;
			val.links.value = profile.links || [];
			val.associated.value = getAssociated(profile.associated);
			val.viewer.knownFollowers.value = profile.viewer?.knownFollowers || null;
		} else {
			val.associated.value = mergeAssociatedBasic(val.associated.peek(), profile.associated);
		}
	}

	return val;
};

const DEFAULT_CHAT_ASSOCIATION: AppBskyActorDefs.ProfileAssociatedChat = {
	allowIncoming: 'following',
};

const DEFAULT_ACTIVITY_SUBSCRIPTION_ASSOCIATION: AppBskyActorDefs.ProfileAssociatedActivitySubscription = {
	allowSubscriptions: 'followers',
};

const getAssociated = (o: AppBskyActorDefs.ProfileAssociated | undefined): ProfileAssociated => {
	const {
		feedgens = 0,
		labeler = false,
		lists = 0,
		chat = DEFAULT_CHAT_ASSOCIATION,
		starterPacks = 0,
		activitySubscription = DEFAULT_ACTIVITY_SUBSCRIPTION_ASSOCIATION,
	} = o || {};

	return { feedgens, labeler, lists, chat, starterPacks, activitySubscription };
};

const mergeAssociatedBasic = (
	a: AppBskyActorDefs.ProfileAssociated | undefined,
	b: AppBskyActorDefs.ProfileAssociated | undefined,
) => {
	return getAssociated(a ? { ...a, ...b } : b);
};
