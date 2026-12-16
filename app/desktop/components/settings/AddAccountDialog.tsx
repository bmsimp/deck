import { batch, createEffect, createSignal, lazy } from 'solid-js';

import { ClientResponseError } from '@atcute/client';
import { getPdsEndpoint } from '@atcute/identity';
import type { Did } from '@atcute/lexicons';
import { OAuthResponseError, ResolverError } from '@atcute/oauth-browser-client';
import { createMutation } from '@mary/solid-query';

import { MultiagentError } from '~/api/classes/multiagent';
import { getDidInfo } from '~/api/did';
import { multiagent } from '~/api/globals/agent';
import { DEFAULT_DATA_SERVERS } from '~/api/globals/defaults';
import { OAuthUnsupportedError, isOAuthSupported, parseOAuthTarget, startOAuthLogin } from '~/api/oauth';
import { getProfile, getProfileKey } from '~/api/queries/get-profile';
import { formatQueryError } from '~/api/utils/misc';

import { closeModal, openModal, useModalState } from '~/com/globals/modals';

import { model, mutationAutofocus, refs } from '~/utils/input';

import { Button } from '~/com/primitives/button';
import { DialogActions, DialogBody, DialogHeader, DialogRoot, DialogTitle } from '~/com/primitives/dialog';
import { Input } from '~/com/primitives/input';

import DialogOverlay from '~/com/components/dialogs/DialogOverlay';

import EditIcon from '~/com/icons/baseline-edit';
import GlobeIcon from '~/com/icons/baseline-globe';

const ChooseServiceDialog = lazy(() => import('./ChooseServiceDialog'));

const APP_PASSWORD_LINK = 'https://bsky.app/settings/app-passwords';

const enum Steps {
	OAUTH,
	IDENTIFIER,
	PASSWORD,
}

const formatEmailOtpCode = (code: string) => {
	let str = code.toUpperCase();

	if (!code.includes('-')) {
		str = str.slice(0, 5) + '-' + str.slice(5);
	}

	return str;
};

const formatOAuthStartError = (err: unknown): string => {
	if (err instanceof OAuthUnsupportedError) {
		return err.message + `. Use an app password instead.`;
	}

	if (err instanceof ResolverError) {
		return `We can't find your account`;
	}

	if (err instanceof OAuthResponseError) {
		return (
			`Your server rejected the sign-in request: ` + (err.description ?? err.error ?? `HTTP ${err.status}`)
		);
	}

	return formatQueryError(err);
};

const isOtpError = (err: unknown): boolean => {
	return (
		err instanceof ClientResponseError &&
		(err.error === 'AuthFactorTokenRequired' || err.message.includes('Token is invalid'))
	);
};

