import { type JSX, lazy, onCleanup } from 'solid-js';

import type { Did } from '@atcute/lexicons';

import { isLinkValid } from '~/api/richtext/renderer';

import { openModal } from '~/com/globals/modals';

import { isCtrlKeyPressed, isElementAltClicked } from '~/utils/interaction';

import {
	LINK_EXTERNAL,
	LINK_FEED,
	LINK_FEED_LIKED_BY,
	LINK_LIST,
	LINK_POST,
	LINK_POST_LIKED_BY,
	LINK_POST_QUOTED_BY,
	LINK_POST_REPOSTED_BY,
	LINK_PROFILE,
	LINK_PROFILE_EDIT,
	LINK_PROFILE_FEEDS,
	LINK_PROFILE_FOLLOWERS,
	LINK_PROFILE_FOLLOWS,
	LINK_PROFILE_KNOWN_FOLLOWERS,
	LINK_PROFILE_LISTS,
	LINK_PROFILE_MESSAGE,
	LINK_PROFILE_STARTER_PACKS,
	LINK_QUOTE,
	LINK_REPLY,
	LINK_STARTER_PACK,
	LINK_TAG,
	type Linking,
	LinkingContext,
	type LinkingContextObject,
} from '~/com/components/Link';

import { addPane } from '../../globals/settings';
import { hasLinkColumn, resolveLinkColumn } from '../../lib/link-columns';
import { useComposer } from '../composer/ComposerContext';
import { profileHoverAttrs } from '../hover-card/ProfileHoverCard';
import { registerProfileOpener } from '../hover-card/profile-openers';
import { useMessages } from '../messages/MessagesContext';

import { usePaneContext } from './PaneContext';

const LinkWarningDialog = lazy(() => import('~/com/components/dialogs/LinkWarningDialog'));

export interface PaneLinkingProviderProps {
	children: JSX.Element;
}

const PaneDialogs = {
	[LINK_FEED]: lazy(() => import('./dialogs/FeedPaneDialog')),
	[LINK_FEED_LIKED_BY]: lazy(() => import('./dialogs/FeedLikedByPaneDialog')),
	[LINK_LIST]: lazy(() => import('./dialogs/ListPaneDialog')),
	[LINK_POST]: lazy(() => import('./dialogs/ThreadPaneDialog')),
	[LINK_POST_LIKED_BY]: lazy(() => import('./dialogs/PostLikedByPaneDialog')),
	[LINK_POST_REPOSTED_BY]: lazy(() => import('./dialogs/PostRepostedByPaneDialog')),
	[LINK_POST_QUOTED_BY]: lazy(() => import('./dialogs/PostQuotedByPaneDialog')),
	[LINK_PROFILE]: lazy(() => import('./dialogs/ProfilePaneDialog')),
	[LINK_PROFILE_EDIT]: lazy(() => import('./dialogs/ProfileSettingsPaneDialog')),
	[LINK_PROFILE_FEEDS]: lazy(() => import('./dialogs/ProfileFeedsPaneDialog')),
	[LINK_PROFILE_FOLLOWERS]: lazy(() => import('./dialogs/ProfileFollowersPaneDialog')),
	[LINK_PROFILE_FOLLOWS]: lazy(() => import('./dialogs/ProfileFollowsPaneDialog')),
	[LINK_PROFILE_KNOWN_FOLLOWERS]: lazy(() => import('./dialogs/ProfileKnownFollowersPaneDialog')),
	[LINK_PROFILE_LISTS]: lazy(() => import('./dialogs/ProfileListsPaneDialog')),
	[LINK_PROFILE_STARTER_PACKS]: lazy(() => import('./dialogs/ProfileStarterPacksPaneDialog')),
	[LINK_STARTER_PACK]: lazy(() => import('./dialogs/StarterPackPaneDialog')),
	[LINK_TAG]: lazy(() => import('./dialogs/HashtagPaneDialog')),
};

