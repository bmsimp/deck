import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Client } from '@atcute/client';
import type { Did } from '@atcute/lexicons';
import { TokenRefreshError } from '@atcute/oauth-browser-client';

import {
	VideoUploadError,
	type VideoUploadProgress,
	getVideoUploadErrorMessage,
	uploadVideo,
} from './upload-video';

const ALICE: Did = 'did:plc:alicealicealicealicealic';
const PART_SIZE = 10_000_000;

const realSetTimeout = setTimeout;

const VIDEO_BLOB = {
	$type: 'blob',
	ref: { $link: 'bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku' },
	mimeType: 'video/mp4',
	size: 1234,
};

interface Call {
	method: string;
	params: URLSearchParams;
	token: string | null;
	type: string | null;
	body: any;
}

type Handler = (call: Call) => unknown;

const fail = (status: number, error: string, message = error) =>
	Response.json({ error, message }, { status });

/** Everything sent to the video service, and to the PDS by `pds`. */
let calls: Call[];
/** Replies of the video service, by method. */
let service: Record<string, Handler>;

const called = (method: string) => calls.filter((call) => call.method === method);

const reply = async (url: URL, headers: Headers, body: any): Promise<Response> => {
	const method = url.pathname.replace('/xrpc/', '');
	const call: Call = {
		method,
		params: url.searchParams,
		token: headers.get('authorization')?.replace('Bearer ', '') ?? null,
		type: headers.get('content-type'),
		body,
	};

	calls.push(call);

	const result = await service[method](call);
	return result instanceof Response ? result : Response.json(result);
};

/** The browser API for uploads that report progress, in front of the fake service. */
class FakeXHR {
	upload: { onprogress?: (ev: { loaded: number }) => void } = {};
	onload?: () => void;
	onerror?: () => void;
	onabort?: () => void;
	status = 0;
	responseText = '';

	#url!: URL;
	#headers = new Headers();
	#aborted = false;

