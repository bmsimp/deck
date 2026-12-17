import { nanoid } from 'nanoid/non-secure';

import type { AppBskyVideoDefs } from '@atcute/bluesky';
import { Client, ClientResponseError, ok, simpleFetchHandler } from '@atcute/client';
import type { Blob as AtBlob, Did, Nsid } from '@atcute/lexicons';

import { formatBytes } from '~/utils/intl/bytes';

import type { AgentInstance } from '../classes/multiagent';
import { formatQueryError } from '../utils/misc';

const VIDEO_SERVICE = 'https://video.bsky.app';
const VIDEO_SERVICE_DID = 'did:web:video.bsky.app';

/** Larger files are uploaded in parts, so that a failure doesn't start the whole file over. */
const MAX_SINGLE_UPLOAD_SIZE = 10_000_000;

const PART_CONCURRENCY = 4;
const MAX_PART_ATTEMPTS = 5;
const MAX_SINGLE_ATTEMPTS = 3;
const MAX_FINISH_ATTEMPTS = 3;

const FINISHING_INTERVAL = 1_000;
const MAX_FINISHING_CHECKS = 120;

/** How long to keep trying to release an upload that didn't work out */
const ABORT_TIMEOUT = 60_000;

/** How long an upload request can go without any progress */
const STALL_TIMEOUT = 120_000;

/** Lifetime of the token for uploading, in seconds. It has to outlive a slow upload. */
const UPLOAD_TOKEN_TTL = 30 * 60;

const POLL_INTERVAL = 1_500;
const POLL_RETRY_INTERVAL = 5_000;
const MAX_POLL_FAILURES = 50;

const EXTENSIONS: Record<string, string> = {
	'video/mp4': 'mp4',
	'video/mpeg': 'mpeg',
	'video/webm': 'webm',
	'video/quicktime': 'mov',
};

type JobStatus = AppBskyVideoDefs.JobStatus;

export interface VideoUploadProgress {
	stage: 'uploading' | 'processing';
	/** From 0 to 1, for this stage alone */
	progress: number;
}

export interface UploadVideoOptions {
	agent: Pick<AgentInstance, 'rpc' | 'getPds'>;
	did: Did;
	file: Blob;
	signal: AbortSignal;
	onProgress: (progress: VideoUploadProgress) => void;
}

/** Its message can be shown to the user. */
export class VideoUploadError extends Error {
	name = 'VideoUploadError';
}

interface UploadContext extends UploadVideoOptions {
	video: Client;
	/** Gives the token for uploading, a new one if it's about to expire or if `refresh` is set */
	getToken: (refresh?: boolean) => Promise<string>;
}

const cache = new WeakMap<Blob, { did: Did; blob: AtBlob }>();

/**
 * Uploads a video and waits for it to be processed, following what the official
 * app does. Gives the blob to use in a post by the same account.
 */
export const uploadVideo = async (options: UploadVideoOptions): Promise<AtBlob> => {
	const { did, file, signal, onProgress } = options;

	const cached = cache.get(file);
	if (cached && cached.did === did) {
		return cached.blob;
	}

	signal.throwIfAborted();
	onProgress({ stage: 'uploading', progress: 0 });

	const ctx: UploadContext = {
		...options,
		video: new Client({ handler: simpleFetchHandler({ service: VIDEO_SERVICE }) }),
		getToken: createTokenProvider(options),
	};

	await checkUploadLimits(ctx);

	const jobId = await (file.size <= MAX_SINGLE_UPLOAD_SIZE ? uploadWhole(ctx) : uploadInParts(ctx));
	const blob = await waitForJob(ctx, jobId);

	cache.set(file, { did, blob });
	return blob;
};

// Tokens

const getServiceAuth = async (
	{ agent, signal }: UploadVideoOptions,
	params: { aud: Did; lxm: Nsid; exp?: number },
): Promise<string> => {
	const { token } = await ok(agent.rpc.get('com.atproto.server.getServiceAuth', { params, signal }));
	return token;
};

const createTokenProvider = (options: UploadVideoOptions): UploadContext['getToken'] => {
	// The video service stores the processed video on the account's PDS with this
	// token, so that's who it's for.
	const aud: Did = `did:web:${new URL(options.agent.getPds()).hostname}`;

	let token: string | undefined;
	let expiresAt = 0;
	let pending: Promise<string> | undefined;

	return async (refresh = false) => {
		if (!refresh && token !== undefined && Date.now() < expiresAt - 60_000) {
			return token;
		}

		return (pending ||= (async () => {
			try {
				const exp = Math.floor(Date.now() / 1_000) + UPLOAD_TOKEN_TTL;

				token = await withRetry(options.signal, 3, () => {
					return getServiceAuth(options, { aud, lxm: 'com.atproto.repo.uploadBlob', exp });
				});
				expiresAt = exp * 1_000;

				return token;
			} finally {
				pending = undefined;
			}
		})());
	};
};

