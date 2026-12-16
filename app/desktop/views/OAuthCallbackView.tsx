import { navigate } from '@pkg/solid-page-router';
import { createSignal } from 'solid-js';

import { AuthorizationError, LoginError, finalizeAuthorization } from '@atcute/oauth-browser-client';

import { multiagent } from '~/api/globals/agent';
import { setupOAuth } from '~/api/oauth';
import { formatQueryError } from '~/api/utils/misc';

import { Button } from '~/com/primitives/button';

/** The parameters `finalizeAuthorization` reads. */
const CALLBACK_PARAMS = ['iss', 'state', 'code', 'error'] as const;

/** Everything the authorization server may send back, scrubbed once we're done. */
const SCRUBBED_PARAMS = [...CALLBACK_PARAMS, 'error_description', 'error_uri'];

const LOAD_COUNT_KEY = 'oauth-callback-loads';

interface CallbackDiagnostics {
	/** Which of {@link CALLBACK_PARAMS} the fragment had. Key names only. */
	hashKeys: string[];
	/** Which of {@link CALLBACK_PARAMS} the query string had. Key names only. */
	queryKeys: string[];
	/** How many times the callback has loaded in this tab, if sessionStorage works. */
	loads: number | undefined;
}

const presentKeys = (params: URLSearchParams): string[] => {
	return CALLBACK_PARAMS.filter((key) => params.has(key));
};

const countLoad = (): number | undefined => {
	try {
		const count = (parseInt(sessionStorage.getItem(LOAD_COUNT_KEY) ?? '', 10) || 0) + 1;
		sessionStorage.setItem(LOAD_COUNT_KEY, '' + count);
		return count;
	} catch {
		return undefined;
	}
};

/** Removes the authorization response from the URL so it can't be replayed. */
const scrubUrl = () => {
	const url = new URL(window.location.href);

	url.hash = '';
	for (const key of SCRUBBED_PARAMS) {
		url.searchParams.delete(key);
	}

	history.replaceState(null, '', url.pathname + url.search);
};

const formatKeys = (keys: string[]): string => {
	return keys.length > 0 ? keys.join(', ') : 'none';
};

const formatOAuthError = (err: unknown, diag: CallbackDiagnostics): string => {
	if (err instanceof AuthorizationError) {
		if (err.error === 'access_denied') {
			return `The sign-in request was declined.`;
		}

		return `Authorization failed: ` + (err.description ? `${err.description} (${err.error})` : err.error);
	}

	if (err instanceof LoginError) {
		let message = `Sign-in failed: ${err.message}. Please try signing in again.`;

		// Name the keys that were there, never their values.
		if (err.message === 'missing parameters') {
			message +=
				` (Fragment had: ${formatKeys(diag.hashKeys)}; query had: ${formatKeys(diag.queryKeys)}; ` +
				`callback loads in this tab: ${diag.loads ?? 'unknown'}.)`;
		}

		return message;
	}

	return formatQueryError(err);
};

/** Resolves to an error message, or `undefined` once the account is signed in. */
let pending: Promise<string | undefined> | undefined;

/**
 * Finalizes the authorization once per page load. The state is single-use, so
 * a second run (e.g. the view remounting) reuses the first run's promise
 * instead of reading the URL again.
 */
const finalizeCallback = (): Promise<string | undefined> => {
	return (pending ??= (async () => {
		// The authorization server responds in the fragment, since we ask for
		// `response_mode: 'fragment'`. Fall back to the query string in case
		// the parameters arrive there instead.
		const hash = new URLSearchParams(window.location.hash.slice(1));
		const query = new URLSearchParams(window.location.search);

		const diag: CallbackDiagnostics = {
			hashKeys: presentKeys(hash),
			queryKeys: presentKeys(query),
			loads: countLoad(),
		};

		const params = diag.hashKeys.length === 0 && diag.queryKeys.length > 0 ? query : hash;

		try {
			setupOAuth();

			const { session } = await finalizeAuthorization(params);
			await multiagent.loginOAuth(session);

			return undefined;
		} catch (err) {
			console.error(err);
			return formatOAuthError(err, diag);
		} finally {
			// Only now that finalization has settled, so nothing reads an empty URL.
			scrubUrl();
		}
	})());
};

const OAuthCallbackView = () => {
	const [error, setError] = createSignal<string>();

	finalizeCallback().then((message) => {
		if (message === undefined) {
			navigate('/', { replace: true });
		} else {
			setError(message);
		}
	});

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
