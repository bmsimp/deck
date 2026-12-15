import { ClientResponseError } from '@atcute/client';
import type { Did } from '@atcute/lexicons';
import { TokenRefreshError } from '@atcute/oauth-browser-client';

import { MultiagentError } from '../classes/multiagent';

export const isDid = (value: string): value is Did => {
	return value.startsWith('did:');
};

export const getRecordId = (uri: string) => {
	const idx = uri.lastIndexOf('/');
	return uri.slice(idx + 1);
};

export const getCollectionId = (uri: string) => {
	const first = uri.indexOf('/', 5);
	const second = uri.indexOf('/', first + 1);

	return uri.slice(first + 1, second);
};

export const getRepoId = (uri: string) => {
	const idx = uri.indexOf('/', 5);
	return uri.slice(5, idx);
};

export const getCurrentDate = () => {
	const date = new Date();
	date.setMilliseconds(0);

	return date.toISOString();
};

export const followAbortSignal = (signals: (AbortSignal | undefined)[]) => {
	const controller = new AbortController();
	const own = controller.signal;

	for (let idx = 0, len = signals.length; idx < len; idx++) {
		const signal = signals[idx];

		if (!signal) {
			continue;
		}

		if (signal.aborted) {
			controller.abort(signal.reason);
			break;
		}

		signal.addEventListener('abort', () => controller.abort(signal.reason), { signal: own });
	}

	return own;
};

export const formatXRPCError = (err: ClientResponseError): string => {
	const name = err.error;
	return (name ? name + ': ' : '') + err.message;
};

export const formatQueryError = (err: unknown): string => {
	if (err instanceof MultiagentError) {
		const msg = err.message;
		const cause = err.cause;

		if (msg === 'INVALID_ACCOUNT') {
			return `Associated account was removed, sign in again or switch to another account`;
		}

		if (msg === 'OAUTH_UNSUPPORTED') {
			return `This browser doesn't support the Web Locks API, which Bluesky sign-in needs. Use an up-to-date browser over HTTPS, or sign in with an app password instead`;
		}

		if (cause) {
			err = cause;
		}
	}

	if (err instanceof ClientResponseError) {
		const error = err.error;

		if (error === 'InvalidToken' || error === 'ExpiredToken') {
			return `Account session is no longer valid, please sign in again`;
		}

		return formatXRPCError(err);
	}

	if (err instanceof TokenRefreshError) {
		return `Account session has expired, please sign in again`;
	}

	return '' + err;
};

export const waitForRatelimit = async (headers: Headers, expected: number) => {
	const remainingHeader = headers.get('ratelimit-remaining');

	if (remainingHeader !== null) {
		const remaining = +remainingHeader;
		const reset = +headers.get('ratelimit-reset')! * 1_000;

		if (remaining <= expected) {
			// Add some delay to be sure
			const delta = reset - Date.now() + 5_000;
			await new Promise((resolve) => setTimeout(resolve, delta));
		}
	}
};
