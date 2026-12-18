import { createSignal } from 'solid-js';

import type { SearchPaneConfig } from '~/desktop/globals/panes';

import { autofocus, model, refs } from '~/utils/input';

import { createHashtagPane } from '~/desktop/lib/settings/pane-presets';

import { Button } from '~/com/primitives/button';
import { DialogActions, DialogBody } from '~/com/primitives/dialog';
import { Input } from '~/com/primitives/input';

import type { PaneCreatorProps } from './types';

const HashtagPaneCreator = (props: PaneCreatorProps) => {
	const [tag, setTag] = createSignal('');
	const [error, setError] = createSignal<string>();

	const handleSubmit = (ev: SubmitEvent) => {
		ev.preventDefault();

		const pane = createHashtagPane(tag());

		if (pane) {
			props.onAdd<SearchPaneConfig>(pane);
		} else {
			setError(`Enter one hashtag, without spaces.`);
		}
	};

	return (
		<form onSubmit={handleSubmit} class="contents">
			<div class={/* @once */ DialogBody({ class: 'flex flex-col gap-2 py-4' })}>
				<label for="hashtag-pane-tag" class="text-sm font-bold">
					Hashtag
				</label>
				<input
					ref={refs<HTMLInputElement>(model(tag, setTag), autofocus)}
					id="hashtag-pane-tag"
					type="text"
					placeholder="#cats"
					autocomplete="off"
					class={/* @once */ Input()}
				/>

				{error() && (
					<p role="alert" class="text-de text-negative">
						{error()}
					</p>
				)}

				<p class="text-de text-muted-fg">
					Adds a search column with the latest posts. You can change the search later in its settings.
				</p>
			</div>

			<div class={/* @once */ DialogActions()}>
				<button type="submit" class={/* @once */ Button({ variant: 'primary' })}>
					Add column
				</button>
			</div>
		</form>
	);
};

export default HashtagPaneCreator;
