import type { JSX } from 'solid-js';

import type { Did } from '@atcute/lexicons';

import { getAccountHandle, multiagent } from '~/api/globals/agent';

export interface TakingActionNoticeProps {
	uid: Did;
}

const TakingActionNotice = (props: TakingActionNoticeProps) => {
	return (() => {
		if (multiagent.accounts.length > 1) {
			const handle = getAccountHandle(props.uid);

			return (
				<p class="text-sm text-muted-fg">
					Taking action as <span class="font-bold">{`@${handle}`}</span>
				</p>
			);
		}
	}) as unknown as JSX.Element;
};

export default TakingActionNotice;
