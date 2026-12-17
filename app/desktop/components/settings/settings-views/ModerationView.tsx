import { For } from 'solid-js';

import { multiagent, renderAccountHandle } from '~/api/globals/agent';

import {
	ListBox,
	ListBoxBlock,
	ListBoxItemChevron,
	ListBoxItemIcon,
	ListBoxItemInteractive,
	ListGroup,
	ListGroupBlurb,
	ListGroupHeader,
} from '~/com/primitives/list-box';

import ChevronRightIcon from '~/com/icons/baseline-chevron-right';
import RepeatOffIcon from '~/com/icons/baseline-repeat-off';
import FilterAltOutlinedIcon from '~/com/icons/outline-filter-alt';
import VisibilityOffOutlinedIcon from '~/com/icons/outline-visibility-off';

import DefaultUserAvatar from '~/com/assets/default-user-avatar.svg?url';

import {
	VIEW_ACCOUNT_CONFIG,
	VIEW_HIDDEN_REPOSTERS,
	VIEW_KEYWORD_FILTERS,
	VIEW_TEMPORARY_MUTES,
	useViewRouter,
} from './_router';

const ModerationView = () => {
	const router = useViewRouter();

	return (
		<div class="contents">
			<div class="flex h-13 shrink-0 items-center gap-2 border-b border-divider px-4">
				<h2 class="grow text-base font-bold">Moderation</h2>
			</div>
			<div class="flex grow flex-col gap-6 overflow-y-auto p-4">
				<div class={ListGroup}>
					<p class={ListGroupHeader}>On this device</p>

					<div class={ListBox}>
						<button onClick={() => router.to({ type: VIEW_KEYWORD_FILTERS })} class={ListBoxItemInteractive}>
							<FilterAltOutlinedIcon class={ListBoxItemIcon} />
							<span class="grow font-medium">Keyword filters</span>
							<ChevronRightIcon class={ListBoxItemChevron} />
						</button>

						<button onClick={() => router.to({ type: VIEW_TEMPORARY_MUTES })} class={ListBoxItemInteractive}>
							<VisibilityOffOutlinedIcon class={ListBoxItemIcon} />
							<span class="grow font-medium">Silenced users</span>
							<ChevronRightIcon class={ListBoxItemChevron} />
						</button>

						<button onClick={() => router.to({ type: VIEW_HIDDEN_REPOSTERS })} class={ListBoxItemInteractive}>
							<RepeatOffIcon class={ListBoxItemIcon} />
							<span class="grow font-medium">Hidden reposters</span>
							<ChevronRightIcon class={ListBoxItemChevron} />
						</button>
					</div>

					<p class={ListGroupBlurb}>These apply to all of your accounts.</p>
				</div>

				<div class={ListGroup}>
					<p class={ListGroupHeader}>For each account</p>

					<div class={ListBox}>
						<For
							each={multiagent.accounts}
							fallback={
								<div class={ListBoxBlock}>
									<p class="text-muted-fg">No accounts added.</p>
								</div>
							}
						>
							{(account) => (
								<button
									onClick={() => router.to({ type: VIEW_ACCOUNT_CONFIG, did: account.did })}
									class={ListBoxItemInteractive}
								>
									<img
										src={account.profile?.avatar || DefaultUserAvatar}
										class="h-8 w-8 shrink-0 rounded-full"
									/>

									<div class="flex min-w-0 grow flex-col text-sm">
										<p class="overflow-hidden text-ellipsis whitespace-nowrap font-medium empty:hidden">
											{account.profile?.displayName}
										</p>
										<p class="overflow-hidden text-ellipsis whitespace-nowrap text-de text-muted-fg">
											{'@' + renderAccountHandle(account)}
										</p>
									</div>

									<ChevronRightIcon class={ListBoxItemChevron} />
								</button>
							)}
						</For>
					</div>

					<p class={ListGroupBlurb}>
						Adult content, content labels, labelers and verification badges follow the settings of the Bluesky
						account that a column belongs to.
					</p>
				</div>
			</div>
		</div>
	);
};

export default ModerationView;