const AddAccountDialog = () => {
	const { disableBackdropClose } = useModalState();

	const [step, setStep] = createSignal(Steps.OAUTH);
	const [tfaRequired, setTfaRequired] = createSignal(false);

	const [service, setService] = createSignal(DEFAULT_DATA_SERVERS[0]);

	const [identifier, setIdentifier] = createSignal('');
	const [password, setPassword] = createSignal('');
	const [code, setCode] = createSignal('');

	const loginMutation = createMutation((queryClient) => {
		return {
			mutationFn: async () => {
				const $identifier = identifier().trim();
				const $password = password();
				const $service = service();
				const $code = tfaRequired() ? code().trim() : undefined;

				const uid = await multiagent.login({
					service: $service.url,
					identifier: $identifier,
					password: $password,
					code: $code,
				});

				return uid;
			},
			onSuccess(uid: Did) {
				closeModal();

				// Invalidate any queries involving this DID,
				// in the case that we're signing in to an already added account.
				queryClient.invalidateQueries({
					predicate: (query) => {
						const key = query.queryKey;
						return key.length >= 2 && key[1] === uid && !(key[0] as string).includes('/');
					},
				});

				// Fetch the profile while we're at it,
				// let's set the GC time to 1 minute just in case.
				queryClient.fetchQuery({
					queryKey: getProfileKey(uid, uid),
					queryFn: getProfile,
					gcTime: 60 * 1_000,
				});
			},
			onError(err) {
				if (err instanceof ClientResponseError && err.error === 'AuthFactorTokenRequired') {
					setTfaRequired(true);
				}
			},
		};
	});

	const oauthMutation = createMutation(() => {
		return {
			mutationFn: async () => {
				const target = parseOAuthTarget(identifier());
				if (!target) {
					throw new Error(`Enter a handle, DID or PDS URL`);
				}

				// Adding another account shouldn't silently reuse the browser's
				// existing session with the authorization server.
				const prompt = multiagent.accounts.length > 0 ? 'login' : undefined;

				// Redirects the page away on success.
				return await startOAuthLogin({ target, prompt });
			},
		};
	});

	const pdsMutation = createMutation(() => {
		return {
			mutationFn: async ({ ident }: { ident: string }) => {
				const didDoc = await getDidInfo(ident);

				const pds = getPdsEndpoint(didDoc);
				if (!pds) {
					throw new Error(`No PDS found`);
				}

				const url = new URL(pds);
				const host = url.host;
				const isBskySocial = host.endsWith('.host.bsky.network');

				setService({
					name: !isBskySocial ? host : 'Bluesky Social',
					url: pds,
				});

				setStep(Steps.PASSWORD);
			},
		};
	});

	const handleSubmit = (ev: SubmitEvent) => {
		const form = new FormData(ev.currentTarget as HTMLFormElement, ev.submitter);
		const $step = step();

		ev.preventDefault();

		if ($step === Steps.OAUTH) {
			oauthMutation.mutate();
		} else if ($step === Steps.IDENTIFIER) {
			const noResolution = form.has('no_resolution');

			// Normalize identifier
			const $identifier = identifier().trim().replace(/^@/, '');
			setIdentifier($identifier);

			if (noResolution || $identifier.indexOf('@') > 0) {
				// Email login
				setService(DEFAULT_DATA_SERVERS[0]);
				setStep(Steps.PASSWORD);
			} else {
				// Handle/DID login
				pdsMutation.mutate({ ident: $identifier });
			}
		} else if ($step === Steps.PASSWORD) {
			// Normalize OTP code
			const $code = code();
			if ($code !== '') {
				setCode(formatEmailOtpCode($code));
			}

			loginMutation.mutate();
		}
	};

	createEffect(() => {
		disableBackdropClose.value = loginMutation.isPending || oauthMutation.isPending;
	});

	return (
		<DialogOverlay>
			<form onSubmit={handleSubmit} class={/* @once */ DialogRoot({ size: 'sm' })}>
				<div class={/* @once */ DialogHeader()}>
					<h1 class={/* @once */ DialogTitle()}>Add new account</h1>
				</div>

				{(() => {
					const $step = step();

					if ($step === Steps.OAUTH) {
						return (
							<fieldset disabled={oauthMutation.isPending} class="contents">
								<div class={/* @once */ DialogBody({ class: 'flex flex-col gap-2' })}>
									<label class="block">
										<span class="mb-2 block text-sm font-medium leading-6">
											Bluesky handle, DID or PDS URL
										</span>
										<input
											ref={refs(model(identifier, setIdentifier), mutationAutofocus(oauthMutation))}
											name="username"
											type="text"
											required
											pattern=".*\S+.*"
											placeholder="you.bsky.social"
											autocomplete="username"
											class={/* @once */ Input()}
										/>
									</label>

									<p class="text-de text-muted-fg">
										You'll be sent to your account's server to sign in, then brought back here.
									</p>

									<p class="text-de text-red-500 empty:hidden">
										{(() => {
											const error: unknown = oauthMutation.error;

											if (!error) {
												if (!isOAuthSupported()) {
													return formatOAuthStartError(new OAuthUnsupportedError());
												}

												return;
											}

											return formatOAuthStartError(error);
										})()}
									</p>

									<button
										type="button"
										onClick={() => {
											oauthMutation.reset();
											setStep(Steps.IDENTIFIER);
										}}
										class="self-start text-de text-accent hover:underline disabled:pointer-events-none disabled:opacity-50"
									>
										Use an app password instead
									</button>
								</div>
							</fieldset>
						);
					}

					if ($step === Steps.IDENTIFIER) {
						return (
							<fieldset disabled={pdsMutation.isPending} class="contents">
								<div class={/* @once */ DialogBody({ class: 'flex flex-col gap-2' })}>
									<label class="block">
										<span class="mb-2 block text-sm font-medium leading-6">
											Bluesky handle, DID or email address
										</span>
										<input
											ref={refs(model(identifier, setIdentifier), mutationAutofocus(pdsMutation))}
											name="username"
											type="text"
											required
											pattern=".*\S+.*"
											placeholder="you.bsky.social"
											autocomplete="username"
											class={/* @once */ Input()}
										/>

										<button
											type="button"
											name="no_resolution"
											onClick={(ev) => {
												// implicit form submissions uses the first submit
												// button available, and that's annoying.
												const target = ev.currentTarget;

												target.type = 'submit';

												// can't be done in one tick, for some reason
												setTimeout(() => {
													// reset the type first because lmao
													target.type = 'button';
													target.click();
												}, 0);
											}}
											class="mt-2 text-de text-accent hover:underline disabled:pointer-events-none disabled:opacity-50"
										>
											Continue without automatic service resolution
										</button>

										<button
											type="button"
											onClick={() => {
												pdsMutation.reset();
												setStep(Steps.OAUTH);
											}}
											class="mt-2 block text-de text-accent hover:underline disabled:pointer-events-none disabled:opacity-50"
										>
											Sign in with Bluesky instead
										</button>
									</label>

									<p class="text-de text-red-500 empty:hidden">
										{(() => {
											const error: unknown = pdsMutation.error;

											if (!error) {
												return;
											}

											if (error instanceof ClientResponseError) {
												const err = error.error;

												if (error.message === 'Unable to resolve handle') {
													return `We can't find your account`;
												}

												if (err === 'InvalidRequest') {
													return `Invalid identifier`;
												}
											}

											return formatQueryError(error);
										})()}
									</p>

									<div hidden>
										<input ref={model(password, setPassword)} type="password" />
									</div>
								</div>
							</fieldset>
						);
					}

					if ($step === Steps.PASSWORD) {
						const goBack = () => {
							batch(() => {
								setStep(Steps.IDENTIFIER);
								setTfaRequired(false);

								setPassword('');
								setCode('');

								loginMutation.reset();
							});
						};

						return (
							<fieldset disabled={loginMutation.isPending} class="contents">
								<div class={/* @once */ DialogBody({ scrollable: true, class: 'flex flex-col gap-4' })}>
									<p class="break-words text-sm">
										Signing in as <b>{identifier()}</b>{' '}
										<span class="text-muted-fg">
											(
											<button
												type="button"
												onClick={goBack}
												class="text-accent hover:underline disabled:pointer-events-none disabled:opacity-50"
											>
												not you?
											</button>
											)
										</span>
									</p>

									<div>
										<span class="mb-2 block text-sm font-medium leading-6">Service</span>

										<button
											type="button"
											onClick={() => {
												openModal(() => (
													<ChooseServiceDialog serviceUri={/* @once */ service().url} onSubmit={setService} />
												));
											}}
											class="flex h-9 w-full items-center rounded-md border border-input text-left text-sm outline-2 -outline-offset-1 outline-accent hover:bg-secondary/30 hover:text-secondary-fg focus-visible:outline disabled:pointer-events-none disabled:opacity-50"
										>
											<div class="grid w-9 shrink-0 place-items-center">
												<GlobeIcon class="text-base text-muted-fg" />
											</div>

											<span class="grow">{service().name}</span>

											<div class="grid w-9 shrink-0 place-items-center">
												<EditIcon class="text-base" />
											</div>
										</button>
									</div>

									<label class="block">
										<span class="mb-2 block text-sm font-medium leading-6 text-primary">Password</span>
										<input
											ref={refs(model(password, setPassword), (node) => {
												createEffect((first: boolean) => {
													const error = loginMutation.error;
													const hasError = error && !isOtpError(error);

													if (hasError || first) {
														node.focus();
													}

													return false;
												}, true);
											})}
											type="password"
											required
											placeholder="Password"
											class={/* @once */ Input()}
										/>

										{!tfaRequired() && (
											<p class="mt-2 text-de text-muted-fg">
												Using an app password is recommended.{' '}
												<a target="_blank" href={APP_PASSWORD_LINK} class="text-accent hover:underline">
													Get one here
												</a>
												. To use direct messages, the app password needs "DM access".
											</p>
										)}
									</label>

									{tfaRequired() && (
										<label class="mb-px block">
											<span class="mb-2 block text-sm font-medium leading-6 text-primary">One-time code</span>

											<input
												ref={refs(model(code, setCode), (node) => {
													createEffect((first: boolean) => {
														const error = loginMutation.error;
														const hasError = error && isOtpError(error);

														if (hasError || first) {
															node.focus();
														}

														return false;
													}, true);
												})}
												type="text"
												required
												autocomplete="one-time-code"
												pattern="[a-zA-Z0-9]{5}-?[a-zA-Z0-9]{5}"
												placeholder="AAAAA-BBBBB"
												class={/* @once */ Input()}
											/>
										</label>
									)}

									<p class="text-de text-red-500 empty:hidden">
										{(() => {
											let error: unknown = loginMutation.error;

											if (!error) {
												return;
											}

											if (error instanceof MultiagentError && error.cause) {
												error = error.cause;
											}

											if (error instanceof ClientResponseError) {
												const err = error.error;

												if (err === 'AuthenticationRequired') {
													return `Invalid identifier or password`;
												}
												if (err === 'AccountTakedown') {
													return `Account has been taken down`;
												}

												if (err === 'AuthFactorTokenRequired') {
													return;
												}
												if (error.message.includes('Token is invalid')) {
													return `Incorrect one-time code`;
												}
											}

											return formatQueryError(error);
										})()}
									</p>
								</div>
							</fieldset>
						);
					}
				})()}

				<fieldset
					disabled={loginMutation.isPending || oauthMutation.isPending}
					class={/* @once */ DialogActions()}
				>
					<button type="button" onClick={closeModal} class={/* @once */ Button({ variant: 'ghost' })}>
						Cancel
					</button>

					<button
						type="submit"
						disabled={pdsMutation.isPending}
						class={/* @once */ Button({ variant: 'primary' })}
					>
						{(() => {
							const $step = step();

							if ($step === Steps.OAUTH) {
								return oauthMutation.isPending ? 'Redirecting...' : 'Sign in with Bluesky';
							}

							return $step === Steps.IDENTIFIER ? 'Continue' : 'Sign in';
						})()}
					</button>
				</fieldset>
			</form>
		</DialogOverlay>
	);
};

export default AddAccountDialog;