/** Retries with a new token if the service rejects the one it got */
const withToken = <T>(
	{ signal, getToken }: Pick<UploadContext, 'signal' | 'getToken'>,
	attempts: number,
	fn: (token: string) => Promise<T>,
): Promise<T> => {
	let refresh = false;

	return withRetry(signal, attempts, async () => {
		const token = await getToken(refresh);
		refresh = false;

		try {
			return await fn(token);
		} catch (err) {
			refresh = err instanceof ClientResponseError && err.status === 401;
			throw err;
		}
	});
};

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

// Uploading

const checkUploadLimits = async (ctx: UploadContext): Promise<void> => {
	const { file, signal, video } = ctx;
	const token = await getServiceAuth(ctx, { aud: VIDEO_SERVICE_DID, lxm: 'app.bsky.video.getUploadLimits' });

	const limits = await ok(video.get('app.bsky.video.getUploadLimits', { headers: bearer(token), signal }));

	if (!limits.canUpload) {
		throw new VideoUploadError(
			limits.message || `You've reached the limit for video uploads, try again later`,
		);
	}

	const remaining = limits.remainingDailyBytes;
	if (remaining !== undefined && file.size > remaining) {
		throw new VideoUploadError(
			`This video is larger than the ${formatBytes(remaining)} left to upload today`,
		);
	}
};

const uploadWhole = async (ctx: UploadContext): Promise<string> => {
	const { did, file, signal, onProgress } = ctx;
	const name = createFileName(file);

	return withToken(ctx, MAX_SINGLE_ATTEMPTS, async (token) => {
		const response = await sendFile({
			method: 'app.bsky.video.uploadVideo',
			params: { did, name },
			body: file,
			type: file.type,
			token,
			signal,
			onProgress: (sent) => onProgress({ stage: 'uploading', progress: sent / file.size }),
		});

		// The lexicon wraps the status, but the service has been replying without it.
		// A video it already has is an error that still comes with a job.
		const status: Partial<JobStatus> | undefined = response.data?.jobStatus ?? response.data;
		if (!status?.jobId) {
			throw createResponseError(response);
		}

		return status.jobId;
	});
};

const uploadInParts = async (ctx: UploadContext): Promise<string> => {
	const { file, signal, video, getToken, onProgress } = ctx;

	const { jobId, partSizeBytes, partCount } = await ok(
		video.post('app.bsky.video.startUpload', {
			input: { sizeBytes: file.size, mimeType: file.type, name: createFileName(file) },
			headers: bearer(await getToken()),
			signal,
		}),
	);

	try {
		if (Math.ceil(file.size / partSizeBytes) !== partCount) {
			throw new VideoUploadError(`The video service gave an invalid response`);
		}

		const sent = new Map<number, number>();
		const setSent = (part: number, bytes: number) => {
			sent.set(part, bytes);

			const total = [...sent.values()].reduce((sum, value) => sum + value, 0);
			onProgress({ stage: 'uploading', progress: total / file.size });
		};

		const sendParts = (received: number[]) => {
			const parts = Array.from({ length: partCount }, (_, i) => i + 1);

			return sendMissingParts(
				ctx,
				jobId,
				partSizeBytes,
				parts.filter((part) => !received.includes(part)),
				setSent,
			);
		};

		await sendParts([]);
		return await finishUpload(ctx, jobId, partCount, sendParts);
	} catch (err) {
		// Unfinished uploads count towards the account's limits until they expire.
		releaseUpload(ctx, jobId).catch(() => {});

		throw err;
	}
};

/** Has its own signal, as this has to go through even if the upload was canceled. */
const releaseUpload = async (ctx: UploadContext, jobId: string): Promise<void> => {
	const signal = AbortSignal.timeout(ABORT_TIMEOUT);
	const getToken = createTokenProvider({ ...ctx, signal });

	await withToken({ signal, getToken }, 3, (token) => {
		return ok(
			ctx.video.post('app.bsky.video.abortUpload', { input: { jobId }, headers: bearer(token), signal }),
		);
	});
};

