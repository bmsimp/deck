import ArrowLeftIcon from 'lucide-solid/icons/arrow-left';
import { For, type JSX } from 'solid-js';

import type { Did } from '@atcute/lexicons';

import { type DisplayedThreadItem, LineType, type ThreadData } from '~/api/models/threads';
import { getRecordId, getRepoId } from '~/api/utils/misc';

import { LINK_POST, Link } from '../../Link';
import { VirtualContainer } from '../../VirtualContainer';
import PostTreeItem from '../../items/PostTreeItem';

import { createThreadItems } from './thread-items';

export interface NestedThreadProps {
	data: ThreadData;
}

const NestedThread = (props: NestedThreadProps) => {
	const { items, reveal } = createThreadItems(() => props.data);

	// The nested thread tree keeps its own layout in every density (bmsimp/deck#139)
	return (
		<div data-density="comfortable" class="flex flex-col px-3 py-2 empty:hidden">
			<For each={items()}>
				{(x) => {
					return (
						<VirtualContainer estimateHeight={66} class="flex min-w-0">
							{/* @once */ renderLines(x)}
							<div class="min-w-0 grow">{/* @once */ renderItem(x, reveal)}</div>
						</VirtualContainer>
					);
				}}
			</For>
		</div>
	);
};

export default NestedThread;

const renderItem = (x: DisplayedThreadItem, reveal: (uri: string) => void) => {
	const type = x.type;

	if (type === 'post') {
		return <PostTreeItem post={/* @once */ x.item} hasChildren={/* @once */ !x.isEnd} />;
	}

	if (type === 'overflow') {
		const uri = x.parentUri;

		const actor = getRepoId(uri) as Did;
		const rkey = getRecordId(uri);

		return (
			<div class="mb-2 mt-1 flex h-5 items-center gap-2 text-sm text-muted-fg">
				<div class="grid h-5 w-5 place-items-center rounded-full border-2 border-divider">
					<ArrowLeftIcon class="rotate-180" />
				</div>

				<Link to={{ type: LINK_POST, actor: actor, rkey: rkey }} class="text-link hover:underline">
					show more
				</Link>
			</div>
		);
	}

	if (type === 'hidden') {
		return (
			<div class="flex h-9 items-center gap-2 text-sm text-muted-fg">
				<div class="h-5 w-5 shrink-0 rounded-full bg-muted"></div>
				<span>reply hidden by the thread's author.</span>
				<button onClick={() => reveal(x.item.uri)} class="text-link hover:underline">
					show
				</button>
			</div>
		);
	}

	if (type === 'block') {
		const uri = x.item.uri;

		const actor = getRepoId(uri) as Did;
		const rkey = getRecordId(uri);

		return (
			<div class="flex h-5 items-center gap-2 text-sm text-muted-fg">
				<div class="h-5 w-5 rounded-full bg-muted"></div>
				<span>blocked post.</span>
				<Link to={{ type: LINK_POST, actor: actor, rkey: rkey }} class="text-link hover:underline">
					view
				</Link>
			</div>
		);
	}

	return null;
};

const renderLines = (x: DisplayedThreadItem) => {
	const nodes: JSX.Element = [];
	const lines = x.lines;

	for (let idx = 0, len = lines.length; idx < len; idx++) {
		const line = lines[idx];

		const drawVertical = line === LineType.VERTICAL || line === LineType.VERTICAL_RIGHT;
		const drawRight = line === LineType.UP_RIGHT || line === LineType.VERTICAL_RIGHT;

		nodes.push(
			<div class="relative w-5 shrink-0">
				{drawRight && (
					<div class="absolute right-[3px] top-0 h-[18px] w-[9px] rounded-bl-[8px] border-b-2 border-l-2 border-muted"></div>
				)}
				{drawVertical && <div class="absolute bottom-0 left-[8px] top-0 border-l-2 border-muted"></div>}
			</div>,
		);
	}

	return nodes;
};
