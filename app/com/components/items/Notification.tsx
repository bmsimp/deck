import { type Accessor, type JSX, Match, Switch, createSignal } from 'solid-js';

import type { Did } from '@atcute/lexicons';
import { createQuery } from '@mary/solid-query';

import type {
	NoticeNotificationSlice,
	NotificationSlice,
	PostNotificationSlice,
	SubjectNotificationSlice,
} from '~/api/models/notifications';
import { getInitialPost, getPost, getPostKey } from '~/api/queries/get-post';
import { getRecordId, getRepoId } from '~/api/utils/misc';

import { Interactive } from '~/com/primitives/interactive';

import AccountCheckIcon from '../../icons/baseline-account-check';
import ChevronRightIcon from '../../icons/baseline-chevron-right';
import FavoriteIcon from '../../icons/baseline-favorite';
import PeopleIcon from '../../icons/baseline-people';
import PersonIcon from '../../icons/baseline-person';
import PersonAddIcon from '../../icons/baseline-person-add';
import PersonOffIcon from '../../icons/baseline-person-off';
import RepeatIcon from '../../icons/baseline-repeat';
import CircularProgress from '../CircularProgress';
import { LINK_PROFILE, LINK_STARTER_PACK, Link } from '../Link';
import LiveRing from '../LiveRing';
import ProfileAvatar from '../ProfileAvatar';
import VerificationBadge from '../VerificationBadge';
import { VirtualContainer } from '../VirtualContainer';
import EmbedQuote from '../embeds/EmbedQuote';
import GenericErrorView from '../views/GenericErrorView';

import Post from './Post';

export interface NotificationProps {
	uid: Did;
	data: NotificationSlice;
}

// How many names to show before considering truncation
const MAX_NAMES = 2;

// How many names to show after truncation
const MAX_NAMES_AFTER_TRUNCATION = 1;

// How many avatars to show before considering truncation
const MAX_AVATARS = 5;

type GroupedNotificationSlice = NoticeNotificationSlice | SubjectNotificationSlice;

const ICON_MAP: Record<GroupedNotificationSlice['type'], { component: typeof PersonIcon; class: string }> = {
	follow: { component: PersonIcon, class: 'text-accent' },
	like: { component: FavoriteIcon, class: 'text-red-600' },
	repost: { component: RepeatIcon, class: 'text-green-600' },
	'like-via-repost': { component: FavoriteIcon, class: 'text-red-600' },
	'repost-via-repost': { component: RepeatIcon, class: 'text-green-600' },
	'starterpack-joined': { component: PeopleIcon, class: 'text-accent' },
	verified: { component: AccountCheckIcon, class: 'text-accent' },
	unverified: { component: PersonOffIcon, class: 'text-muted-fg' },
	'contact-match': { component: PersonAddIcon, class: 'text-accent' },
};

const isPostSlice = (data: NotificationSlice): data is PostNotificationSlice => {
	const type = data.type;
	return type === 'reply' || type === 'quote' || type === 'mention' || type === 'subscribed-post';
};

const isGroupedSlice = (data: NotificationSlice): data is GroupedNotificationSlice => {
	return 'items' in data && data.type in ICON_MAP;
};

const Notification = (props: NotificationProps) => {
	return (
		<Switch>
			<Match
				when={(() => {
					const data = props.data;

					if (isPostSlice(data)) {
						return data;
					}
				})()}
				keyed
			>
				{(data) => {
					const uri = data.item.uri;

					const post = createQuery(() => {
						const key = getPostKey(props.uid, uri);

						return {
							queryKey: key,
							queryFn: getPost,
							initialDataUpdatedAt: 0,
							initialData: getInitialPost(key),
						};
					});

					return (
						<Switch>
							<Match when={post.data} keyed>
								<VirtualContainer estimateHeight={118.3}>
									<Post interactive post={post.data!} highlight={!data.read} />
								</VirtualContainer>
							</Match>

							<Match when={post.error}>
								<div class="border-b border-divider">
									<GenericErrorView error={post.error!} onRetry={() => post.refetch()} />
								</div>
							</Match>

							<Match when>
								<div class="grid place-items-center border-b border-divider p-3" style="height: 118.3px">
									<CircularProgress />
								</div>
							</Match>
						</Switch>
					);
				}}
			</Match>

			<Match
				when={(() => {
					const data = props.data;

					if (isGroupedSlice(data)) {
						return data;
					}
				})()}
				keyed
			>
				{(data) => {
					const type = data.type;

					const read = data.read;
					const items = data.items;

					const { component: IconComponent, class: iconClassname } = ICON_MAP[type];

					const avatars = renderAvatars(props.uid, items);
					const text = renderText(data);
					const accessory = renderAccessory(() => props.uid, data);

					return (
						<div class="relative flex gap-3 border-b border-divider px-4 py-3">
							{!read && <div class="absolute bottom-0 left-0 top-0 w-1 bg-accent/60"></div>}

							<div class="flex w-9 shrink-0 flex-col items-end gap-3">
								<div class="grid h-7.5 w-7.5 place-items-center">
									<IconComponent class={iconClassname + ` text-2xl`} />
								</div>
							</div>
							<div class="flex min-w-0 grow flex-col gap-3">
								{avatars}
								<div class="overflow-hidden break-words text-sm">{text}</div>

								{accessory}
							</div>
						</div>
					);
				}}
			</Match>
		</Switch>
	);
};

