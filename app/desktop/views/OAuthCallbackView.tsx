import { navigate } from '@pkg/solid-page-router';
import { createSignal } from 'solid-js';

import { AuthorizationError, LoginError, finalizeAuthorization } from '@atcute/oauth-browser-client';

import { multiagent } from '~/api/globals/agent';
import { setupOAuth } from '~/api/oauth';
import { formatQueryError } from '~/api/utils/misc';

import { Button } from '~/com/primitives/button';

const formatOAuthError = (err: unknown): string => {
	if (err instanceof AuthorizationError) {
		if (err.error === 'access_denied') {
			return `The sign-in request was declined.`;
		}

		return `Authorization failed: ` + (err.description ? `${err.description} (${err.error})` : err.error);
	}

	if (err instanceof LoginError) {
		return `Sign-in failed: ${err.message}. Please try signing in again.`;
	}

	return formatQueryError(err);
};

const OAuthCallbackView = () => {
	const [error, setError] = createSignal<string>();

	// The authorization server responds with the parameters in the fragment.
	const params = new URLSearchParams(window.location.hash.slice(1));

	// Scrub the parameters from the URL so they can't be replayed.
	history.replaceState(null, '', window.location.pathname + window.location.search);

	(async () => {
		try {
			setupOAuth();

			const { session } = await finalizeAuthorization(params);
			await multiagent.loginOAuth(session);

			navigate('/', { replace: true });
		} catch (err) {
			console.error(err);
			setError(formatOAuthError(err));
		}
	})();

	return (
		<div class="grid h-screen w-screen place-items-center bg-background-dark">
			<div class="flex max-w-md flex-col items-center gap-4 rounded-md bg-background p-6">
				{error() === undefined ? (
					<p class="text-sm text-muted-fg">Signing you in...</p>
				) : (
					<>
						<h1 class="text-base font-bold">Couldn't sign you in</h1>
						<p class="break-words text-center text-sm text-muted-fg">{error()}</p>
						<button
							onClick={() => navigate('/', { replace: true })}
							class={/* @once */ Button({ variant: 'primary' })}
						>
							Back to Skeetdeck
						</button>
					</>
				)}
			</div>
		</div>
	);
};

export default OAuthCallbackView;
