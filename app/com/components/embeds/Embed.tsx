import type { AppBskyEmbedRecord } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';

import { ContextContentMedia, type ModerationCause, getModerationUI } from '~/api/moderation';
import type { SignalizedPost } from '~/api/stores/posts';
import { getRecordId } from '~/api/utils/misc';

import ContentWarning from '../moderation/ContentWarning';

import EmbedFeed from './EmbedFeed';
import EmbedList from './EmbedList';
import EmbedQuote from './EmbedQuote';
import EmbedRecordBlocked from './EmbedRecordBlocked';
import EmbedRecordDetached from './EmbedRecordDetached';
import EmbedRecordNotFound from './EmbedRecordNotFound';
import EmbedStarterPack from './EmbedStarterPack';
import MediaImages from './media/MediaImages';
import MediaLink from './media/MediaLink';
import MediaVideo from './media/MediaVideo';
import { resolveEmbed } from './resolve-embed';

export interface EmbedProps {
	causes?: ModerationCause[];
	/** Expected to be static */
	post: SignalizedPost;
}

const Embed = (props: EmbedProps) => {
	const post = props.post;

	return (
		// `embed-root` lets media embeds pick their layout by their own width
		<div class="embed-root mt-[--embed-gap] flex flex-col gap-[--embed-gap] empty:hidden">
			{(() => {
				const { image, link, record, video, gallery, unsupported } = resolveEmbed(post.embed.value);

				return [
					(link || image || video) && (
						<ContentWarning
							ui={(() => {
								const causes = props.causes;
								const ui = causes && getModerationUI(causes, ContextContentMedia);

								return ui;
							})()}
							children={(() => {
								return [
									link && <MediaLink link={link} />,
									image && <MediaImages embed={image} gallery={gallery} />,
									video && <MediaVideo embed={video} />,
								];
							})()}
							outerClass="contents"
							innerClass="mt-2 flex flex-col gap-2 empty:hidden"
						/>
					),
					record && renderRecord(post.uid, record),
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

const renderRecord = (uid: Did, view: AppBskyEmbedRecord.View['record']) => {
	const type = view.$type;

	if (type === 'app.bsky.embed.record#viewNotFound') {
		return <EmbedRecordNotFound uri={/* @once */ view.uri} />;
	}
	if (type === 'app.bsky.embed.record#viewDetached') {
		return <EmbedRecordDetached uid={uid} uri={/* @once */ view.uri} />;
	}
	if (type === 'app.bsky.embed.record#viewBlocked') {
		return <EmbedRecordBlocked record={view} />;
	}

	if (type === 'app.bsky.embed.record#viewRecord') {
		return <EmbedQuote uid={uid} record={view} />;
	}
	if (type === 'app.bsky.feed.defs#generatorView') {
		return <EmbedFeed feed={view} />;
	}
	if (type === 'app.bsky.graph.defs#listView') {
		return <EmbedList list={view} />;
	}
	if (type === 'app.bsky.graph.defs#starterPackViewBasic') {
		return <EmbedStarterPack pack={view} />;
	}

	return renderUnsupported(`Unsupported record`);
};
