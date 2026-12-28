import { reloadApp } from '~/utils/service-worker';

import { Button } from '~/com/primitives/button';

import type { Failure } from '../../lib/column-failure';

export interface FailureMessageProps {
	/** Expected to be static */
	failure: Failure;
	onRetry?: () => void;
}

const FailureMessage = (props: FailureMessageProps) => {
	const { title, message, recovery } = props.failure;

	return (
		<div role="alert" class="min-h-0 overflow-y-auto p-4">
			<div class="mb-4 text-sm">
				<p class="font-bold">{title}</p>
				<p class="break-words text-muted-fg">{message}</p>
			</div>

			{recovery === 'reload' ? (
				<button onClick={reloadApp} class={/* @once */ Button({ variant: 'primary' })}>
					Reload
				</button>
			) : (
				<button onClick={() => props.onRetry?.()} class={/* @once */ Button({ variant: 'primary' })}>
					Retry
				</button>
			)}
		</div>
	);
};

export default FailureMessage;
