import { IconButton } from '~/com/primitives/icon-button';

import ArrowLeftIcon from '~/com/icons/baseline-arrow-left';
import MoreHorizIcon from '~/com/icons/baseline-more-horiz';
import InfoOutlinedIcon from '~/com/icons/outline-info';
import VolumeOffOutlinedIcon from '~/com/icons/outline-volume-off';

import { useChannel } from '../contexts/channel';
import { useChatPane } from '../contexts/chat';
import { ViewKind } from '../contexts/router';
import { formatMemberCount, getChatName } from '../utils/chat';

import ChannelOverflowAction from './ChannelOverflowAction';
import ConvoAvatar from './ConvoAvatar';

const ChannelHeader = () => {
	const { router } = useChatPane();
	const { convo } = useChannel();

	return (
		<div class="flex h-13 shrink-0 items-center gap-3 border-b border-divider px-4">
			<button
				title="Return to previous screen"
				onClick={router.back}
				class={/* @once */ IconButton({ edge: 'left' })}
			>
				<ArrowLeftIcon />
			</button>

			<div class="flex min-w-0 grow items-center">
				<ConvoAvatar convo={convo} class="-ml-2 mr-3 h-6 w-6" />

				<div class="flex min-w-0 flex-col gap-0.5">
					<p class="overflow-hidden text-ellipsis whitespace-nowrap text-base font-bold leading-5">
						{(() => {
							if (convo.isGroup) {
								return convo.name;
							}

							const recipient = convo.recipients.value[0];
							return recipient ? getChatName(recipient) : `Deleted account`;
						})()}
					</p>

					{convo.isGroup && (
						<p class="overflow-hidden text-ellipsis whitespace-nowrap text-xs text-muted-fg">
							{formatMemberCount(convo.memberCount)}
						</p>
					)}
				</div>

				{(() => {
					if (convo.muted.value) {
						return <VolumeOffOutlinedIcon class="ml-1 shrink-0 text-sm text-muted-fg" />;
					}
				})()}
			</div>

			<div class="flex min-w-0 shrink-0 gap-1 empty:hidden">
				{convo.isGroup && (
					<button
						title="Group details"
						onClick={() => router.to({ kind: ViewKind.GROUP_DETAILS, id: convo.id })}
						class={/* @once */ IconButton()}
					>
						<InfoOutlinedIcon />
					</button>
				)}

				<ChannelOverflowAction convo={convo} onDeleteConfirm={router.back}>
					<button title="Actions" class={/* @once */ IconButton({ edge: 'right' })}>
						<MoreHorizIcon />
					</button>
				</ChannelOverflowAction>
			</div>
		</div>
	);
};

export default ChannelHeader;
