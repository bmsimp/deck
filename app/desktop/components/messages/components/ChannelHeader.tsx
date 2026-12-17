import { Dynamic } from 'solid-js/web';

import { IconButton } from '~/com/primitives/icon-button';

import ArrowLeftIcon from '~/com/icons/baseline-arrow-left';
import MoreHorizIcon from '~/com/icons/baseline-more-horiz';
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

			<Dynamic
				component={convo.isGroup ? 'button' : 'div'}
				title={convo.isGroup ? 'Group details' : undefined}
				onClick={convo.isGroup ? () => router.to({ kind: ViewKind.GROUP_DETAILS, id: convo.id }) : undefined}
				class="flex min-w-0 grow items-center rounded-md text-left"
			>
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
			</Dynamic>

			<div class="flex min-w-0 shrink-0 gap-1 empty:hidden">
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
