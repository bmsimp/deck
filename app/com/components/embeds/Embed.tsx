import { type Accessor, type JSX } from 'solid-js';

import type { AppBskyEmbedRecord, AppBskyGraphStarterpack } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';

import { ContextContentMedia, type ModerationCause, getModerationUI } from '~/api/moderation';
import type { SignalizedPost } from '~/api/stores/posts';
import { getStarterPackUrl } from '~/api/utils/links';
import { getRecordId } from '~/api/utils/misc';

import { Interactive } from '../../primitives/interactive';
import { LINK_STARTER_PACK, Link } from '../Link';
import ContentWarning from '../moderation/ContentWarning';

import EmbedFeed from './EmbedFeed';
import EmbedImage from './EmbedImage';
import EmbedLink from './EmbedLink';
import EmbedList from './EmbedList';
import EmbedQuote from './EmbedQuote';
import EmbedRecordBlocked from './EmbedRecordBlocked';
import EmbedRecordNotFound, { getCollectionMapping } from './EmbedRecordNotFound';
import EmbedVideo from './EmbedVideo';
import { resolveEmbed } from './resolve-embed';
import { asGalleryView } from './gallery';
import { ProtoImages, ProtoLink, ProtoVideo, type ProtoMode } from './prototype/ProtoMedia';
import { embedVariant } from './prototype/variant';
import { ProtoRecord } from './prototype/ProtoRecord';
import { recordVariant } from './prototype/record-variant';

export interface EmbedProps {
	causes?: ModerationCause[];
	/** Expected to be static */
	post: SignalizedPost;
	/** Whether it should show a large UI for certain embeds */
	large?: boolean;
}

const starterPackInteractive = Interactive({ variant: 'muted', class: `w-full rounded-md` });

const Embed = (props: EmbedProps) => {
	const post = props.post;

	return (
		<div
			class="pm-root flex flex-col empty:hidden"
			classList={{ 'mt-3 gap-3': embedVariant() === 'A', 'mt-2 gap-2': embedVariant() !== 'A' }}
		>
			{(() => {
				const { image, link, record, video, unsupported } = resolveEmbed(post.embed.value);

				return [
					(link || image || video) && (
						<ContentWarning
							ui={(() => {
								const causes = props.causes;
								const ui = causes && getModerationUI(causes, ContextContentMedia);

								return ui;
							})()}
							children={(() => {
								// PROTOTYPE (#131): variant switch
								const raw = post.embed.value as any;
								const gallery = !!(asGalleryView(raw) || asGalleryView(raw?.media));
								const proto = (mode: ProtoMode) => [
									link && <ProtoLink link={link} mode={mode} />,
									image && <ProtoImages embed={image} mode={gallery || image.images.length > 4 ? 'bsky' : mode} gallery={gallery} />,
									video && <ProtoVideo embed={video} mode={mode} />,
								];
								return (() => {
									const v = embedVariant();
									if (v === 'B') return proto('bsky');
									if (v === 'C') return proto('compact');
									if (v === 'D')
										return [
											<div class="pm-wide">{proto('bsky')}</div>,
											<div class="pm-narrow">{proto('compact')}</div>,
										];
									return [
										link && <EmbedLink link={link} interactive />,
										image && <EmbedImage embed={image} interactive />,
										video && <EmbedVideo embed={video} interactive standalone />,
									];
								}) as unknown as JSX.Element;
							})()}
							outerClass="contents"
							innerClass="mt-2 flex flex-col gap-3 empty:hidden"
						/>
					),
					record &&
						// PROTOTYPE (#132): record embed variant switch
						((() =>
							recordVariant() === 'A' ? (
								renderRecord(post.uid, record, () => props.large)
							) : (
								<ProtoRecord uid={post.uid} view={record} />
							)) as unknown as JSX.Element),
					unsupported && renderUnsupportedEmbed(post),
				];
			})()}
		</div>
	);
};

export default Embed;

const renderUnsupported = (msg: string) => {
	return (
		<div class="rounded-md border border-divider p-3">
			<p class="text-sm text-muted-fg">{msg}</p>
		</div>
	);
};

const renderUnsupportedEmbed = (post: SignalizedPost) => {
	const url = `https://bsky.app/profile/${post.author.did}/post/${getRecordId(post.uri)}`;

	return (
		<div class="rounded-md border border-divider p-3">
			<p class="text-sm text-muted-fg">
				{`This post contains media that can't be shown here. `}
				<a href={url} target="_blank" rel="noopener noreferrer nofollow" class="text-link hover:underline">
					Open on bsky.app
				</a>
			</p>
		</div>
	);
};

const renderRecord = (
	uid: Did,
	view: AppBskyEmbedRecord.View['record'],
	large: Accessor<boolean | undefined>,
) => {
	const type = view.$type;

	if (type === 'app.bsky.embed.record#viewNotFound') {
		return <EmbedRecordNotFound type={/* @once */ getCollectionMapping(view.uri)} />;
	}
	if (type === 'app.bsky.embed.record#viewDetached') {
		return renderUnsupported(`Removed by author`);
	}
	if (type === 'app.bsky.embed.record#viewBlocked') {
		return <EmbedRecordBlocked record={view} />;
	}

	if (type === 'app.bsky.embed.record#viewRecord') {
		return <EmbedQuote uid={uid} record={view} large={large()} />;
	}
	if (type === 'app.bsky.feed.defs#generatorView') {
		return <EmbedFeed feed={view} />;
	}
	if (type === 'app.bsky.graph.defs#listView') {
		return <EmbedList list={view} />;
	}
	if (type === 'app.bsky.graph.defs#starterPackViewBasic') {
		const starterPackId = getRecordId(view.uri);
		const record = view.record as AppBskyGraphStarterpack.Main;

		return (
			<Link
				to={{ type: LINK_STARTER_PACK, actor: view.creator.did, rkey: starterPackId }}
				class={starterPackInteractive}
			>
				<EmbedLink
					link={{
						title: record.name,
						description: `Starter pack by @${view.creator.handle}`,
						uri: getStarterPackUrl(view.uri),
						thumb: `https://ogcard.cdn.bsky.app/start/${view.creator.did}/${starterPackId}`,
					}}
				/>
			</Link>
		);
	}

	return renderUnsupported(`Unsupported record`);
};
