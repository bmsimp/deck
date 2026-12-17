import { createSignal } from 'solid-js';

import type { Did } from '@atcute/lexicons';

import { retryAccountModeration } from '~/api/globals/moderation';

import { Button } from '~/com/primitives/button';

const RetryModerationButton = (props: { did: Did }) => {
	const [retrying, setRetrying] = createSignal(false);

	return (
		<button
			disabled={retrying()}
			onClick={() => {
				setRetrying(true);
				retryAccountModeration(props.did).finally(() => setRetrying(false));
			}}
			class={/* @once */ Button({ variant: 'outline', size: 'xs' })}
		>
			Retry
		</button>
	);
};

export default RetryModerationButton;
