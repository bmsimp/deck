import type { ChatBskyActorDefs, ChatBskyConvoDefs } from '@atcute/bluesky';
import type { $type, Did } from '@atcute/lexicons';

import { EQUALS_DEQUAL } from '~/utils/dequal';
import { type Signal, signal } from '~/utils/signals';

import { type SignalizedProfile, getCachedProfile, mergeProfile } from './profiles';

type Convo = ChatBskyConvoDefs.ConvoView;
type ConvoMember = ChatBskyActorDefs.ProfileViewBasic;
type ConvoProfile = $type.omit<ConvoMember>;
type GroupConvo = ChatBskyConvoDefs.GroupConvo;

export const convos: Record<string, WeakRef<SignalizedConvo>> = {};

const gc = new FinalizationRegistry<string>((id) => {
	const ref = convos[id];

	if (!ref || !ref.deref()) {
		delete convos[id];
	}
});

export class SignalizedConvo {
	readonly uid: Did;
	_key?: number;

	id: string;
	rev: string;
	self: SignalizedProfile;
	/** Everyone but the viewer. Groups only list some of their members, see `memberCount`. */
	recipients: Signal<SignalizedProfile[]>;
	/** Who owns the group, if they're still in it */
	owner: Signal<SignalizedProfile | undefined>;
	kind: Signal<Convo['kind']>;
	/**
	 * Whether the viewer has accepted this conversation, or it's still a request.
	 * Not known once they've left it.
	 */
	status: Signal<Convo['status']>;
	muted: Signal<boolean>;
	unread: Signal<boolean>;
	lastMessage: Signal<Convo['lastMessage']>;
	disabled: Signal<boolean>;

	constructor(uid: Did, convo: Convo, key?: number) {
		const self = convo.members.find((m) => m.did === uid) as ConvoProfile;

		this.uid = uid;
		this._key = key;

		this.id = convo.id;
		this.rev = convo.rev;
		this.self = mergeConvoMember(uid, self, key);
		this.recipients = signal(mapMembers(uid, convo.members, key), EQUALS_DEQUAL);
		this.owner = signal(findOwner(uid, convo.members, key));
		this.kind = signal(convo.kind, EQUALS_DEQUAL);
		this.status = signal(convo.status);
		this.muted = signal(convo.muted);
		this.unread = signal(convo.unreadCount > 0);
		this.lastMessage = signal(convo.lastMessage);
		this.disabled = signal(!!self.chatDisabled);
	}

	markAccepted(rev = this.rev) {
		this.rev = maxRev(this.rev, rev);
		this.status.value = 'accepted';
	}

	get group(): GroupConvo | undefined {
		const kind = this.kind.value;
		return kind?.$type === 'chat.bsky.convo.defs#groupConvo' ? kind : undefined;
	}

	get isGroup(): boolean {
		return this.group !== undefined;
	}

	get isRequest(): boolean {
		return this.status.value === 'request';
	}

	get name(): string | undefined {
		return this.group?.name;
	}

	get memberCount(): number {
		return this.group?.memberCount ?? this.recipients.value.length + 1;
	}

	get lockStatus(): GroupConvo['lockStatus'] {
		return this.group?.lockStatus ?? 'unlocked';
	}
}

export const createConvoId = (uid: Did, convoId: string) => {
	return uid + '|' + convoId;
};

export const getCachedConvo = (uid: Did, convoId: string) => {
	const id = createConvoId(uid, convoId);
	const ref = convos[id];

	return ref?.deref();
};

export const mergeConvo = (uid: Did, convo: Convo, key?: number) => {
	let id = createConvoId(uid, convo.id);

	let ref: WeakRef<SignalizedConvo> | undefined = convos[id];
	let val: SignalizedConvo;

	if (!ref || !(val = ref.deref()!)) {
		val = new SignalizedConvo(uid, convo);
		convos[id] = new WeakRef(val);

		gc.register(val, id);
	} else if (!key || val._key !== key) {
		const self = convo.members.find((m) => m.did === uid) as ConvoProfile;

		val._key = key;
		mergeConvoMember(uid, self, key);

		// A response from before the viewer accepted can still come in after it
		if (val.status.peek() !== 'accepted' || convo.status !== 'request' || convo.rev > val.rev) {
			val.status.value = convo.status;
		}

		val.rev = maxRev(val.rev, convo.rev);
		val.recipients.value = mapMembers(uid, convo.members, key);
		val.owner.value = findOwner(uid, convo.members, key);
		val.kind.value = convo.kind;
		val.muted.value = convo.muted;
		val.unread.value = convo.unreadCount > 0;
		val.lastMessage.value = convo.lastMessage;
		val.disabled.value = !!self.chatDisabled;
	}

	return val;
};

export const mergeConvoMember = (uid: Did, member: ConvoMember, key?: number): SignalizedProfile => {
	// Chats never include the status, so keep what other views said about it
	const status = getCachedProfile(uid, member.did)?.status.peek();

	return mergeProfile(uid, { ...(member as ConvoProfile), status }, key);
};

const maxRev = (a: string, b: string) => (a > b ? a : b);

const mapMembers = (uid: Did, members: ConvoMember[], key?: number): SignalizedProfile[] => {
	return members.filter((m) => m.did !== uid).map((m) => mergeConvoMember(uid, m, key));
};

const findOwner = (uid: Did, members: ConvoMember[], key?: number): SignalizedProfile | undefined => {
	const owner = members.find((m) => {
		return m.kind?.$type === 'chat.bsky.actor.defs#groupConvoMember' && m.kind.role === 'owner';
	});

	return owner && mergeConvoMember(uid, owner, key);
};
