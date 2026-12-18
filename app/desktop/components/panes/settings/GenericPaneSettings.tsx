import ArrowLeftRightIcon from 'lucide-solid/icons/arrow-left-right';
import ArrowUpDownIcon from 'lucide-solid/icons/arrow-up-down';
import TrashIcon from 'lucide-solid/icons/trash';
import { batch } from 'solid-js';

import { multiagent } from '~/api/globals/agent';

import { openModal } from '~/com/globals/modals';

import { getUniqueId } from '~/utils/misc';

import { Input } from '~/com/primitives/input';
import { Interactive } from '~/com/primitives/interactive';

import ConfirmDialog from '~/com/components/dialogs/ConfirmDialog';
import Checkbox from '~/com/components/inputs/Checkbox';
import Radio from '~/com/components/inputs/Radio';

import { type PaneConfig, SpecificPaneSize } from '../../../globals/panes';
import { preferences } from '../../../globals/settings';
import type { Density, FontSize } from '../../../lib/column-overrides';
import SwitchAccountAction from '../../flyouts/SwitchAccountAction';
import SwitchDeckAction from '../../flyouts/SwitchDeckAction';
import { usePaneContext } from '../PaneContext';

const GenericPaneSettings = () => {
	const { deck, pane, deletePane } = usePaneContext();

	const id = getUniqueId();

	return (
		<div class="contents">
			<div class="flex flex-col border-b border-divider pb-5">
				<p class="p-4 text-sm font-bold">Column width</p>

				<div class="mx-4 flex flex-col gap-2 text-sm">
					<label class="flex items-center justify-between gap-2">
						<span>Use default width</span>
						<Radio
							name={id}
							checked={pane.size === SpecificPaneSize.INHERIT}
							onChange={() => (pane.size = SpecificPaneSize.INHERIT)}
						/>
					</label>

					<label class="flex items-center justify-between gap-2">
						<span>Small</span>
						<Radio
							name={id}
							checked={pane.size === SpecificPaneSize.SMALL}
							onChange={() => (pane.size = SpecificPaneSize.SMALL)}
						/>
					</label>

					<label class="flex items-center justify-between gap-2">
						<span>Medium</span>
						<Radio
							name={id}
							checked={pane.size === SpecificPaneSize.MEDIUM}
							onChange={() => (pane.size = SpecificPaneSize.MEDIUM)}
						/>
					</label>

					<label class="flex items-center justify-between gap-2">
						<span>Large</span>
						<Radio
							name={id}
							checked={pane.size === SpecificPaneSize.LARGE}
							onChange={() => (pane.size = SpecificPaneSize.LARGE)}
						/>
					</label>
				</div>
			</div>

			<ColumnOverrideGroup<FontSize>
				title="Font size"
				value={pane.fontSize}
				onChange={(next) => (pane.fontSize = next)}
				options={[
					['smaller', 'Smaller'],
					['default', 'Default'],
					['larger', 'Larger'],
				]}
			/>

			<ColumnOverrideGroup<Density>
				title="Density"
				value={pane.density}
				onChange={(next) => (pane.density = next)}
				options={[
					['comfortable', 'Comfortable'],
					['compact', 'Compact'],
				]}
			/>

			<div class="border-b border-divider">
				<label class="flex items-center justify-between gap-4 p-4">
					<span class="text-sm">Rename column</span>
					<Checkbox
						checked={pane.title !== null}
						onChange={(ev) => {
							pane.title = !ev.currentTarget.checked ? null : '';
						}}
					/>
				</label>

				{pane.title !== null && (
					<div class="p-4 pt-0">
						<input
							class={/* @once */ Input()}
							value={pane.title!}
							onKeyDown={(ev) => {
								if (ev.key === 'Enter') {
									const value = ev.currentTarget.value.trim();

									if (value) {
										pane.title = value;
									} else {
										ev.currentTarget.value = pane.title!;
									}

									ev.preventDefault();
								}
							}}
						/>
					</div>
				)}
			</div>

			{multiagent.accounts.length > 1 && (
				<SwitchAccountAction value={pane.uid} onChange={(next) => (pane.uid = next)}>
					<button
						class={
							/* @once */ Interactive({
								variant: 'muted',
								class: 'flex items-center gap-4 border-b border-divider p-4',
							})
						}
					>
						<ArrowLeftRightIcon class="text-lg" />
						<span class="text-sm">Switch accounts</span>
					</button>
				</SwitchAccountAction>
			)}

			{preferences.decks.length > 1 && (
				<SwitchDeckAction
					value={deck.id}
					onChange={(next) => {
						batch(() => {
							const a = deck.panes;
							const b = next.panes;

							const index = a.findIndex((x) => x.id === pane.id);

							if (index !== -1) {
								a.splice(index, 1);
							}

							b.push(pane as PaneConfig);
						});
					}}
				>
					<button
						class={
							/* @once */ Interactive({
								variant: 'muted',
								class: 'flex items-center gap-4 border-b border-divider p-4',
							})
						}
					>
						<ArrowUpDownIcon class="text-lg" />
						<span class="text-sm">Move to another deck</span>
					</button>
				</SwitchDeckAction>
			)}

			<button
				onClick={() => {
					openModal(() => (
						<ConfirmDialog
							title="Delete column?"
							body="This can't be undone, the column will be deleted from this deck."
							confirmation="Delete"
							onConfirm={deletePane}
						/>
					));
				}}
				class={
					/* @once */ Interactive({
						variant: 'muted',
						class: 'flex items-center gap-4 border-b border-divider p-4 text-negative',
					})
				}
			>
				<TrashIcon class="text-lg" />
				<span class="text-sm">Delete column</span>
			</button>
		</div>
	);
};

export default GenericPaneSettings;

interface ColumnOverrideGroupProps<T extends string> {
	title: string;
	/** Missing follows the app setting */
	value: T | undefined;
	onChange: (next: T | undefined) => void;
	options: [value: T, label: string][];
}

/** A column override: "Same as app" until one of the options is picked */
const ColumnOverrideGroup = <T extends string>(props: ColumnOverrideGroupProps<T>) => {
	const id = getUniqueId();

	return (
		<div class="flex flex-col border-b border-divider pb-5">
			<p class="p-4 text-sm font-bold">{props.title}</p>

			<div class="mx-4 flex flex-col gap-2 text-sm">
				<label class="flex items-center justify-between gap-2">
					<span>Same as app</span>
					<Radio name={id} checked={props.value === undefined} onChange={() => props.onChange(undefined)} />
				</label>

				{props.options.map(([value, label]) => (
					<label class="flex items-center justify-between gap-2">
						<span>{label}</span>
						<Radio name={id} checked={props.value === value} onChange={() => props.onChange(value)} />
					</label>
				))}
			</div>
		</div>
	);
};
