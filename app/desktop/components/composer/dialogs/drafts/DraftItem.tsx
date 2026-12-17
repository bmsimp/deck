import { type JSX, Show, createSignal, onCleanup } from 'solid-js';

import type { AppBskyDraftDefs } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';

import { openModal } from '~/com/globals/modals';

import { formatAbsDateTime } from '~/utils/intl/time';

import { IconButton } from '~/com/primitives/icon-button';
import { MenuItem, MenuItemIcon, MenuRoot } from '~/com/primitives/menu';

import { Flyout } from '~/com/components/Flyout';

import DeleteIcon from '~/com/icons/baseline-delete';
import EditIcon from '~/com/icons/baseline-edit';
import MoreHorizIcon from '~/com/icons/baseline-more-horiz';
import PlaylistAddCheckIcon from '~/com/icons/baseline-playlist-add-check';
import UploadIcon from '~/com/icons/baseline-upload';

import { useDraftContext } from '../../utils/draft-context';
import type { ComposerDraft } from '../../utils/draft-db';
import {
	type DraftListItem,
	getDeviceDraftDate,
	isDeviceDraft,
	openSyncedDraft,
} from '../../utils/save-draft';
import type { MissingMedia } from '../../utils/state';
import { describeMissingMedia } from '../../utils/synced-draft';

import ApplyDraftDialog from './ApplyDraftDialog';
import DeleteDraftDialog from './DeleteDraftDialog';
import DraftImagesView, { type DraftImage } from './DraftImagesView';
import MoveDraftDialog from './MoveDraftDialog';
import RenameDraftDialog from './RenameDraftDialog';

export interface DraftItemProps {
	/** Expected to be static */
	draft: DraftListItem;
	/** Account that the draft is listed for, expected to be static */
	uid: Did | undefined;
	/** Called after a device draft was changed */
	onChange: () => void;
}

const getPostSummary = (post: ComposerDraft['state']['posts'][number]) => {
	return post.text || (post.gif ? `GIF: ${post.gif.title}` : post.video ? `Video` : (post.external ?? ''));
};

const getDraftPostSummary = (post: AppBskyDraftDefs.DraftPost) => {
	return post.text || (post.embedVideos?.length ? `Video` : (post.embedExternals?.[0]?.uri ?? ''));
};

const DraftItem = ({ draft, uid, onChange }: DraftItemProps) => {
	const context = useDraftContext();

	const device = isDeviceDraft(draft) ? draft : undefined;
	const posts = isDeviceDraft(draft) ? draft.state.posts : draft.draft.posts;

	const date = isDeviceDraft(draft) ? getDeviceDraftDate(draft) : Date.parse(draft.updatedAt);
	const summary = (
		isDeviceDraft(draft) ? draft.state.posts.map(getPostSummary) : draft.draft.posts.map(getDraftPostSummary)
	)
		.filter((text) => text !== '')
		.join('\n\n');

	const [images, setImages] = createSignal<DraftImage[]>([]);
	const [missing, setMissing] = createSignal<MissingMedia[]>([]);

	if (isDeviceDraft(draft)) {
		setImages(draft.state.posts.flatMap((post) => post.images));
		setMissing(draft.state.posts.flatMap((post) => post.missing ?? []));
	} else {
		let disposed = false;
		onCleanup(() => (disposed = true));

		openSyncedDraft(uid!, draft, context).then(
			({ posts }) => {
				if (!disposed) {
					setImages(posts.flatMap((post) => post.images.map(({ blob, alt }) => ({ blob, alt: alt.peek() }))));
					setMissing(posts.flatMap((post) => post.missing));
				}
			},
			(err) => console.error(`Failed to load the media of a draft`, err),
		);
	}

	const renderMenuItem = (label: string, icon: JSX.Element, onClick: () => void, danger = false) => (
		<button onClick={onClick} class={MenuItem({ variant: danger ? 'danger' : undefined })}>
			{icon}
			<span>{label}</span>
		</button>
	);

	return (
		<div class="border-b border-divider px-4 py-3 text-sm">
			<div class="flex gap-4">
				<div class="min-w-0 grow">
					<p class="text-de text-muted-fg">
						<span>{formatAbsDateTime(date)}</span>
						{posts.length > 1 && <span> · {posts.length} posts</span>}
						{device && <span> · On this device</span>}
						{device?.state.reply && <span> · Reply</span>}
					</p>
					{device && <p class="overflow-hidden text-ellipsis break-words font-bold">{device.title}</p>}
				</div>

				<div class="-mr-2 flex shrink-0 gap-1 text-primary/85">
					<button
						title="Use this draft"
						onClick={() => openModal(() => <ApplyDraftDialog draft={draft} uid={uid} />)}
						class={/* @once */ IconButton({ color: 'inherit' })}
					>
						<PlaylistAddCheckIcon />
					</button>

					<Flyout
						button={
							<button title="More actions" class={/* @once */ IconButton({ color: 'inherit' })}>
								<MoreHorizIcon />
							</button>
						}
						placement="bottom-end"
					>
						{({ close, menuProps }) => (
							<div {...menuProps} class={/* @once */ MenuRoot()}>
								{device &&
									uid &&
									!device.state.reply &&
									renderMenuItem(`Move to Bluesky`, <UploadIcon class={/* @once */ MenuItemIcon()} />, () => {
										close();
										openModal(() => <MoveDraftDialog draft={device} uid={uid} onMove={onChange} />);
									})}

								{device &&
									renderMenuItem(`Rename draft`, <EditIcon class={/* @once */ MenuItemIcon()} />, () => {
										close();
										openModal(() => <RenameDraftDialog draft={device} onSave={onChange} />);
									})}

								{renderMenuItem(
									`Delete draft`,
									<DeleteIcon class={/* @once */ MenuItemIcon()} />,
									() => {
										close();
										openModal(() => <DeleteDraftDialog draft={draft} uid={uid} onDelete={onChange} />);
									},
									true,
								)}
							</div>
						)}
					</Flyout>
				</div>
			</div>

			<div class="mt-1 flex gap-4">
				<div class="min-w-0 grow">
					<p class="line-clamp-[4] whitespace-pre-wrap break-words text-de">
						{summary || <span class="text-muted-fg">{'<no contents>'}</span>}
					</p>

					<Show when={missing().length > 0}>
						<p class="mt-1 text-de text-muted-fg">{describeMissingMedia(missing())}</p>
					</Show>
				</div>

				<div class="shrink-0 empty:hidden">
					<Show when={images().length > 0 && images()} keyed>
						{(images) => <DraftImagesView images={images} />}
					</Show>
				</div>
			</div>
		</div>
	);
};

export default DraftItem;