const sendMissingParts = async (
	{ file, signal, getToken }: UploadContext,
	jobId: string,
	partSize: number,
	parts: number[],
	setSent: (part: number, bytes: number) => void,
): Promise<void> => {
	// Stops the other parts once one of them fails for good
	const failure = new AbortController();
	const partSignal = AbortSignal.any([signal, failure.signal]);

	const queue = parts.slice();

	const sendNext = async (): Promise<void> => {
		for (let part = queue.shift(); part !== undefined; part = queue.shift()) {
			const body = file.slice((part - 1) * partSize, part * partSize);

			await withToken({ signal: partSignal, getToken }, MAX_PART_ATTEMPTS, async (token) => {
				setSent(part, 0);

				const response = await sendFile({
					method: 'app.bsky.video.uploadPart',
					params: { jobId, partNumber: '' + part },
					body,
					type: 'application/octet-stream',
					token,
					signal: partSignal,
					onProgress: (bytes) => setSent(part, bytes),
				});

				if (!response.ok) {
					throw createResponseError(response);
				}

				setSent(part, body.size);
			});
		}
	};

	try {
		await Promise.all(Array.from({ length: Math.min(PART_CONCURRENCY, parts.length) }, sendNext));
	} catch (err) {
		failure.abort();
		throw err;
	}
};

const finishUpload = async (
	{ signal, video, getToken }: UploadContext,
	jobId: string,
	partCount: number,
	sendParts: (received: number[]) => Promise<void>,
): Promise<string> => {
	// The service keeps this token for when it stores the video on the PDS, so
	// hand it one that lasts.
	let token = await getToken(true);
	let finishingChecks = 0;

	for (let attempt = 1; ; ) {
		let error: unknown;

		try {
			const result = await ok(
				video.post('app.bsky.video.finishUpload', { input: { jobId }, headers: bearer(token), signal }),
			);

			return result.completedJobId;
		} catch (err) {
			signal.throwIfAborted();
			error = err;
		}

		// It might have gone through regardless
		token = await getToken();
		const status = await withRetry(signal, 3, () => {
			return ok(
				video.get('app.bsky.video.getUploadStatus', { params: { jobId }, headers: bearer(token), signal }),
			);
		});

		if (status.state === 'completed' && status.completedJobId) {
			return status.completedJobId;
		}

		if (status.state === 'finishing') {
			if (++finishingChecks >= MAX_FINISHING_CHECKS) {
				throw new VideoUploadError(`The upload is taking too long to finish, try again later`);
			}

			await sleep(FINISHING_INTERVAL, signal);
			continue;
		}

		if (status.state !== 'created') {
			throw new VideoUploadError(status.failureReason || `The upload didn't go through, try again`);
		}

		if (attempt++ >= MAX_FINISH_ATTEMPTS) {
			throw error;
		}

		if (status.receivedParts.length < partCount) {
			await sendParts(status.receivedParts);
		} else {
			await sleep(getRetryDelay(attempt), signal);
		}
	}
};

// Processing

const waitForJob = async ({ signal, video, onProgress }: UploadContext, jobId: string): Promise<AtBlob> => {
	let failures = 0;
	// Each state of the job counts up from zero, this keeps it from going backwards
	let progress = 0;

	onProgress({ stage: 'processing', progress });

	while (true) {
		let status: JobStatus;

		try {
			({ jobStatus: status } = await ok(
				video.get('app.bsky.video.getJobStatus', { params: { jobId }, signal }),
			));
			failures = 0;
		} catch (err) {
			signal.throwIfAborted();

			if (++failures >= MAX_POLL_FAILURES) {
				throw err;
			}

			await sleep(POLL_RETRY_INTERVAL, signal);
			continue;
		}

		signal.throwIfAborted();

		if (status.state === 'JOB_STATE_FAILED') {
			throw new VideoUploadError(getJobFailureMessage(status));
		}

		if (status.state === 'JOB_STATE_COMPLETED') {
			if (!status.blob) {
				throw new VideoUploadError(getJobFailureMessage(status));
			}

			return status.blob as AtBlob;
		}

		progress = Math.max(progress, (status.progress ?? 0) / 100);
		onProgress({ stage: 'processing', progress });

		await sleep(POLL_INTERVAL, signal);
	}
};

const getJobFailureMessage = ({ error, failureCode }: JobStatus): string => {
	switch (error) {
		case 'video_too_long':
			return `This video is too long`;
		case 'bad_aspect_ratio':
			return `This video is too wide or too tall`;
		case 'unsupported_codec':
			return `This video is in a format that isn't supported`;
		case 'encoded_video_too_large':
			return `This video is too large once processed, try a smaller file`;
	}

	switch (failureCode) {
		case 'pds_upload_failure':
			return `The video couldn't be saved to your account's server, try again`;
		case 'pds_upload_unsupported_blob_size':
			return `Your account's server doesn't accept videos this large, try a smaller file`;
	}

	return `This video could not be processed`;
};

