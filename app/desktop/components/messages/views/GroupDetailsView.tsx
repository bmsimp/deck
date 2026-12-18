import {
	type ResourceOptions,
	Show,
	createEffect,
	createResource,
	createSignal,
	lazy,
	on,
	onCleanup,
} from 'solid-js';

import { ok } from '@atcute/client';
import { createInfiniteQuery } from '@mary/solid-query';

import { type SignalizedConvo, getCachedConvo, mergeConvo } from '~/api/stores/convo';

import { openModal } from '~/com/globals/modals';

import { model } from '~/utils/input';

import {
	type GroupMember,
	checkGroupName,
	describeGroupError,
	getGroupMembers,
	getGroupPermissions,
	lockGroup,
	removeGroupMember,
	renameGroup,
	unlockGroup,
} from '~/desktop/lib/messages/groups';
import type { ConvoActionContext } from '~/desktop/lib/messages/requests';

import { Button } from '~/com/primitives/button';
import { IconButton } from '~/com/primitives/icon-button';
import { Input } from '~/com/primitives/input';

import List from '~/com/components/List';
import ProfileAvatar from '~/com/components/ProfileAvatar';

import ArrowLeftIcon from '~/com/icons/baseline-arrow-left';

import JoinLinkSection from '../components/JoinLinkSection';
import { openLeaveGroupDialog } from '../components/LeaveGroupDialog';
import { useChatPane } from '../contexts/chat';
import { ViewKind, type ViewParams } from '../contexts/router';
import { getChatName } from '../utils/chat';

const ConfirmDialog = lazy(() => import('~/com/components/dialogs/ConfirmDialog'));

