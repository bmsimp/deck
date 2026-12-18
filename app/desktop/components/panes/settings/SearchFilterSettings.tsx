import { For, Show, createMemo, createSignal } from 'solid-js';

import {
	type ParsedList,
	type SearchFilters,
	getActiveSearchFilters,
	parseActors,
	parseDomains,
} from '~/api/search-filters';

import type { SearchPaneConfig } from '~/desktop/globals/panes';

import { modelChecked } from '~/utils/input';
import { languageNames, languageNamesStrict } from '~/utils/intl/display-names';
import { CODE2S } from '~/utils/intl/languages';
import { getUniqueId } from '~/utils/misc';

import { IconButton } from '~/com/primitives/icon-button';
import { Input } from '~/com/primitives/input';

import Checkbox from '~/com/components/inputs/Checkbox';
import SelectInput from '~/com/components/inputs/SelectInput';

import DeleteIcon from '~/com/icons/baseline-delete';

import { usePaneContext } from '../PaneContext';

/** Bluesky has nothing from before this. Also keeps a half-typed year from being used. */
const MIN_DATE = '2022-01-01';

const languageOptions = CODE2S.flatMap((code) => {
	const label = languageNamesStrict.of(code);
	return label ? [{ value: code, label }] : [];
}).sort((a, b) => a.label.localeCompare(b.label));

const SearchFilterSettings = () => {
	const { pane } = usePaneContext<SearchPaneConfig>();

	const filters = (): SearchFilters => pane.filters ?? {};
	const languages = () => filters().languages ?? [];

	const setFilter = <K extends keyof SearchFilters>(key: K, value: SearchFilters[K]) => {
		pane.filters = getActiveSearchFilters({ ...pane.filters, [key]: value });
	};

	const isBackwards = createMemo(() => {
		const { since, until } = filters();
		return since !== undefined && until !== undefined && since > until;
	});

	return (
		<div class="flex flex-col border-b border-divider pb-5">
			<p class="p-4 text-sm font-bold">Filter</p>

			<div class="mx-4 flex flex-col gap-4 text-sm">
				<ListField
					label="Posted by"
					placeholder="alice.bsky.social"
					error="Not a handle"
					value={filters().authors}
					parse={parseActors}
					onChange={(next) => setFilter('authors', next)}
				/>

				<ListField
					label="Mentions"
					placeholder="alice.bsky.social"
					error="Not a handle"
					value={filters().mentions}
					parse={parseActors}
					onChange={(next) => setFilter('mentions', next)}
				/>

				<ListField
					label="Links to website"
					placeholder="example.com"
					error="Not a website"
					value={filters().domains}
					parse={parseDomains}
					onChange={(next) => setFilter('domains', next)}
				/>

				<div class="flex flex-col gap-2">
					<DateField
						label="From date"
						value={filters().since}
						onChange={(next) => setFilter('since', next)}
					/>
					<DateField label="To date" value={filters().until} onChange={(next) => setFilter('until', next)} />

					<Show when={isBackwards()}>
						<p role="alert" class="text-de text-red-600 dark:text-red-400">
							The first date is after the last one, so nothing will match.
						</p>
					</Show>

					<Show when={filters().since || filters().until}>
						<p class="text-de text-muted-fg">
							Bluesky may reject dates unless the search has a word in it, not only a hashtag or person.
						</p>
					</Show>
				</div>

				<div class="flex flex-col gap-2">
					<p>Languages</p>

					<For each={languages()}>
						{(code) => (
							<div class="flex items-center justify-between gap-2">
								<span>{languageNames.of(code)}</span>
								<button
									title={`Remove ${languageNames.of(code)}`}
									onClick={() =>
										setFilter(
											'languages',
											languages().filter((other) => other !== code),
										)
									}
									class={/* @once */ IconButton({ edge: 'right', color: 'muted' })}
								>
									<DeleteIcon />
								</button>
							</div>
						)}
					</For>

					<SelectInput
						value=""
						onChange={(next) => next && setFilter('languages', [...languages(), next])}
						options={[
							{ value: '', label: languages().length > 0 ? `Add another language` : `Any language` },
							...languageOptions.filter(({ value }) => !languages().includes(value)),
						]}
					/>
				</div>

				<div class="flex flex-col gap-2">
					<label class="flex items-center justify-between gap-2">
						<span>Has media</span>
						<Checkbox
							ref={modelChecked(
								() => !!filters().hasMedia,
								(next) => setFilter('hasMedia', next),
							)}
						/>
					</label>

					<label class="flex items-center justify-between gap-2">
						<span>Has video</span>
						<Checkbox
							ref={modelChecked(
								() => !!filters().hasVideo,
								(next) => setFilter('hasVideo', next),
							)}
						/>
					</label>

					<label class="flex items-center justify-between gap-2">
						<span>From people I follow</span>
						<Checkbox
							ref={modelChecked(
								() => !!filters().following,
								(next) => setFilter('following', next),
							)}
						/>
					</label>
				</div>
			</div>
		</div>
	);
};

export default SearchFilterSettings;

interface ListFieldProps<T extends string> {
	label: string;
	placeholder: string;
	/** Shown in front of the parts that can't be used */
	error: string;
	value: T[] | undefined;
	/** Expected to be static */
	parse: (input: string) => ParsedList<T>;
	onChange: (next: T[]) => void;
}

const ListField = <T extends string>(props: ListFieldProps<T>) => {
	const id = getUniqueId();
	const [invalid, setInvalid] = createSignal<string[]>([]);

	// Changing another filter would otherwise reset what's typed here, as the list is a new one by then
	const text = createMemo(() => props.value?.join(' ') ?? '');

	return (
		<div class="flex flex-col gap-2">
			<label for={id}>{props.label}</label>

			<input
				id={id}
				type="text"
				autocomplete="off"
				value={text()}
				placeholder={props.placeholder}
				aria-invalid={invalid().length > 0}
				aria-describedby={invalid().length > 0 ? `${id}-error` : undefined}
				onChange={(ev) => {
					const input = ev.currentTarget;
					const parsed = props.parse(input.value);

					setInvalid(parsed.invalid);

					// One bad value makes the whole search fail, so wait until it's fixed
					if (parsed.invalid.length === 0) {
						input.value = parsed.values.join(' ');
						props.onChange(parsed.values);
					}
				}}
				class={/* @once */ Input()}
			/>

			<Show when={invalid().length > 0}>
				<p id={`${id}-error`} role="alert" class="break-words text-de text-red-600 dark:text-red-400">
					{props.error}: {invalid().join(', ')}
				</p>
			</Show>
		</div>
	);
};

interface DateFieldProps {
	label: string;
	value: string | undefined;
	onChange: (next: string | undefined) => void;
}

const DateField = (props: DateFieldProps) => {
	return (
		<label class="flex items-center justify-between gap-2">
			<span class="shrink-0">{props.label}</span>
			<input
				type="date"
				min={MIN_DATE}
				max="9999-12-31"
				value={props.value ?? ''}
				onChange={(ev) => {
					// Also happens while it's still being typed
					if (ev.currentTarget.validity.valid) {
						props.onChange(ev.currentTarget.value || undefined);
					}
				}}
				onBlur={(ev) => {
					if (!ev.currentTarget.validity.valid) {
						ev.currentTarget.value = props.value ?? '';
					}
				}}
				class={/* @once */ Input({ class: 'max-w-40' })}
			/>
		</label>
	);
};
