// PROTOTYPE (throwaway, never merge): record embed variant switcher and specimen sheet, ticket #132.
// Media embeds are pinned to #131's decided variant D; this bar switches record embeds only.
import { For, Show, createResource, createSignal, onCleanup, onMount } from 'solid-js';

import type { AppBskyFeedDefs } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';

import { multiagent } from '~/api/globals/agent';
import { mergePost } from '~/api/stores/posts';

import { LinkingContext } from '~/com/components/Link';
import Embed from '~/com/components/embeds/Embed';
import { NESTED_MODES, RECORD_VARIANTS, nestedMode, recordVariant, setNestedMode, setRecordVariant } from '~/com/components/embeds/prototype/record-variant';

const API = 'https://public.api.bsky.app/xrpc';

// Public posts picked on 2026-12-17 to cover every record embed type.
const SPECIMENS: [string, string][] = [
	['Quote, text', 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.post/3n27yge3hys24'],
	['Quote, longer text', 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.post/3mxovjfvv4s2f'],
	['Quote with 1 image', 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.post/3n46ds64z7k2a'],
	['Quote with 2 images', 'at://did:plc:ragtjsm2j2vknwkz3zp4oxrd/app.bsky.feed.post/3n4qs5vu7ak2r'],
	['Quote with video', 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.post/3n4uxvt5rns2s'],
	['Quote with link card', 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.post/3mycyypdrxc2s'],
	['Quote of a quote', 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.post/3n3fbpqxoj227'],
	['Quote of image + quote', 'at://did:plc:ragtjsm2j2vknwkz3zp4oxrd/app.bsky.feed.post/3n4doalkias2r'],
	['Images + quote', 'at://did:plc:gsbue2dtbtqzw5du5btlh7p2/app.bsky.feed.post/3n4ftdprghk2u'],
	['Link + quote', 'at://did:plc:ragtjsm2j2vknwkz3zp4oxrd/app.bsky.feed.post/3n3plosflr324'],
	['Feed', 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.post/3mjhun5ptvs2r'],
	['Starter pack', 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.post/3mzg7hgxgqk26'],
	['Blocked (they block)', 'at://did:plc:ragtjsm2j2vknwkz3zp4oxrd/app.bsky.feed.post/3lx3qrhtlac2n'],
	['Not found', 'at://did:plc:yaednivr2bwik2fux27l6sgm/app.bsky.feed.post/3m3qgyxawps2e'],
	['Detached', 'at://did:plc:casjdvpptnkq3flfe4b5fd3l/app.bsky.feed.post/3lv7bijdlos2t'],
];

const LISTS = [
	'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.graph.list/3lvpca43j5z26',
	'at://did:plc:ragtjsm2j2vknwkz3zp4oxrd/app.bsky.graph.list/3kbkxylukjj2o',
];

const LONG_TEXT = Array.from(
	{ length: 8 },
	(_, i) =>
		`Paragraph ${i + 1}. A long quoted post, made up for the prototype, to show where the text gets cut off inside the quote card.`,
).join('\n\n');

const uid = (did: string) => (multiagent.active ?? did) as Did;

type Specimen = { label: string; post: AppBskyFeedDefs.PostView };

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

const fetchSpecimens = async (): Promise<Specimen[]> => {
	const qs = SPECIMENS.map(([, uri]) => `uris=${encodeURIComponent(uri)}`).join('&');
	const json = (await (await fetch(`${API}/app.bsky.feed.getPosts?${qs}`)).json()) as {
		posts: AppBskyFeedDefs.PostView[];
	};
	const byUri = new Map(json.posts.map((p) => [p.uri, p]));
	const real = SPECIMENS.map(([label, uri]) => ({ label, post: byUri.get(uri as any)! })).filter((x) => x.post);

	const lists = await Promise.all(
		LISTS.map(async (uri) => {
			const res = await fetch(`${API}/app.bsky.graph.getList?list=${encodeURIComponent(uri)}&limit=1`);
			return ((await res.json()) as { list: any }).list;
		}),
	);

	// Synthetic specimens: a host post with its embed swapped. Each gets its own uri so the post store
	// doesn't merge them.
	const host = real[0].post;
	let n = 0;
	const synth = (label: string, record: any): Specimen => {
		const post = clone(host);
		post.uri = `${host.uri}p132${++n}` as any;
		(post.record as any).text = `(Synthetic) ${label}`;
		post.embed = { $type: 'app.bsky.embed.record#view', record } as any;
		return { label, post };
	};

	const out: Specimen[] = [...real];
	const at = (label: string) => out.findIndex((x) => x.label === label);

	const longQuote = clone(real[at('Quote, text')].post.embed as any).record;
	longQuote.value.text = LONG_TEXT;
	out.splice(at('Quote, longer text') + 1, 0, synth('Quote, very long text', longQuote));

	out.splice(
		at('Feed') + 1,
		0,
		...lists.map((l, i) =>
			synth(i === 0 ? 'List' : 'List with avatar', { ...l, $type: 'app.bsky.graph.defs#listView' }),
		),
		synth('Mod list', { ...lists[0], purpose: 'app.bsky.graph.defs#modlist', $type: 'app.bsky.graph.defs#listView' }),
	);

	const blocked = real.find((x) => x.label.startsWith('Blocked'));
	if (blocked) {
		const rec = clone((blocked.post.embed as any).record);
		rec.author.viewer = { blocking: 'at://did:plc:proto/app.bsky.graph.block/x' };
		out.splice(at('Blocked (they block)') + 1, 0, synth('Blocked (you block)', rec));
	}

	out.splice(
		at('Not found') + 1,
		0,
		synth('Feed not found', {
			$type: 'app.bsky.embed.record#viewNotFound',
			uri: 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.generator/gone',
			notFound: true,
		}),
	);

	const detached = real.find((x) => x.label === 'Detached');
	if (detached) {
		out.push(
			synth('Detached (by you)', {
				$type: 'app.bsky.embed.record#viewDetached',
				uri: `at://${uid(host.author.did)}/app.bsky.feed.post/proto`,
				detached: true,
			}),
		);
	}

	return out;
};

const stubLinking = {
	navigate() {},
	render(props: { class?: string; children?: any }) {
		return <div class={props.class}>{props.children}</div>;
	},
};

const Specimens = () => {
	const [data] = createResource(fetchSpecimens);

	return (
		<div class="fixed inset-0 z-[9000] overflow-auto bg-background-dark">
			<LinkingContext.Provider value={stubLinking as any}>
				<div class="flex items-start gap-3 p-3 pb-32">
					<For each={[336, 384, 480]}>
						{(width) => (
							<div class="shrink-0 bg-background" style={{ width: `${width}px` }}>
								<div class="border-b border-divider px-4 py-3 text-sm font-semibold">{width}px column</div>
								<Show
									when={data()}
									fallback={<p class="p-4 text-sm text-muted-fg">{data.error ? String(data.error) : 'Loading…'}</p>}
								>
									<For each={data()}>
										{({ label, post }) => {
											const p = mergePost(uid(post.author.did), post);
											const text = (post.record as { text?: string }).text ?? '';
											return (
												<div class="flex gap-[10px] border-b border-divider pb-2 pl-[18px] pr-[15px] pt-[10px]">
													<img src={post.author.avatar} class="h-[42px] w-[42px] shrink-0 rounded-full bg-muted" />
													<div class="min-w-0 grow">
														<div class="flex gap-1 text-[15px] leading-5">
															<span class="truncate font-semibold">{post.author.displayName || post.author.handle}</span>
															<span class="shrink-0 rounded bg-hinted px-1 text-[11px] leading-5 text-muted-fg">
																{label}
															</span>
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

const RecordSwitcher = () => {
	const [sheet, setSheet] = createSignal(new URLSearchParams(location.search).has('specimens'));
	const index = () => RECORD_VARIANTS.findIndex((v) => v.key === recordVariant());
	const go = (delta: number) => {
		const n = RECORD_VARIANTS.length;
		setRecordVariant(RECORD_VARIANTS[(index() + delta + n) % n].key);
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
				<b>#132 records</b>
				<button onClick={() => go(-1)} title="Previous (Alt+←)">
					◀
				</button>
				<b>
					{recordVariant()} · {RECORD_VARIANTS[index()].label}
				</b>
				<button onClick={() => go(1)} title="Next (Alt+→)">
					▶
				</button>
				<button
					class="rounded-full border border-black px-2 py-0.5"
					title="Where the 'Quoting @handle' line shows"
					onClick={() => setNestedMode(NESTED_MODES[(NESTED_MODES.indexOf(nestedMode()) + 1) % NESTED_MODES.length])}
				>
					nested: {nestedMode()}
				</button>
				<button class="rounded-full bg-black px-2 py-0.5 text-white" onClick={() => setSheet(!sheet())}>
					{sheet() ? 'Back to deck' : 'Specimens'}
				</button>
			</div>
		</>
	);
};

export default RecordSwitcher;
