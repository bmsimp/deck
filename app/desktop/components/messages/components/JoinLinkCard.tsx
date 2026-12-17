import type { ChatBskyEmbedJoinLink } from '@atcute/bluesky';

import PeopleIcon from '~/com/icons/baseline-people';

import { formatMemberCount } from '../utils/chat';

export interface JoinLinkCardProps {
	/** Expected to be static */
	embed: ChatBskyEmbedJoinLink.View;
}

/** An invite to a group */
const JoinLinkCard = ({ embed }: JoinLinkCardProps) => {
	const preview = embed.joinLinkPreview;

	let title = `Group invite`;
	let description: string;

	if (preview.$type === 'chat.bsky.group.defs#joinLinkPreviewView') {
		const owner = preview.owner;

		title = preview.name;
		description = `${formatMemberCount(preview.memberCount)} · Owned by ${owner.displayName || '@' + owner.handle}`;
	} else if (preview.$type === 'chat.bsky.group.defs#disabledJoinLinkPreviewView') {
		description = `This invite link is turned off`;
	} else {
		description = `This invite link doesn't work anymore`;
	}

	return (
		<div class="flex items-center gap-3 rounded-md border border-divider bg-background p-3 text-primary">
			<div class="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-secondary/30 text-lg">
				<PeopleIcon />
			</div>

			<div class="min-w-0 text-sm">
				<p class="overflow-hidden text-ellipsis whitespace-nowrap font-bold">{title}</p>
				<p class="break-words text-de text-muted-fg">{description}</p>
			</div>
		</div>
	);
};

export default JoinLinkCard;