export default Notification;

const renderAvatars = (uid: Did, items: GroupedNotificationSlice['items']) => {
	if (items.length === 1) {
		const item = items[0];
		const { did, avatar, displayName, handle, labels, status } = item.author;

		return (
			<div class="flex gap-2 overflow-hidden">
				<Link
					to={{ type: LINK_PROFILE, actor: did }}
					title={displayName ? `${displayName} (@${handle})` : `@${handle}`}
					class="relative h-7.5 w-7.5 shrink-0 overflow-hidden rounded-full bg-muted-fg hover:opacity-80"
				>
					<ProfileAvatar uid={uid} did={did} src={avatar} labels={labels} class="h-full w-full" />
					<LiveRing uid={uid} did={did} status={status} />
				</Link>
			</div>
		);
	}

	{
		const [show, setShow] = createSignal(false);
		const remaining = items.length - MAX_AVATARS;

		return (
			<div class="flex flex-col gap-3">
				<button
					title={!show() ? `Show list of ${items.length} users` : `Hide users`}
					onClick={() => setShow(!show())}
					class={
						/* @once */ Interactive({
							class: `-m-1 flex items-center gap-2 self-start overflow-hidden rounded p-1`,
						})
					}
				>
					{(() => {
						if (!show()) {
							const avatars = items.slice(0, MAX_AVATARS).map((item) => {
								const { did, avatar, labels, status } = item.author;

								return (
									<div class="relative h-7.5 w-7.5 shrink-0 overflow-hidden rounded-full bg-muted-fg">
										<ProfileAvatar uid={uid} did={did} src={avatar} labels={labels} class="h-full w-full" />
										<LiveRing uid={uid} did={did} status={status} />
									</div>
								);
							});

							return [
								avatars,
								remaining > 0 && <span class="-mr-1 ml-1 text-xs font-bold text-muted-fg">+{remaining}</span>,
								<ChevronRightIcon class="mr-1 rotate-90 text-xl text-muted-fg" />,
							];
						}

						return (
							<div class="flex h-7.5 items-center gap-2">
								<ChevronRightIcon class="-rotate-90 text-xl" />
								<span class="pr-1 text-sm">Hide</span>
							</div>
						);
					})()}
				</button>

				{(() => {
					if (!show()) {
						return null;
					}

					return items.map((item) => {
						const { did, avatar, displayName, handle, labels, status, verification } = item.author;

						return (
							<Link
								to={{ type: LINK_PROFILE, actor: did }}
								class={
									/* @once */ Interactive({
										class: `-m-1 flex min-w-0 items-center rounded p-1 text-sm`,
									})
								}
							>
								<div class="relative mr-2 h-7.5 w-7.5 shrink-0 overflow-hidden rounded-full bg-muted-fg">
									<ProfileAvatar uid={uid} did={did} src={avatar} labels={labels} class="h-full w-full" />
									<LiveRing uid={uid} did={did} status={status} />
								</div>

								<span class="mr-1 overflow-hidden text-ellipsis whitespace-nowrap font-bold text-primary empty:hidden">
									{displayName}
								</span>
								<span class="overflow-hidden text-ellipsis whitespace-nowrap text-muted-fg">@{handle}</span>

								<VerificationBadge uid={uid} verification={verification} class="ml-1" />
							</Link>
						);
					});
				})()}
			</div>
		);
	}
};

