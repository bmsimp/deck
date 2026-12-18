import { type ResourceOptions, Show, createResource, createSignal, onCleanup } from 'solid-js';

import { ok } from '@atcute/client';
import { createInfiniteQuery } from '@mary/solid-query';

import { type SignalizedConvo, getCachedConvo, mergeConvo } from '~/api/stores/convo';

import { describeGroupError } from '~/desktop/lib/messages/groups';
import {
	type JoinRequest,
	approveJoinRequest,
	getJoinRequests,
	markJoinRequestsRead,
	rejectJoinRequest,
} from '~/desktop/lib/messages/join-links';

import { Button } from '~/com/primitives/button';
import { IconButton } from '~/com/primitives/icon-button';

import List from '~/com/components/List';
import ProfileAvatar from '~/com/components/ProfileAvatar';
import TimeAgo from '~/com/components/TimeAgo';

import ArrowLeftIcon from '~/com/icons/baseline-arrow-left';

import { useChatPane } from '../contexts/chat';
import type { ViewKind, ViewParams } from '../contexts/router';
import { getChatName } from '../utils/chat';

/** Changes to the list that someone else, or another app, can make */
const REQUEST_EVENTS = new Set<string>([
	'chat.bsky.convo.defs#logIncomingJoinRequest',
	'chat.bsky.convo.defs#logApproveJoinRequest',
	'chat.bsky.convo.defs#logRejectJoinRequest',
	'chat.bsky.convo.defs#logWithdrawIncomingJoinRequest',
]);

const JoinRequestsView = ({ id }: ViewParams<ViewKind.JOIN_REQUESTS>) => {
	const { did, rpc, firehose, router } = useChatPane();

	const getInitialConvo = (): ResourceOptions<SignalizedConvo> => {
		const convo = getCachedConvo(did, id);
		return convo ? { initialValue: convo } : {};
	};

	const [convo] = createResource(async () => {
		const data = await ok(rpc.get('chat.bsky.convo.getConvo', { params: { convoId: id } }));
		return mergeConvo(did, data.convo);
	}, getInitialConvo());

	return (
		<>
			<div class="flex h-13 shrink-0 items-center gap-2 border-b border-divider px-4">
				<button
					title="Return to previous screen"
					onClick={router.back}
					class={/* @once */ IconButton({ edge: 'left' })}
				>
					<ArrowLeftIcon />
				</button>

				<p class="grow overflow-hidden text-ellipsis whitespace-nowrap text-base font-bold leading-5">
					Join requests
				</p>
			</div>

			<Show when={convo.latest} keyed>
				{(convo) => {
					const context = { rpc, convo };

					const [isPending, setIsPending] = createSignal(false);
					const [error, setError] = createSignal<string>();

					const requests = createInfiniteQuery(() => ({
						queryKey: ['listJoinRequests', did, convo.id] as const,
						queryFn: ({ pageParam }) => getJoinRequests(context, pageParam),
						initialPageParam: undefined as string | undefined,
						getNextPageParam: (last) => last.cursor,
						select: (data) => data.pages.flatMap((page) => page.requests),
					}));

					// Having the list open counts as seeing them, new ones included
					const markRead = () => void markJoinRequestsRead(context).catch(() => {});
					markRead();

					onCleanup(
						firehose.emitter.on('event', (event) => {
							if (event.convoId !== convo.id || !REQUEST_EVENTS.has(event.$type!)) {
								return;
							}

							requests.refetch();

							if (event.$type === 'chat.bsky.convo.defs#logIncomingJoinRequest') {
								markRead();
							}
						}),
					);

					const answer = async (request: JoinRequest, approve: boolean) => {
						const member = request.profile.did;

						setIsPending(true);
						setError();

						try {
							if (approve) {
								await approveJoinRequest(context, member);
							} else {
								await rejectJoinRequest(context, member);
							}

							await requests.refetch();
						} catch (err) {
							setError(describeGroupError(err));
						} finally {
							setIsPending(false);
						}
					};

					return (
						<div class="flex min-h-0 grow flex-col overflow-y-auto">
							<Show when={error()}>
								<p class="px-4 pt-3 text-de text-negative">{error()}</p>
							</Show>

							<List
								data={requests.data}
								error={requests.error}
								render={(request) => {
									const profile = request.profile;

									return (
										<div class="flex items-center gap-3 px-4 py-2">
											<div class="h-9 w-9 shrink-0 overflow-hidden rounded-full">
												<ProfileAvatar
													uid={profile.uid}
													did={profile.did}
													src={profile.avatar.value}
													labels={profile.labels.value}
													class="h-full w-full"
												/>
											</div>

											<div class="flex min-w-0 grow flex-col text-sm">
												<p class="overflow-hidden text-ellipsis whitespace-nowrap font-bold">
													{getChatName(profile)}
												</p>
												<p class="overflow-hidden text-ellipsis whitespace-nowrap text-muted-fg">
													{'@' + profile.handle.value}
													{' · '}
													<TimeAgo value={request.requestedAt}>
														{(relative, absolute) => <span title={absolute()}>{relative()}</span>}
													</TimeAgo>
												</p>
											</div>

											<button
												disabled={isPending()}
												onClick={() => answer(request, false)}
												class={/* @once */ Button({ variant: 'outline', size: 'xs' })}
											>
												Reject
											</button>
											<button
												disabled={isPending()}
												onClick={() => answer(request, true)}
												class={/* @once */ Button({ variant: 'primary', size: 'xs' })}
											>
												Approve
											</button>
										</div>
									);
								}}
								fallback={<p class="p-4 text-center text-sm text-muted-fg">Nobody is waiting to join.</p>}
								hasNextPage={requests.hasNextPage}
								isFetchingNextPage={requests.isFetching}
								onEndReached={() => requests.fetchNextPage()}
							/>
						</div>
					);
				}}
			</Show>
		</>
	);
};

export default JoinRequestsView;
