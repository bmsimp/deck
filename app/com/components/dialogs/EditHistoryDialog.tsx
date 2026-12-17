import { type JSX, createMemo } from 'solid-js';

import { createQuery } from '@mary/solid-query';

import { ContextContentList, getModerationUI } from '~/api/moderation';
import { moderatePostVersion } from '~/api/moderation/entities/post';
import {
	PostVersionsNotFoundError,
	getPostVersions,
	getPostVersionsKey,
} from '~/api/queries/get-post-versions';
import type { SignalizedPost } from '~/api/stores/posts';
import type { EditHistoryCount, EditHistorySegment, EditHistoryVersion } from '~/api/utils/edit-history';

import { formatAbsDateTime } from '~/utils/intl/time';

import { closeModal } from '../../globals/modals';
import { getModerationOptions } from '../../globals/shared';
import CloseIcon from '../../icons/baseline-close';
import { DialogBody, DialogHeader, DialogRoot, DialogTitle } from '../../primitives/dialog';
import { IconButton } from '../../primitives/icon-button';
import CircularProgress from '../CircularProgress';
import { LINK_EXTERNAL, LINK_PROFILE, LINK_TAG, type Linking, useLinking } from '../Link';
import ContentWarning from '../moderation/ContentWarning';
import GenericErrorView from '../views/GenericErrorView';

import DialogOverlay from './DialogOverlay';

export interface EditHistoryDialogProps {
	/** Expected to be static */
	post: SignalizedPost;
}

const EditHistoryDialog = (props: EditHistoryDialogProps) => {
	const post = props.post;

	const history = createQuery(() => {
		return {
			queryKey: getPostVersionsKey(post.uri, post.cid.value),
			queryFn: getPostVersions,
		};
	});

	return (
		<DialogOverlay>
			<div class={/* @once */ DialogRoot({ size: 'md', fullHeight: true })}>
				<div class={/* @once */ DialogHeader({ divider: true })}>
					<button title="Close dialog" onClick={closeModal} class={/* @once */ IconButton({ edge: 'left' })}>
						<CloseIcon />
					</button>

					<h1 class={/* @once */ DialogTitle()}>Edit history</h1>
				</div>

				<div class={/* @once */ DialogBody({ padded: false, scrollable: true, class: 'flex flex-col' })}>
					{(() => {
						if (history.isSuccess) {
							return (
								<ol class="flex flex-col">
									{history.data.map((version) => (
										<VersionItem post={post} version={version} />
									))}
								</ol>
							);
						}

						if (history.isError) {
							const error = history.error;

							if (error instanceof PostVersionsNotFoundError) {
								return <p class="px-4 py-6 text-sm text-muted-fg">{error.message}</p>;
							}

							return <GenericErrorView error={error} onRetry={() => history.refetch()} />;
						}

						return (
							<div class="grid h-13 place-items-center">
								<CircularProgress />
							</div>
						);
					})()}
				</div>
			</div>
		</DialogOverlay>
	);
};

export default EditHistoryDialog;

interface VersionItemProps {
	post: SignalizedPost;
	version: EditHistoryVersion;
}

const VersionItem = ({ post, version }: VersionItemProps) => {
	// The versions come from the signed-out AppView, so the account's own view of the post moderates them
	const ui = createMemo(() => {
		const causes = moderatePostVersion(post, version.record, getModerationOptions(post.uid));
		return getModerationUI(causes, ContextContentList);
	});

	return (
		<li class="flex flex-col gap-2 border-b border-divider px-4 py-3 last:border-b-0">
			<p class="text-de text-muted-fg">
				<span class="font-bold text-primary">{version.label}</span>
				<span aria-hidden="true" class="px-1">
					·
				</span>
				<span>{formatAbsDateTime(version.time)}</span>
			</p>

			{version.notes.map((note) => (
				<p class="text-de italic text-muted-fg">{note}</p>
			))}

			<ContentWarning
				ui={ui()}
				innerClass="mt-3"
				children={
					<>
						<div
							// Opening a profile or a tag goes to the column, so the dialog is put away
							onClick={(ev) => (ev.target as Element).closest('[role=button]') && closeModal()}
							class="whitespace-pre-wrap break-words text-sm empty:hidden"
						>
							<VersionText segments={version.segments} />
						</div>

						{version.altTexts.length > 0 && (
							<ul class="mt-2 flex flex-col gap-1 text-de">
								{version.altTexts.map(({ number, alt }) => (
									<li class="break-words">
										<span class="font-medium">Image {number} alt text: </span>
										<span class="text-muted-fg">{alt || <i>none</i>}</span>
									</li>
								))}
							</ul>
						)}
					</>
				}
			/>

			{version.counts.length > 0 && (
				<p class="text-de text-muted-fg">{version.counts.map(formatCount).join(' · ')}</p>
			)}
		</li>
	);
};

const COUNT_NAMES: Record<EditHistoryCount['kind'], [one: string, many: string]> = {
	replies: ['reply', 'replies'],
	reposts: ['repost', 'reposts'],
	quotes: ['quote', 'quotes'],
	likes: ['like', 'likes'],
};

const formatCount = ({ kind, count }: EditHistoryCount) => {
	const [one, many] = COUNT_NAMES[kind];
	return `${count} ${count === 1 ? one : many}`;
};

const VersionText = (props: { segments: EditHistorySegment[] }) => {
	const linking = useLinking();

	return props.segments.map(({ text, feature, added, removed }) => {
		let to: Linking | undefined;

		if (feature?.$type === 'app.bsky.richtext.facet#link') {
			to = { type: LINK_EXTERNAL, url: feature.uri, text: text };
		} else if (feature?.$type === 'app.bsky.richtext.facet#mention') {
			to = { type: LINK_PROFILE, actor: feature.did };
		} else if (feature?.$type === 'app.bsky.richtext.facet#tag') {
			to = { type: LINK_TAG, tag: feature.tag };
		}

		let node: JSX.Element = to
			? linking.render({ to, children: text, class: 'text-accent hover:underline' })
			: text;

		// Underlined or struck through, so that it doesn't rest on color alone, and named for screen readers
		if (added) {
			node = (
				<ins class="rounded-sm bg-green-500/20 underline decoration-green-600 decoration-2">
					<span class="sr-only">added: </span>
					{node}
				</ins>
			);
		}

		if (removed) {
			node = (
				<del class="rounded-sm bg-red-500/20 line-through decoration-red-600 decoration-2">
					<span class="sr-only">removed: </span>
					{node}
				</del>
			);
		}

		return node;
	}) as unknown as JSX.Element;
};
