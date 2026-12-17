import { Show, createEffect, createSignal, onCleanup } from 'solid-js';

import { scrollObserver } from '~/utils/intersection-observer';

import { createPageBudget } from '../lib/page-budget';
import { loadMoreBtn } from '../primitives/interactive';

import CircularProgress from './CircularProgress';

export interface LimitedPageLoaderProps {
	/** Pages loaded so far */
	pages: number;
	hasNextPage: boolean;
	isFetching: boolean;
	onLoad: () => void;
}

/**
 * The end of a filtered column. It loads more while it's in view, but only a
 * few pages at a time, then asks to keep looking. Keep it mounted while pages
 * load, as each time it comes into view starts another run.
 */
const LimitedPageLoader = (props: LimitedPageLoaderProps) => {
	const budget = createPageBudget();

	const [run, setRun] = createSignal(0);
	const [inView, setInView] = createSignal(false);

	const restart = () => {
		budget.restart(props.pages);
		setRun(run() + 1);
	};

	const allows = () => {
		run();
		return budget.allows(props.pages);
	};

	createEffect(() => {
		if (inView() && props.hasNextPage && !props.isFetching && allows()) {
			props.onLoad();
		}
	});

	const observe = (node: HTMLElement & { $onintersect?: (entry: IntersectionObserverEntry) => void }) => {
		// The first look is part of the run that's already going: the column
		// opening, or "Keep looking" being pressed
		let first = true;

		node.$onintersect = (entry) => {
			if (entry.isIntersecting && !inView() && !first) {
				restart();
			}

			first = false;

			setInView(entry.isIntersecting);
		};

		scrollObserver.observe(node);

		onCleanup(() => {
			scrollObserver.unobserve(node);
			setInView(false);
		});
	};

	return (
		<Show
			when={props.isFetching || allows()}
			fallback={
				<button onClick={restart} class={loadMoreBtn}>
					Keep looking
				</button>
			}
		>
			<div ref={observe} class="grid h-13 shrink-0 place-items-center">
				<CircularProgress />
			</div>
		</Show>
	);
};

export default LimitedPageLoader;
