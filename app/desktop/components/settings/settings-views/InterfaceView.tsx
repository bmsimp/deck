import { Show } from 'solid-js';

import { PaneSize } from '~/desktop/globals/panes';
import { preferences } from '~/desktop/globals/settings';

import { type Density, type FontSize, resolveDensity, resolveFontSize } from '~/desktop/lib/column-overrides';
import { DEFAULT_LOOK, type Look } from '~/desktop/lib/theme';

import { ListBox, ListGroup, ListGroupHeader } from '~/com/primitives/list-box';

import { CheckItem, SelectionItem } from './_components';

const AppearanceView = () => {
	const ui = preferences.ui;
	const a11y = preferences.a11y;

	const look = () => ui.look ?? DEFAULT_LOOK;

	return (
		<div class="contents">
			<div class="flex h-13 shrink-0 items-center gap-2 border-b border-divider px-4">
				<h2 class="grow text-base font-bold">Interface</h2>
			</div>
			<div class="flex grow flex-col gap-6 overflow-y-auto p-4">
				<div class={ListGroup}>
					<p class={ListGroupHeader}>Appearance</p>

					<div class={ListBox}>
						<SelectionItem<typeof ui.theme>
							title="Color mode"
							value={ui.theme}
							onChange={(next) => (ui.theme = next)}
							options={[
								{
									value: 'auto',
									label: `System`,
								},
								{
									value: 'light',
									label: `Light`,
								},
								{
									value: 'dark',
									label: `Dark`,
								},
							]}
						/>

						<SelectionItem<Look>
							title="Theme"
							value={look()}
							onChange={(next) => (ui.look = next)}
							options={[
								{
									value: 'golden-hour',
									label: `Golden hour`,
								},
								{
									value: 'bluesky',
									label: `Bluesky`,
								},
							]}
						/>

						<Show when={look() === 'bluesky'}>
							<SelectionItem<typeof ui.darkTheme>
								title="Dark theme"
								value={ui.darkTheme}
								onChange={(next) => (ui.darkTheme = next)}
								options={[
									{
										value: 'dim',
										label: `Dim`,
									},
									{
										value: 'dark',
										label: `Dark`,
									},
								]}
							/>

							<SelectionItem<typeof ui.accent>
								title="Accent"
								value={ui.accent}
								onChange={(next) => (ui.accent = next)}
								options={[
									{
										value: 'bluesky',
										label: `Bluesky blue`,
									},
									{
										value: 'classic',
										label: `Classic blue`,
									},
									{
										value: 'violet',
										label: `Violet`,
									},
									{
										value: 'green',
										label: `Green`,
									},
									{
										value: 'orange',
										label: `Orange`,
									},
									{
										value: 'pink',
										label: `Pink`,
									},
								]}
							/>
						</Show>

						<SelectionItem<FontSize>
							title="Font size"
							value={resolveFontSize({}, ui)}
							onChange={(next) => (ui.fontSize = next)}
							options={[
								{
									value: 'smaller',
									label: `Smaller`,
								},
								{
									value: 'default',
									label: `Default`,
								},
								{
									value: 'larger',
									label: `Larger`,
								},
							]}
						/>

						<SelectionItem<Density>
							title="Density"
							value={resolveDensity({}, ui)}
							onChange={(next) => (ui.density = next)}
							options={[
								{
									value: 'comfortable',
									label: `Comfortable`,
								},
								{
									value: 'compact',
									label: `Compact`,
								},
							]}
						/>

						<SelectionItem<typeof ui.defaultPaneSize>
							title="Default column size"
							value={ui.defaultPaneSize}
							onChange={(next) => (ui.defaultPaneSize = next)}
							options={[
								{
									value: PaneSize.SMALL,
									label: `Small`,
								},
								{
									value: PaneSize.MEDIUM,
									label: `Medium`,
								},
								{
									value: PaneSize.LARGE,
									label: `Large`,
								},
							]}
						/>
					</div>

					<div class={ListBox}>
						<CheckItem
							title="Show profile media in a grid"
							description="This will not affect feeds/lists panes"
							value={ui.profileMediaGrid}
							onChange={(next) => (ui.profileMediaGrid = next)}
						/>

						<CheckItem
							title="Show post replies in threaded view"
							value={ui.threadedReplies}
							onChange={(next) => (ui.threadedReplies = next)}
						/>
					</div>
				</div>

				<div class={ListGroup}>
					<p class={ListGroupHeader}>Accessibility</p>

					<div class={ListBox}>
						<CheckItem
							title="Remind me to add image and video descriptions"
							description="Enable reminder to add descriptions to images and videos before any post can be sent"
							value={a11y.warnNoMediaAlt}
							onChange={(next) => (a11y.warnNoMediaAlt = next)}
						/>
					</div>
				</div>
			</div>
		</div>
	);
};

export default AppearanceView;
