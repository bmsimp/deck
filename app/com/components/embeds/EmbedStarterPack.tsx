import UsersIcon from 'lucide-solid/icons/users';
import type { JSX } from 'solid-js';

import type { AppBskyGraphDefs, AppBskyGraphStarterpack } from '@atcute/bluesky';

import { getRecordId } from '~/api/utils/misc';

import { LINK_STARTER_PACK, Link } from '../Link';

import { starterPackJoined } from './record-labels';
import { recordLink } from './record-parts';

export interface EmbedStarterPackProps {
	pack: AppBskyGraphDefs.StarterPackViewBasic;
}

/**
 * A starter pack on the shared card, with Deck's own mark. Wide: Bluesky's OG
 * image on top, then the name, description and how many joined. Compact: one
 * row, like a feed.
 */
const EmbedStarterPack = (props: EmbedStarterPackProps) => {
	return (() => {
		const pack = props.pack;
		const creator = pack.creator;
		const record = pack.record as AppBskyGraphStarterpack.Main;
		const rkey = getRecordId(pack.uri);
		const joined = starterPackJoined(pack.joinedAllTimeCount);

		return (
			<Link to={{ type: LINK_STARTER_PACK, actor: creator.did, rkey }} class={recordLink}>
				<div class="embed-card">
					<img
						src={/* @once */ `https://ogcard.cdn.bsky.app/start/${creator.did}/${rkey}`}
						alt=""
						loading="lazy"
						class="record-sp-og"
					/>

					<div class="record-sp-body">
						<div class="record-row">
							<div class="record-sp-mark">
								<UsersIcon />
							</div>

							<div class="record-row-text">
								<p class="record-row-title">{/* @once */ record.name}</p>
								<p class="record-byline">
									{/* @once */ `Starter pack by @${creator.handle}`}
									{joined && <span class="record-compact-only">{` · ${joined.compact}`}</span>}
								</p>
							</div>
						</div>

						{record.description && <p class="record-sp-desc">{/* @once */ record.description}</p>}
						{joined && <p class="record-byline record-wide-only">{joined.wide}</p>}
					</div>
				</div>
			</Link>
		);
	}) as unknown as JSX.Element;
};

export default EmbedStarterPack;