const GroupDetailsView = ({ id }: ViewParams<ViewKind.GROUP_DETAILS>) => {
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
					Group details
				</p>
			</div>

			<Show when={convo.latest} keyed>
				{(convo) => {
					const context: ConvoActionContext = { rpc, firehose, convo };
					const permissions = () => getGroupPermissions(convo);

					const [isPending, setIsPending] = createSignal(false);
					const [error, setError] = createSignal<string>();

					const [name, setName] = createSignal(convo.name ?? '');
					const nameError = () => checkGroupName(name());
					const isRenamed = () => name().trim() !== convo.name;

					const members = createInfiniteQuery(() => ({
						queryKey: ['getConvoMembers', did, convo.id] as const,
						queryFn: ({ pageParam }) => getGroupMembers(context, pageParam),
						initialPageParam: undefined as string | undefined,
						getNextPageParam: (last) => last.cursor,
						select: (data) => data.pages.flatMap((page) => page.members),
					}));

					// People were added or removed, here or elsewhere
					createEffect(
						on(
							() => convo.memberCount,
							() => members.refetch(),
							{ defer: true },
						),
					);

					const run = async (action: () => Promise<void>) => {
						setIsPending(true);
						setError();

						try {
							await action();
						} catch (err) {
							setError(describeGroupError(err));
						} finally {
							setIsPending(false);
						}
					};

					const rename = () => {
						if (isRenamed() && nameError() === undefined) {
							run(() => renameGroup(context, name()));
						}
					};

					const confirmLock = () => {
						openModal(() => (
							<ConfirmDialog
								title="Lock this group?"
								body="Nobody will be able to send messages or react until you unlock it."
								confirmation="Lock"
								onConfirm={() => run(() => lockGroup(context))}
							/>
						));
					};

					const confirmRemove = (member: GroupMember) => {
						const memberName = getChatName(member.profile);

						openModal(() => (
							<ConfirmDialog
								title={`Remove ${memberName}?`}
								body={`${memberName} will be taken out of this group.`}
								confirmation="Remove"
								onConfirm={() =>
									run(async () => {
										await removeGroupMember(context, member.profile.did);
									})
								}
							/>
						));
					};

					// The conversation underneath closes itself too
					onCleanup(
						firehose.emitter.on('left', (convoId) => {
							if (convoId === convo.id) {
								router.back();
							}
						}),
					);

					onCleanup(
						firehose.emitter.on('event', (event) => {
							if (event.$type === 'chat.bsky.convo.defs#logLeaveConvo' && event.convoId === convo.id) {
								router.back();
							}
						}),
					);

					return (
						<div class="flex min-h-0 grow flex-col overflow-y-auto">
							<div class="flex shrink-0 flex-col gap-4 border-b border-divider p-4">
								<Show
									when={permissions().canEdit}
									fallback={<p class="break-words text-lg font-bold">{convo.name}</p>}
								>
									<div class="flex flex-col gap-2">
										<label class="flex flex-col gap-2">
											<span class="text-sm font-semibold text-muted-fg">Group name</span>
											<div class="flex gap-2">
												<input
													ref={model(name, setName)}
													disabled={isPending()}
													onKeyDown={(ev) => {
														if (ev.key === 'Enter') {
															ev.preventDefault();
															rename();
														}
													}}
													class={/* @once */ Input()}
												/>
												<button
													onClick={rename}
													disabled={isPending() || !isRenamed() || nameError() !== undefined}
													class={/* @once */ Button({ variant: 'primary' })}
												>
													Save
												</button>
											</div>
										</label>

										<Show when={isRenamed() && nameError()}>
											<p class="text-de text-negative">{nameError()}</p>
										</Show>
									</div>
								</Show>

								<p class="text-sm text-muted-fg">
									{(() => {
										const group = convo.group;
										return group ? `${group.memberCount} of ${group.memberLimit} members` : '';
									})()}
								</p>

								<Show when={convo.lockStatus !== 'unlocked'}>
									<p class="text-sm">
										{(() => {
											if (convo.lockStatus === 'locked-permanently') {
												return `This group is locked for good.`;
											}
											if (convo.group?.lockStatusModerationOverride) {
												return `This group was locked by moderators.`;
											}
											return `This group is locked.`;
										})()}
									</p>
								</Show>

								<div class="flex flex-wrap gap-2">
									<Show when={permissions().canEdit}>
										<button
											disabled={isPending()}
											onClick={() => router.to({ kind: ViewKind.ADD_GROUP_MEMBERS, id: convo.id })}
											class={/* @once */ Button({ variant: 'outline' })}
										>
											Add people
										</button>
									</Show>

									<Show when={permissions().canLock}>
										<button
											disabled={isPending()}
											onClick={confirmLock}
											class={/* @once */ Button({ variant: 'outline' })}
										>
											Lock group
										</button>
									</Show>

									<Show when={permissions().canUnlock}>
										<button
											disabled={isPending()}
											onClick={() => run(() => unlockGroup(context))}
											class={/* @once */ Button({ variant: 'outline' })}
										>
											Unlock group
										</button>
									</Show>

									<button
										disabled={isPending()}
										onClick={() => openLeaveGroupDialog(context)}
										class={/* @once */ Button({ variant: 'danger' })}
									>
										Leave group
									</button>
								</div>

								<Show when={error()}>
									<p class="text-de text-negative">{error()}</p>
								</Show>
							</div>

							<Show when={permissions().isOwner}>
								<JoinLinkSection convo={convo} />
							</Show>

							<p class="px-4 pb-1 pt-3 text-sm font-semibold text-muted-fg">Members</p>

							<List
								data={members.data}
								error={members.error}
								render={(member) => {
									const profile = member.profile;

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
												</p>
											</div>

											<Show when={member.role === 'owner'}>
												<span class="shrink-0 text-de font-medium text-muted-fg">Owner</span>
											</Show>

											<Show when={permissions().canRemoveMembers && member.profile.did !== did}>
												<button
													disabled={isPending()}
													onClick={() => confirmRemove(member)}
													class={/* @once */ Button({ variant: 'outline', size: 'xs' })}
												>
													Remove
												</button>
											</Show>
										</div>
									);
								}}
								hasNextPage={members.hasNextPage}
								isFetchingNextPage={members.isFetching}
								onEndReached={() => members.fetchNextPage()}
							/>
						</div>
					);
				}}
			</Show>
		</>
	);
};

export default GroupDetailsView;
