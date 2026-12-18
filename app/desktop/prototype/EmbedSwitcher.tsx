// PROTOTYPE (throwaway, never merge): media embed variant switcher and specimen sheet, ticket #131.
import { For, Show, createResource, createSignal, onCleanup, onMount } from 'solid-js';

import type { AppBskyFeedDefs } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';

import { multiagent } from '~/api/globals/agent';
import { mergePost } from '~/api/stores/posts';

import { LinkingContext } from '~/com/components/Link';
import Embed from '~/com/components/embeds/Embed';
import { EMBED_VARIANTS, embedVariant, setEmbedVariant } from '~/com/components/embeds/prototype/variant';

// Public posts picked on 2026-12-17 to cover every media embed type.
const SPECIMENS: [string, string][] = [
	['Link card', 'at://did:plc:eclio37ymobqex2ncko63h4r/app.bsky.feed.post/3n4w5dd5xjx2k'],
	['Link card', 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.post/3n4nsllwo622v'],
	['Link, no thumbnail', 'at://did:plc:ep6lal34tprx4l5rv74ea45s/app.bsky.feed.post/3n4vfc5hqe22x'],
	['YouTube', 'at://did:plc:2gs6ccuw7sgevadxr4fsiqgi/app.bsky.feed.post/3n4qq2barms26'],
	['GIF (KLIPY)', 'at://did:plc:xg7ng423t3piztnenvamj3wl/app.bsky.feed.post/3n4uu3gfork2m'],
	['1 image, landscape', 'at://did:plc:cz73r7iyiqn26upot4jtjdhk/app.bsky.feed.post/3n4swkrfzrs2x'],
	['1 image, 4:5', 'at://did:plc:7exlcsle4mjfhu3wnhcgizz6/app.bsky.feed.post/3n4vbhrpvp22d'],
	['1 image, 2:3', 'at://did:plc:jb44dzyjxewvzvuk53ap6tfe/app.bsky.feed.post/3n4qj2ch6vc26'],
	['2 images', 'at://did:plc:rb6y3mlywraxjgnnga3ztzgv/app.bsky.feed.post/3n4sh6krjjs2m'],
	['2 images, portrait', 'at://did:plc:xlqcxpk53spbhlypj6wmvvke/app.bsky.feed.post/3n4rltqie4k24'],
	['3 images', 'at://did:plc:fmjtgzse2reig2iiu3lc5dgz/app.bsky.feed.post/3n4vhlw5wws26'],
	['4 images', 'at://did:plc:fxwswroh5v4wlneorppxyn2f/app.bsky.feed.post/3n4ljwu7i6s2r'],
	['Gallery', 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.post/3mnslrkd6ok2g'],
	['Gallery', 'at://did:plc:huwvyk7flkfih7esf5clq66b/app.bsky.feed.post/3n4pv7bnb4s23'],
	['Video, portrait', 'at://did:plc:eclio37ymobqex2ncko63h4r/app.bsky.feed.post/3n4vrgyhr622t'],
	['Video, landscape', 'at://did:plc:zpub2oah4c35m6mmsswqxkx7/app.bsky.feed.post/3n4tm2oquxk2k'],
	['Quote', 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.post/3n4uxvt5rns2s'],
	['Quote with media', 'at://did:plc:gsbue2dtbtqzw5du5btlh7p2/app.bsky.feed.post/3n4ftdprghk2u'],
	['Feed card', 'at://did:plc:a7tc3jgr2dg7g7yz2oairkp5/app.bsky.feed.post/3n4rfweg5es2o'],
];

const fetchSpecimens = async () => {
	const qs = SPECIMENS.map(([, uri]) => `uris=${encodeURIComponent(uri)}`).join('&');
	const res = await fetch(`https://public.api.bsky.app/xrpc/app.bsky.feed.getPosts?${qs}`);
	const json = (await res.json()) as { posts: AppBskyFeedDefs.PostView[] };
	const byUri = new Map(json.posts.map((p) => [p.uri, p]));
	return SPECIMENS.map(([label, uri]) => ({ label, post: byUri.get(uri as any) })).filter((x) => x.post);
};

const stubLinking = {
	navigate() {},
	render(props: { class?: string; children?: any }) {
		return <div class={props.class}>{props.children}</div>;
	},
};

const Specimens = () => {
	const [data] = createResource(fetchSpecimens);
	const uid = (did: string) => (multiagent.active ?? did) as Did;

	return (
		<div class="fixed inset-0 z-[9000] overflow-auto bg-background-dark">
			<LinkingContext.Provider value={stubLinking as any}>
				<div class="flex items-start gap-3 p-3 pb-32">
					<For each={[336, 384, 480]}>
						{(width) => (
							<div class="shrink-0 bg-background" style={{ width: `${width}px` }}>
								<div class="border-b border-divider px-4 py-3 text-sm font-semibold">{width}px column</div>
								<Show when={data()} fallback={<p class="p-4 text-sm text-muted-fg">Loading…</p>}>
									<For each={data()}>
										{({ label, post }) => {
											const p = mergePost(uid(post!.author.did), post!);
											const text = (post!.record as { text?: string }).text ?? '';
											return (
												<div class="flex gap-[10px] border-b border-divider pb-2 pl-[18px] pr-[15px] pt-[10px]">
													<img src={post!.author.avatar} class="h-[42px] w-[42px] shrink-0 rounded-full bg-muted" />
													<div class="min-w-0 grow">
														<div class="flex gap-1 text-[15px] leading-5">
															<span class="truncate font-semibold">{post!.author.displayName || post!.author.handle}</span>
															<span class="shrink-0 rounded bg-hinted px-1 text-[11px] leading-5 text-muted-fg">{label}</span>
														</div>
														<p class="line-clamp-2 whitespace-pre-wrap break-words text-[15px] leading-5">{text}</p>
														<Embed post={p} />
													</div>
												</div>
											);
										}}
									</For>
								</Show>
							</div>
						)}
					</For>
				</div>
			</LinkingContext.Provider>
		</div>
	);
};

const EmbedSwitcher = () => {
	const [sheet, setSheet] = createSignal(new URLSearchParams(location.search).has('specimens'));
	const index = () => EMBED_VARIANTS.findIndex((v) => v.key === embedVariant());
	const go = (delta: number) => {
		const n = EMBED_VARIANTS.length;
		setEmbedVariant(EMBED_VARIANTS[(index() + delta + n) % n].key);
	};

	onMount(() => {
		const onKey = (ev: KeyboardEvent) => {
			const t = ev.target as HTMLElement | null;
			if (!ev.altKey || t?.closest('input, textarea, [contenteditable]')) return;
			if (ev.key === 'ArrowLeft') {
				ev.preventDefault();
				go(-1);
			} else if (ev.key === 'ArrowRight') {
				ev.preventDefault();
				go(1);
			}
		};
		addEventListener('keydown', onKey);
		onCleanup(() => removeEventListener('keydown', onKey));
	});

	return (
		<>
			<Show when={sheet()}>
				<Specimens />
			</Show>
			<div
				style={{ 'font-family': 'ui-monospace, monospace', 'box-shadow': '0 4px 16px rgb(0 0 0 / 0.4)' }}
				class="fixed bottom-16 right-3 z-[9999] flex items-center gap-2 whitespace-nowrap rounded-full bg-[#f0f] px-3 py-1.5 text-xs text-black"
			>
				<b>#131 embeds</b>
				<button onClick={() => go(-1)} title="Previous (Alt+←)">
					◀
				</button>
				<b>
					{embedVariant()} · {EMBED_VARIANTS[index()].label}
				</b>
				<button onClick={() => go(1)} title="Next (Alt+→)">
					▶
				</button>
				<button class="rounded-full bg-black px-2 py-0.5 text-white" onClick={() => setSheet(!sheet())}>
					{sheet() ? 'Back to deck' : 'Specimens'}
				</button>
			</div>
		</>
	);
};

export default EmbedSwitcher;