	open(_method: string, url: string) {
		this.#url = new URL(url);
	}
	setRequestHeader(name: string, value: string) {
		this.#headers.set(name, value);
	}
	abort() {
		this.#aborted = true;
		this.onabort?.();
	}
	async send(body: Blob) {
		try {
			this.upload.onprogress?.({ loaded: body.size / 2 });
			const response = await reply(this.#url, this.#headers, body);
			const text = await response.text();

			if (!this.#aborted) {
				this.status = response.status;
				this.responseText = text;
				this.upload.onprogress?.({ loaded: body.size });
				this.onload?.();
			}
		} catch {
			if (!this.#aborted) {
				this.onerror?.();
			}
		}
	}
}

const createAgent = () => {
	let count = 0;

	return {
		getPds: () => 'https://pds.test',
		rpc: new Client({
			handler: async (pathname) => {
				const url = new URL(pathname, 'https://pds.test');
				calls.push({
					method: 'getServiceAuth',
					params: url.searchParams,
					token: null,
					type: null,
					body: null,
				});

				return Response.json({ token: `${url.searchParams.get('lxm')}#${++count}` });
			},
		}),
	};
};

const createVideo = (size: number) => {
	const bytes = new Uint8Array(size);
	// Mark where each part starts, to tell them apart
	for (let i = 0; i * PART_SIZE < size; i++) {
		bytes[i * PART_SIZE] = i + 1;
	}

	return new File([bytes], 'cat.mp4', { type: 'video/mp4' });
};

/** Uploads with a fast clock, so that polling and retries don't take real time. */
const run = async (file: File, options: { signal?: AbortSignal; agent?: any } = {}) => {
	const progress: VideoUploadProgress[] = [];

	let settled = false;
	const promise = uploadVideo({
		agent: options.agent ?? createAgent(),
		did: ALICE,
		file,
		signal: options.signal ?? new AbortController().signal,
		onProgress: (next) => progress.push(next),
	});
	const done = () => (settled = true);
	promise.then(done, done);

	for (let i = 0; i < 5_000 && !settled; i++) {
		await vi.advanceTimersByTimeAsync(500);
		await new Promise((resolve) => realSetTimeout(resolve, 0));
	}

	expect(settled).toBe(true);
	return { blob: await promise, progress };
};

const job = (state: string, rest: object = {}) => ({ jobId: 'job', did: ALICE, state, ...rest });

beforeEach(() => {
	const uploaded = new Set<number>();

	calls = [];
	service = {
		'app.bsky.video.getUploadLimits': () => ({ canUpload: true }),
		'app.bsky.video.uploadVideo': () => ({ jobStatus: job('JOB_STATE_CREATED') }),
		'app.bsky.video.startUpload': ({ body }) => ({
			jobId: 'upload',
			partSizeBytes: PART_SIZE,
			partCount: Math.ceil(body.sizeBytes / PART_SIZE),
			expiresAt: '2026-12-18T00:00:00Z',
		}),
		'app.bsky.video.uploadPart': ({ params, body }) => {
			uploaded.add(+params.get('partNumber')!);
			return { partNumber: +params.get('partNumber')!, sizeBytes: body.size };
		},
		'app.bsky.video.getUploadStatus': () => ({
			jobId: 'upload',
			partSizeBytes: PART_SIZE,
			partCount: 3,
			receivedParts: [...uploaded],
			expiresAt: '2026-12-18T00:00:00Z',
			state: 'created',
		}),
		'app.bsky.video.finishUpload': () => ({
			completedJobId: 'job',
			jobStatus: job('JOB_STATE_CREATED'),
		}),
		'app.bsky.video.abortUpload': () => ({ state: 'aborted' }),
		'app.bsky.video.getJobStatus': () => ({ jobStatus: job('JOB_STATE_COMPLETED', { blob: VIDEO_BLOB }) }),
	};

	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	vi.stubGlobal('XMLHttpRequest', FakeXHR);
	vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
		const request = new Request(input, init);
		const text = await request.text();

		return reply(new URL(request.url), request.headers, text ? JSON.parse(text) : null);
	});
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('a short clip', () => {
	it('is sent in one request, and gives the processed video', async () => {
		const states = [
			job('JOB_STATE_ENCODING', { progress: 40 }),
			job('JOB_STATE_COMPLETED', { blob: VIDEO_BLOB }),
		];
		service['app.bsky.video.getJobStatus'] = () => ({ jobStatus: states.shift() });

		const { blob, progress } = await run(createVideo(1_000));

		expect(blob).toEqual(VIDEO_BLOB);

		const [upload] = called('app.bsky.video.uploadVideo');
		expect(upload.params.get('did')).toBe(ALICE);
		expect(upload.params.get('name')).toMatch(/^[\w-]+\.mp4$/);
		expect(upload.type).toBe('video/mp4');
		expect(upload.body.size).toBe(1_000);
		expect(called('app.bsky.video.startUpload')).toHaveLength(0);

		expect(progress).toContainEqual({ stage: 'uploading', progress: 0.5 });
		expect(progress).toContainEqual({ stage: 'uploading', progress: 1 });
		expect(progress).toContainEqual({ stage: 'processing', progress: 0.4 });
	});

	it('uses tokens for the video service and for the PDS', async () => {
		await run(createVideo(1_000));

		const tokens = called('getServiceAuth').map(({ params }) => [params.get('aud'), params.get('lxm')]);
		expect(tokens).toEqual([
			['did:web:video.bsky.app', 'app.bsky.video.getUploadLimits'],
			['did:web:pds.test', 'com.atproto.repo.uploadBlob'],
		]);
		expect(called('getServiceAuth')[1].params.get('exp')).toMatch(/^\d+$/);

		expect(called('app.bsky.video.getUploadLimits')[0].token).toBe('app.bsky.video.getUploadLimits#1');
		expect(called('app.bsky.video.uploadVideo')[0].token).toBe('com.atproto.repo.uploadBlob#2');
	});

	it('accepts a job status that is not wrapped, even as an error', async () => {
		// The service recognizes a video it already has
		service['app.bsky.video.uploadVideo'] = () =>
			Response.json(job('JOB_STATE_COMPLETED', { error: 'already_exists' }), { status: 409 });

		expect((await run(createVideo(1_000))).blob).toEqual(VIDEO_BLOB);
	});

	it('is sent again when the service is busy', async () => {
		let attempts = 0;
		service['app.bsky.video.uploadVideo'] = () => {
			return ++attempts === 1 ? fail(503, 'ServiceOverloaded') : job('JOB_STATE_CREATED');
		};

		await run(createVideo(1_000));
		expect(called('app.bsky.video.uploadVideo')).toHaveLength(2);
	});

	it('is not uploaded again for the same account', async () => {
		const video = createVideo(1_000);

		await run(video);
		await run(video);

		expect(called('app.bsky.video.uploadVideo')).toHaveLength(1);
	});

	it('keeps checking on the video when the connection drops', async () => {
		let attempts = 0;
		const getJobStatus = service['app.bsky.video.getJobStatus'];
		service['app.bsky.video.getJobStatus'] = (call) => {
			if (++attempts < 3) {
				throw new TypeError('network');
			}
			return getJobStatus(call);
		};

		expect((await run(createVideo(1_000))).blob).toEqual(VIDEO_BLOB);
	});
});

describe('a large video', () => {
	it('is sent in parts that add up to the file', async () => {
		const { blob, progress } = await run(createVideo(25_000_000));

		expect(blob).toEqual(VIDEO_BLOB);
		expect(called('app.bsky.video.uploadVideo')).toHaveLength(0);
		expect(called('app.bsky.video.startUpload')[0].body).toMatchObject({
			sizeBytes: 25_000_000,
			mimeType: 'video/mp4',
		});

		const parts = await Promise.all(
			called('app.bsky.video.uploadPart').map(async ({ params, type, body }) => [
				params.get('jobId'),
				params.get('partNumber'),
				type,
				body.size,
				new Uint8Array(await body.slice(0, 1).arrayBuffer())[0],
			]),
		);

		expect(parts).toEqual([
			['upload', '1', 'application/octet-stream', 10_000_000, 1],
			['upload', '2', 'application/octet-stream', 10_000_000, 2],
			['upload', '3', 'application/octet-stream', 5_000_000, 3],
		]);
		expect(called('app.bsky.video.getJobStatus')[0].params.get('jobId')).toBe('job');

		const uploading = progress.filter((item) => item.stage === 'uploading');
		expect(uploading.at(-1)).toEqual({ stage: 'uploading', progress: 1 });
	});

	it('sends a part again when the service is busy', async () => {
		const uploadPart = service['app.bsky.video.uploadPart'];
		let failed = false;
		service['app.bsky.video.uploadPart'] = (call) => {
			if (call.params.get('partNumber') === '2' && !failed) {
				failed = true;
				return fail(503, 'ServiceOverloaded');
			}
			return uploadPart(call);
		};

		await run(createVideo(25_000_000));

		const parts = called('app.bsky.video.uploadPart').map(({ params }) => params.get('partNumber'));
		expect(parts.sort()).toEqual(['1', '2', '2', '3']);
	});

	it('gets a new token when the service rejects the old one', async () => {
		const uploadPart = service['app.bsky.video.uploadPart'];
		service['app.bsky.video.uploadPart'] = (call) =>
			call.token === 'com.atproto.repo.uploadBlob#2' ? fail(401, 'AuthRequired') : uploadPart(call);

		expect((await run(createVideo(25_000_000))).blob).toEqual(VIDEO_BLOB);
	});

	it('sends the parts that the service turns out to be missing', async () => {
		let finishes = 0;
		const finishUpload = service['app.bsky.video.finishUpload'];
		const getUploadStatus = service['app.bsky.video.getUploadStatus'];
		service['app.bsky.video.finishUpload'] = (call) =>
			++finishes === 1 ? fail(400, 'MissingParts') : finishUpload(call);
		service['app.bsky.video.getUploadStatus'] = (call) => ({
			...(getUploadStatus(call) as object),
			receivedParts: [1, 3],
		});

		await run(createVideo(25_000_000));

		const parts = called('app.bsky.video.uploadPart').map(({ params }) => params.get('partNumber'));
		expect(parts).toEqual(['1', '2', '3', '2']);
	});

	it('continues when the upload finished but the reply got lost', async () => {
		service['app.bsky.video.finishUpload'] = () => fail(502, 'UpstreamFailure');
		service['app.bsky.video.getUploadStatus'] = () => ({
			state: 'completed',
			receivedParts: [1, 2, 3],
			completedJobId: 'job',
			jobStatus: job('JOB_STATE_CREATED'),
		});

		expect((await run(createVideo(25_000_000))).blob).toEqual(VIDEO_BLOB);
		expect(called('app.bsky.video.finishUpload')).toHaveLength(1);
	});

	it('gives up when the upload never finishes', async () => {
		service['app.bsky.video.finishUpload'] = () => fail(409, 'UploadNotReady');
		service['app.bsky.video.getUploadStatus'] = () => ({ state: 'finishing', receivedParts: [1, 2, 3] });

		await expect(run(createVideo(25_000_000))).rejects.toThrow(/taking too long/);
	});

	it('releases the upload when it is canceled', async () => {
		const controller = new AbortController();
		service['app.bsky.video.uploadPart'] = () => {
			controller.abort();
			return new Promise(() => {});
		};

		await expect(run(createVideo(25_000_000), { signal: controller.signal })).rejects.toThrow();

		expect(called('app.bsky.video.abortUpload').map(({ body }) => body)).toEqual([{ jobId: 'upload' }]);
		expect(called('app.bsky.video.finishUpload')).toHaveLength(0);
	});

	it('tries again to release the upload', async () => {
		let attempts = 0;
		service['app.bsky.video.uploadPart'] = () => fail(400, 'InvalidRequest');
		service['app.bsky.video.abortUpload'] = () => {
			return ++attempts === 1 ? fail(503, 'ServiceOverloaded') : { state: 'aborted' };
		};

		await expect(run(createVideo(25_000_000))).rejects.toThrow();
		for (let i = 0; i < 20 && attempts < 2; i++) {
			await vi.advanceTimersByTimeAsync(500);
			await new Promise((resolve) => realSetTimeout(resolve, 0));
		}

		expect(attempts).toBe(2);
	});

	it('releases the upload when a part keeps failing', async () => {
		service['app.bsky.video.uploadPart'] = () => fail(400, 'PartSizeMismatch', 'Wrong size');

		await expect(run(createVideo(25_000_000))).rejects.toThrow('Wrong size');
		expect(called('app.bsky.video.abortUpload')).toHaveLength(1);
	});
});

describe('a video that is turned down', () => {
	it('says why the account cannot upload', async () => {
		service['app.bsky.video.getUploadLimits'] = () => ({
			canUpload: false,
			message: 'Confirm your email address to upload videos',
		});

		await expect(run(createVideo(1_000))).rejects.toThrow('Confirm your email address to upload videos');
		expect(called('app.bsky.video.uploadVideo')).toHaveLength(0);
	});

	it('is not sent when it is over what is left for today', async () => {
		service['app.bsky.video.getUploadLimits'] = () => ({ canUpload: true, remainingDailyBytes: 999 });

		await expect(run(createVideo(1_000))).rejects.toThrow(/left to upload today/);
		expect(called('app.bsky.video.uploadVideo')).toHaveLength(0);
	});

	it.each([
		[{ failureCode: 'validation_failure', error: 'video_too_long' }, 'too long'],
		[
			{ failureCode: 'pds_upload_unsupported_blob_size' },
			`account's server doesn't accept videos this large`,
		],
		[{ error: 'whatever' }, 'could not be processed'],
	])('says why processing failed: %o', async (failure, message) => {
		service['app.bsky.video.getJobStatus'] = () => ({ jobStatus: job('JOB_STATE_FAILED', failure) });

		await expect(run(createVideo(1_000))).rejects.toThrow(message);
	});

	it('stops waiting for processing when it is canceled', async () => {
		const controller = new AbortController();
		service['app.bsky.video.getJobStatus'] = () => {
			controller.abort();
			return { jobStatus: job('JOB_STATE_ENCODING') };
		};

		await expect(run(createVideo(1_000), { signal: controller.signal })).rejects.toThrow();
		expect(called('app.bsky.video.getJobStatus')).toHaveLength(1);
	});
});

describe('the message for a failed upload', () => {
	it.each([
		[new VideoUploadError('This video is too long'), 'This video is too long'],
		[new TypeError('Failed to fetch'), 'Check your internet connection and try again'],
		[new TokenRefreshError(ALICE, 'session deleted'), 'Account session has expired, please sign in again'],
	])('tells problems apart: %s', (err, message) => {
		expect(getVideoUploadErrorMessage(err)).toBe(message);
	});
});
