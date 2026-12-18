import { createSignal } from 'solid-js';

import { requestIdle } from './misc';

const [watchMinute, tick] = createSignal<void>(undefined, { equals: false });

const tickForward = () => {
	tick();
	setTimeout(() => requestIdle(tickForward), 60_000);
};

tickForward();

/** Reruns whatever reads this about every minute. */
export { watchMinute };
