import { ErrorBoundary, type JSX, createComponent } from 'solid-js';

import { formatQueryError } from '~/api/utils/misc';

const brandName = import.meta.env.VITE_BRAND_NAME;

export interface Failure {
	title: string;
	message: string;
	/**
	 * Reload is for what rendering again can't fix: `lazy()` remembers a failed
	 * load, and a newer version only comes with loading the page again.
	 */
	recovery: 'reload' | 'retry';
}

export const UNKNOWN_COLUMN_FAILURE: Failure = {
	title: `This column can't be shown`,
	message: `It needs a newer version of ${brandName}.`,
	recovery: 'reload',
};

/** What browsers, and Vite for stylesheets, say when a dynamic import can't be loaded */
const LOAD_ERROR_RE =
	/dynamically imported module|importing a module script failed|not a valid javascript mime type|unable to preload css/i;

export const describeFailure = (error: unknown): Failure => {
	if (error instanceof Error && LOAD_ERROR_RE.test(error.message)) {
		return {
			title: `This couldn't be loaded`,
			message: `Part of ${brandName} is missing. Check your connection, then reload the page.`,
			recovery: 'reload',
		};
	}

	return {
		title: `Something went wrong`,
		message: formatQueryError(error),
		recovery: 'retry',
	};
};

export interface ContainFailureProps {
	fallback: (failure: Failure, retry: () => void) => JSX.Element;
	children?: JSX.Element;
}

/** Keeps an error inside it from reaching the rest of the deck */
export const ContainFailure = (props: ContainFailureProps): JSX.Element => {
	return createComponent(ErrorBoundary, {
		fallback: (error: unknown, reset: () => void) => {
			// The boundary would otherwise hide it
			console.error(`Part of a column failed`, error);

			return props.fallback(describeFailure(error), reset);
		},
		get children() {
			return props.children;
		},
	});
};
