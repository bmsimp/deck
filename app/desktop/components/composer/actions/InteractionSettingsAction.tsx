import type { Component, ComponentProps, JSX } from 'solid-js';

import type { GateState, InteractionSettings } from '~/api/interaction-settings';

import { Flyout, offsetlessMiddlewares } from '~/com/components/Flyout';
import InteractionSettingsFields from '~/com/components/InteractionSettingsFields';

import AccountCheckIcon from '~/com/icons/baseline-account-check';
import AlternateEmailIcon from '~/com/icons/baseline-alternate-email';
import LockIcon from '~/com/icons/baseline-lock';
import PublicIcon from '~/com/icons/baseline-public';

export interface InteractionSettingsActionProps {
	settings: InteractionSettings;
	/** Whether it's a reply, who can reply is up to the thread's author then */
	isReply: boolean;
	onGateChange: (next: GateState) => void;
	onQuotesDisabledChange: (next: boolean) => void;
	children: JSX.Element;
}

const InteractionSettingsAction = (props: InteractionSettingsActionProps) => {
	return (
		<Flyout button={props.children} placement="bottom" middleware={offsetlessMiddlewares}>
			{({ menuProps }) => (
				<div
					{...menuProps}
					class="flex w-80 flex-col gap-4 overflow-y-auto rounded-md bg-background p-4 shadow-menu"
				>
					<InteractionSettingsFields
						gate={props.settings.gate}
						onGateChange={!props.isReply ? props.onGateChange : undefined}
						quotesDisabled={props.settings.quotesDisabled}
						onQuotesDisabledChange={props.onQuotesDisabledChange}
					/>
				</div>
			)}
		</Flyout>
	);
};

export default InteractionSettingsAction;

export const renderInteractionIcon = ({ gate, quotesDisabled }: InteractionSettings): JSX.Element => {
	const type = gate.type;

	let Icon: Component<ComponentProps<'svg'>>;

	if (type === 'e') {
		Icon = !quotesDisabled ? PublicIcon : LockIcon;
	} else if (type === 'f') {
		Icon = AccountCheckIcon;
	} else if (type === 'm') {
		Icon = AlternateEmailIcon;
	} else {
		Icon = LockIcon;
	}

	return <Icon />;
};

export const renderInteractionAlt = (
	{ gate, quotesDisabled }: InteractionSettings,
	isReply: boolean,
): string => {
	const type = gate.type;
	const lines: string[] = [];

	if (!isReply) {
		if (type === 'e') {
			lines.push(`Everyone can reply to your post.`);
		} else if (type === 'f') {
			lines.push(`Only users you follow can reply.`);
		} else if (type === 'm') {
			lines.push(`Only users you mention can reply.`);
		} else if (!gate.mentions && !gate.follows && !gate.followers && gate.lists.length === 0) {
			lines.push(`Nobody can reply.`);
		} else {
			lines.push(`Custom reply limits are set.`);
		}
	}

	lines.push(quotesDisabled ? `Nobody can quote your post.` : `Everyone can quote your post.`);
	lines.push(`Click here to change...`);

	return lines.join('\n');
};