// Requests

interface SendFileOptions {
	method: 'app.bsky.video.uploadVideo' | 'app.bsky.video.uploadPart';
	params: Record<string, string>;
	body: Blob;
	type: string;
	token: string;
	signal: AbortSignal;
	onProgress: (sent: number) => void;
}

interface SendFileResponse {
	ok: boolean;
	status: number;
	/** `undefined` if it's not valid JSON */
	data: any;
}

/** `fetch` can't tell how much of the body was sent, so this uses `XMLHttpRequest`. */
const sendFile = (options: SendFileOptions): Promise<SendFileResponse> => {
	const { method, params, body, type, token, signal, onProgress } = options;

	return new Promise((resolve, reject) => {
		signal.throwIfAborted();

		const xhr = new XMLHttpRequest();
		let timeout: ReturnType<typeof setTimeout>;

		const restartTimeout = () => {
			clearTimeout(timeout);
			timeout = setTimeout(() => {
				settle(() => reject(new TypeError(`Upload stalled`)));
				xhr.abort();
			}, STALL_TIMEOUT);
		};

		const settle = (fn: () => void) => {
			clearTimeout(timeout);
			signal.removeEventListener('abort', onAbort);
			fn();
		};

		const onAbort = () => {
			settle(() => reject(signal.reason));
			xhr.abort();
		};

		xhr.upload.onprogress = (ev) => {
			if (!signal.aborted) {
				restartTimeout();
				onProgress(ev.loaded);
			}
		};
		xhr.onerror = () => {
			settle(() => reject(new TypeError(`Network request failed`)));
		};
		xhr.onload = () => {
			let data: any;
			try {
				data = JSON.parse(xhr.responseText);
			} catch {}

			settle(() => resolve({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, data }));
		};

		signal.addEventListener('abort', onAbort);
		restartTimeout();

		xhr.open('POST', `${VIDEO_SERVICE}/xrpc/${method}?${new URLSearchParams(params)}`);
		xhr.setRequestHeader('content-type', type);
		xhr.setRequestHeader('authorization', `Bearer ${token}`);
		xhr.send(body);
	});
};

const createResponseError = ({ status, data }: SendFileResponse): ClientResponseError => {
	const error = typeof data?.error === 'string' && data.error ? data.error : 'UnknownError';
	const message = typeof data?.message === 'string' ? data.message : undefined;

	return new ClientResponseError({ status, data: { error, message } });
};

const createFileName = (file: Blob): string => {
	return `${nanoid(12)}.${EXTENSIONS[file.type] ?? 'mp4'}`;
};

/** A message for the user about why `uploadVideo` failed. */
export const getVideoUploadErrorMessage = (err: unknown): string => {
	if (err instanceof VideoUploadError) {
		return err.message;
	}

	if (err instanceof ClientResponseError) {
		return err.description || err.error;
	}

	// This is what network errors are
	if (err instanceof TypeError) {
		return `Check your internet connection and try again`;
	}

	return formatQueryError(err);
};

// Retrying

const isRetryable = (err: unknown): boolean => {
	if (err instanceof ClientResponseError) {
		const status = err.status;

		// 401 is for a token that just expired, the next attempt gets a new one
		return err.error === 'ServiceOverloaded' || [401, 408, 425, 429].includes(status) || status >= 500;
	}

	// This is what network errors are
	return err instanceof TypeError;
};

const withRetry = async <T>(signal: AbortSignal, attempts: number, fn: () => Promise<T>): Promise<T> => {
	for (let attempt = 1; ; attempt++) {
		signal.throwIfAborted();

		try {
			return await fn();
		} catch (err) {
			signal.throwIfAborted();

			if (attempt >= attempts || !isRetryable(err)) {
				throw err;
			}
		}

		await sleep(getRetryDelay(attempt), signal);
	}
};

/** Backs off exponentially, with jitter so that parts don't retry all at once */
const getRetryDelay = (attempt: number): number => {
	return Math.min(500 * 2 ** (attempt - 1), 8_000) * (0.5 + Math.random() * 0.5);
};

const sleep = (ms: number, signal: AbortSignal): Promise<void> => {
	return new Promise((resolve, reject) => {
		signal.throwIfAborted();

		const onAbort = () => {
			clearTimeout(timeout);
			reject(signal.reason);
		};

		const timeout = setTimeout(() => {
			signal.removeEventListener('abort', onAbort);
			resolve();
		}, ms);

		signal.addEventListener('abort', onAbort, { once: true });
	});
};
