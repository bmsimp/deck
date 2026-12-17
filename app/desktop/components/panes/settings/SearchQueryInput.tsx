import TextareaAutoresize from 'solid-textarea-autosize';

import { Textarea } from '~/com/primitives/textarea';

import SearchIcon from '~/com/icons/baseline-search';

export interface SearchQueryInputProps {
	value: string;
	onChange: (next: string) => void;
}

const SearchQueryInput = (props: SearchQueryInputProps) => {
	return (
		<div class="border-b border-divider p-4">
			<div class="relative grow">
				<div class="pointer-events-none absolute inset-y-0 ml-px grid place-items-center px-2">
					<SearchIcon class="text-lg text-muted-fg" />
				</div>
				<TextareaAutoresize
					class={/* @once */ Textarea({ class: 'pl-8' })}
					value={props.value}
					placeholder="Search..."
					minRows={1}
					onKeyDown={(ev) => {
						if (ev.key === 'Enter') {
							const value = ev.currentTarget.value.trim();

							if (value) {
								props.onChange(value);
							} else {
								ev.currentTarget.value = props.value;
							}

							ev.preventDefault();
						}
					}}
				/>
			</div>
		</div>
	);
};

export default SearchQueryInput;