const renderText = (data: GroupedNotificationSlice) => {
	const items: GroupedNotificationSlice['items'] = data.items;
	const sliced = Math.min(items.length, items.length > MAX_NAMES ? MAX_NAMES_AFTER_TRUNCATION : MAX_NAMES);
	const remaining = items.length - sliced;

	const type = data.type;

	const nodes: JSX.Element[] = [];

	for (let idx = 0; idx < sliced; idx++) {
		const item = items[idx];
		const author = item.author;

		if (sliced > 1) {
			if (remaining < 1 && idx === sliced - 1) {
				nodes.push(` and `);
			} else if (idx !== 0) {
				nodes.push(`, `);
			}
		}

		nodes.push(
			<Link
				to={{ type: LINK_PROFILE, actor: author.did }}
				dir="auto"
				class="inline-block overflow-hidden align-top font-bold hover:underline"
			>
				{author.displayName?.trim() || `@${author.handle}`}
			</Link>,
		);
	}

	if (remaining > 0) {
		nodes.push(` and ${remaining} others`);
	}

	if (type === 'follow') {
		nodes.push(` followed you`);
	} else if (type === 'like') {
		nodes.push(` liked your post`);
	} else if (type === 'repost') {
		nodes.push(` reposted your post`);
	} else if (type === 'like-via-repost') {
		nodes.push(` liked your repost`);
	} else if (type === 'repost-via-repost') {
		nodes.push(` reposted your repost`);
	} else if (type === 'starterpack-joined') {
		nodes.push(
			` joined via your `,
			<Link
				to={{ type: LINK_STARTER_PACK, actor: getRepoId(data.key) as Did, rkey: getRecordId(data.key) }}
				class="font-bold hover:underline"
			>
				starter pack
			</Link>,
		);
	} else if (type === 'verified') {
		nodes.push(` verified your account`);
	} else if (type === 'unverified') {
		nodes.push(` removed their verification of your account`);
	} else if (type === 'contact-match') {
		nodes.push(items.length > 1 ? ` from your contacts are on Bluesky` : ` from your contacts is on Bluesky`);
	}

	return nodes;
};

const renderAccessory = (uid: Accessor<Did>, data: GroupedNotificationSlice) => {
	const type = data.type;

	if (type === 'like' || type === 'repost' || type === 'like-via-repost' || type === 'repost-via-repost') {
		// the key is the URI of the liked/reposted post, for via-repost notifications
		// it's the original post rather than our repost of it.
		const uri = data.key;

		const post = createQuery(() => {
			const key = getPostKey(uid(), uri);

			return {
				queryKey: key,
				queryFn: getPost,
				initialDataUpdatedAt: 0,
				initialData: getInitialPost(key),
			};
		});

		return (
			<Switch>
				<Match when={post.data} keyed>
					{(data) => {
						const author = data.author;
						const record = () => data.record.value;

						return (
							// nice
							<VirtualContainer estimateHeight={69.6} class="flex flex-col">
								<EmbedQuote
									uid={uid()}
									following={!!author.viewer.following.value}
									record={{
										$type: 'app.bsky.embed.record#viewRecord',
										uri: data.uri,
										// @ts-expect-error
										cid: null,
										// @ts-expect-error
										indexedAt: null,
										editedAt: data.editedAt.value,
										author: {
											did: author.did,
											avatar: author.avatar.value,
											handle: author.handle.value,
											displayName: author.displayName.value,
											labels: author.labels.value,
											status: author.status.value,
										},
										labels: data.labels.value,
										embeds: data.embed.value ? [data.embed.value!] : [],
										value: {
											createdAt: record().createdAt,
											text: record().text,
											// Not shown, but muted words are looked for in these
											tags: record().tags,
											facets: record().facets,
											langs: record().langs,
											embed: record().embed,
										},
									}}
								/>
							</VirtualContainer>
						);
					}}
				</Match>

				<Match when={post.error}>
					<div class="rounded-md border border-divider">
						<GenericErrorView error={post.error} onRetry={() => post.refetch()} />
					</div>
				</Match>

				<Match when>
					<div class="grid place-items-center rounded-md border border-divider p-3" style="height: 69.6px">
						<CircularProgress />
					</div>
				</Match>
			</Switch>
		);
	}

	return null;
};
