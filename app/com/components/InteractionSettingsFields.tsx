import { Show } from 'solid-js';

import {
	type GateState,
	type GateStateCustom,
	MAX_REPLY_RULES,
	buildGateRules,
	parseGateRules,
} from '~/api/interaction-settings';

import { getUniqueId } from '~/utils/misc';

import { ListBox, ListBoxItemReadonly, ListGroup, ListGroupHeader } from '../primitives/list-box';

import Checkbox from './inputs/Checkbox';
import Radio from './inputs/Radio';

export interface InteractionSettingsFieldsProps {
	gate: GateState;
	/** Who can reply isn't shown without it, as that can only be chosen for entire threads */
	onGateChange?: (next: GateState) => void;
	quotesDisabled: boolean;
	onQuotesDisabledChange: (next: boolean) => void;
}

const NOBODY: GateStateCustom = { type: 'c', mentions: false, follows: false, followers: false, lists: [] };

/** Every rule on its own, whichever way the gate is written. */
const toCustomGate = (gate: GateState): GateStateCustom => {
	switch (gate.type) {
		case 'e':
			return NOBODY;
		case 'm':
			return { ...NOBODY, mentions: true };
		case 'f':
			return { ...NOBODY, follows: true };
		case 'c':
			return gate;
	}
};

const InteractionSettingsFields = (props: InteractionSettingsFieldsProps) => {
	const radioName = getUniqueId();

	// Lists can't be picked here, but posts and defaults from other apps can have
	// them. They stay on screen after being turned off, to be able to undo that.
	const initialLists = props.gate.type === 'c' ? [...props.gate.lists] : [];

	const custom = () => toCustomGate(props.gate);
	/** `undefined` when everyone can reply */
	const ruleCount = () => buildGateRules(props.gate)?.length;

	const radio = (label: string, checked: () => boolean, gate: GateState) => (
		<label class={ListBoxItemReadonly}>
			<span class="grow font-medium">{label}</span>
			<Radio name={radioName} checked={checked()} onInput={() => props.onGateChange?.(gate)} />
		</label>
	);

	const rule = (
		label: string,
		checked: () => boolean,
		getChanges: (checked: boolean) => Partial<GateStateCustom>,
		amount = 1,
	) => (
		<label class={ListBoxItemReadonly}>
			<span class="grow font-medium">{label}</span>
			<Checkbox
				checked={checked()}
				disabled={!checked() && (ruleCount() ?? 0) + amount > MAX_REPLY_RULES}
				onInput={(ev) => {
					const next: GateStateCustom = { ...custom(), ...getChanges(ev.target.checked) };
					props.onGateChange?.(parseGateRules(buildGateRules(next)));
				}}
			/>
		</label>
	);

	return (
		<>
			<Show when={props.onGateChange}>
				<div class={ListGroup}>
					<p class={ListGroupHeader}>Who can reply</p>

					<div class={ListBox}>
						{radio(`Everyone`, () => ruleCount() === undefined, { type: 'e' })}
						{radio(`Nobody`, () => ruleCount() === 0, NOBODY)}
					</div>

					<p class="text-de text-muted-fg">Or only these users:</p>

					<div class={ListBox}>
						{rule(
							`Users you mention`,
							() => custom().mentions,
							(next) => ({ mentions: next }),
						)}
						{rule(
							`Users you follow`,
							() => custom().follows,
							(next) => ({ follows: next }),
						)}
						{rule(
							`Your followers`,
							() => !!custom().followers,
							(next) => ({ followers: next }),
						)}
						{initialLists.length > 0 &&
							rule(
								initialLists.length === 1 ? `Users in 1 list` : `Users in ${initialLists.length} lists`,
								() => custom().lists.length > 0,
								(next) => ({ lists: next ? initialLists : [] }),
								initialLists.length,
							)}
					</div>
				</div>
			</Show>

			<div class={ListGroup}>
				<p class={ListGroupHeader}>Quotes</p>

				<div class={ListBox}>
					<label class={ListBoxItemReadonly}>
						<span class="grow font-medium">Allow quote posts</span>
						<Checkbox
							checked={!props.quotesDisabled}
							onInput={(ev) => props.onQuotesDisabledChange(!ev.target.checked)}
						/>
					</label>
				</div>
			</div>
		</>
	);
};

export default InteractionSettingsFields;