export const PaneLinkingProvider = (props: PaneLinkingProviderProps) => {
	const { deck, pane, openModal } = usePaneContext();
	const composer = useComposer();
	const messages = useMessages();

	const openDialog = (to: Linking): boolean => {
		// @ts-expect-error
		const PaneDialog = PaneDialogs[to.type];

		if (PaneDialog) {
			openModal(() => <PaneDialog {...to} />);
			return true;
		}

		return false;
	};

	// A modifier click adds the target as a column after this one. Inside an
	// overlay, this is the column that owns it, and the overlay stays open.
	const openAsColumn = async (to: Linking) => {
		const { linkColumnLoaders } = await import('../../lib/link-column-loaders');
		const column = await resolveLinkColumn(pane.uid, to, linkColumnLoaders);

		if (column) {
			// Looked up now: the column may have moved or closed while the data loaded.
			const at = deck.panes.findIndex((p) => p.id === pane.id);
			if (at !== -1) {
				addPane(deck, column, at + 1);
			}
		} else {
			openDialog(to);
		}
	};

	const navigate: LinkingContextObject['navigate'] = (to, alt) => {
		const type = to.type;

		if (alt && hasLinkColumn(to)) {
			openAsColumn(to).catch(() => openDialog(to));
			return;
		}

		if (openDialog(to)) {
			return;
		}

		if (type === LINK_QUOTE) {
			composer.show((state) => {
				const posts = state.posts;

				state.author = pane.uid;
				posts[posts.length - 1].record = `at://${to.actor}/app.bsky.feed.post/${to.rkey}`;
			});

			return;
		}

		if (type === LINK_REPLY) {
			composer.show((state) => {
				state.author = pane.uid;
				state.reply = `at://${to.actor}/app.bsky.feed.post/${to.rkey}`;
			});

			return;
		}

		if (type === LINK_PROFILE_MESSAGE) {
			messages.show({ uid: pane.uid, members: [to.actor] });
			return;
		}
	};

	// A profile hover card opens the profile in this column, as the link would.
	const [opener, disposeOpener] = registerProfileOpener((actor) => navigate({ type: LINK_PROFILE, actor }));
	onCleanup(disposeOpener);

	const hoverAttrs = (actor: Did) => profileHoverAttrs(actor, pane.uid, opener);

	const linkContext: LinkingContextObject = {
		navigate: navigate,
		profileHoverAttrs: hoverAttrs,
		render(props) {
			return (() => {
				const to = props.to;

				if (to.type === LINK_EXTERNAL) {
					const url = to.url;
					const text = to.text;

					return (
						<a
							{...props}
							// @ts-expect-error
							to={null}
							href={url}
							data-href={url}
							data-text={text}
							target="_blank"
							rel="noopener noreferrer nofollow"
							onClick={handleLinkClick}
							onAuxClick={handleLinkClick}
						/>
					);
				}

				return (
					<span
						role="button"
						tabindex={0}
						{...props}
						{...(to.type === LINK_PROFILE ? hoverAttrs(to.actor) : undefined)}
						// @ts-expect-error
						to={null}
						onClick={(ev) => isValidClick(ev) && navigate(to, isCtrlKeyPressed(ev))}
						onAuxClick={(ev) => ev.button === 1 && navigate(to, true)}
						onKeyDown={(ev) => isEnterPressed(ev) && navigate(to, isCtrlKeyPressed(ev))}
					/>
				);
			}) as unknown as JSX.Element;
		},
	};

	return <LinkingContext.Provider value={linkContext}>{props.children}</LinkingContext.Provider>;
};

const isValidClick = (ev: MouseEvent & { target: Element }) => {
	const selection = window.getSelection();
	if (selection === null || selection.type !== 'Line') {
		return true;
	}

	const closest = ev.target.closest('img');
	if (closest !== null) {
		selection.removeAllRanges();
		return true;
	}

	return false;
};

const isEnterPressed = (ev: KeyboardEvent) => {
	const key = ev.key;
	return key === 'Enter' || key === 'Space';
};

interface ExternalAnchorElement extends HTMLAnchorElement {
	_ignored?: boolean;
	_valid?: boolean;
}

export const handleLinkClick: JSX.EventHandler<HTMLAnchorElement, MouseEvent> = (ev) => {
	const target = ev.currentTarget as ExternalAnchorElement;

	if (target._ignored || (ev.type === 'auxclick' && (ev as MouseEvent).button !== 1)) {
		return;
	}

	let valid = target._valid;

	if (valid === undefined) {
		const text = target.dataset.text!;
		const href = target.dataset.href!;

		valid = target._valid = isLinkValid(href, text);
	}

	if (valid) {
		return;
	}

	const alt = isElementAltClicked(ev);

	ev.preventDefault();

	openModal(() => (
		<LinkWarningDialog
			url={/* @once */ target.href}
			onConfirm={() => {
				try {
					target._ignored = true;
					target.dispatchEvent(new MouseEvent('click', { ctrlKey: alt, metaKey: alt }));
				} finally {
					target._ignored = false;
				}
			}}
		/>
	));
};
