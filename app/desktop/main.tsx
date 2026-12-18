import { Router, configureRouter } from '@pkg/solid-page-router';
import { createEffect, lazy } from 'solid-js';
import { render } from 'solid-js/web';

import { QueryClientProvider } from '@mary/solid-query';

import { labelerDefinitions, startLabelerSync } from '~/api/globals/moderation';
import { accountPreferences, startPreferencesSync } from '~/api/globals/preferences';
import { createModerationOptions } from '~/api/moderation/options';
import { OAUTH_CALLBACK_PATH, isOAuthSupported, setupOAuth } from '~/api/oauth';

import { ModalProvider } from '~/com/globals/modals';
import * as shared from '~/com/globals/shared';

import { useMediaQuery } from '~/utils/media-query';

import { MetaProvider } from '~/com/lib/meta';

import ComposerContextProvider from './components/composer/ComposerContextProvider';
import MessagesContextProvider from './components/messages/MessagesContextProvider';
import { queryClient } from './globals/query';
import { preferences } from './globals/settings';

import './styles/tailwind.css';

import('./lib/scheduled');

const App = () => {
	createEffect(() => {
		const theme = preferences.ui.theme;

		const cl = document.documentElement.classList;

		if (theme === 'auto') {
			const isDark = useMediaQuery('(prefers-color-scheme: dark)');

			createEffect(() => {
				cl.toggle('is-dark', isDark());
			});
		} else {
			cl.toggle('is-dark', theme === 'dark');
		}
	});

	return (
		<QueryClientProvider client={queryClient}>
			<MetaProvider>
				<ComposerContextProvider>
					<MessagesContextProvider>
						<Router />
						<ModalProvider />
					</MessagesContextProvider>
				</ComposerContextProvider>
			</MetaProvider>
		</QueryClientProvider>
	);
};

// Add polyfill for Promise.withResolvers, remove this later.
{
	Promise.withResolvers ??= function <T>(): PromiseWithResolvers<T> {
		let resolve!: (value: T | PromiseLike<T>) => void;
		let reject!: (reason?: any) => void;

		const promise = new this<T>((res, rej) => {
			resolve = res;
			reject = rej;
		});

		return { promise, resolve, reject };
	};
}

// Set up atproto OAuth. Without Web Locks it can't work; the add-account dialog
// and OAuth accounts report that instead.
if (isOAuthSupported()) {
	setupOAuth();
}

// Read account preferences and the labelers in them, and keep them up to date.
startLabelerSync();
startPreferencesSync();

// Set up the router
configureRouter([
	{
		path: OAUTH_CALLBACK_PATH,
		component: lazy(() => import('./views/OAuthCallbackView')),
	},
	{
		path: '/',
		component: lazy(() => import('./views/Layout')),
		children: [
			{
				path: '/',
				component: lazy(() => import('./views/EmptyView')),
			},
			{
				path: '/decks/:deck',
				component: lazy(() => import('./views/DecksView')),
			},
		],
	},
]);

// Set up common preferences
{
	shared.setLanguagePreferences(preferences.language);
	shared.setTranslationPreferences(preferences.translation);

	shared.setModerationOptionsFactory((uid) => {
		return createModerationOptions(uid, accountPreferences.get(uid), preferences.moderation, (did) =>
			labelerDefinitions.get(did),
		);
	});
}

// The scroll restoration that Firefox does makes it broken, there's nothing to
// actually restore scroll position on anyway.
history.scrollRestoration = 'manual';

render(() => <App />, document.body);

// PROTOTYPE (throwaway, never merge): type and density switcher, ticket #128.
{
	const mount = document.createElement('div');
	document.documentElement.appendChild(mount);
	import('./prototype/TypeDensitySwitcher').then(({ default: Switcher }) => render(() => <Switcher />, mount));
}
