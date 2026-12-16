import { createSignal } from 'solid-js';
import { registerSW } from 'virtual:pwa-register';

const REGISTER_SW = true;

/** How long to wait for the new worker to take control before reloading anyway. */
export const RELOAD_FALLBACK_MS = 3_000;

const [updateStatus, setUpdateStatus] = createSignal<0 | 1 | 2>(0);
const [registration, setRegistration] = createSignal<ServiceWorkerRegistration>();

// The plugin's update function: posts SKIP_WAITING to the waiting worker, if any.
const activateWaitingWorker = REGISTER_SW
	? registerSW({
			onNeedRefresh() {
				setUpdateStatus(2);
			},
			onBeginUpdate() {
				setUpdateStatus(1);
			},
			onOfflineReady() {
				setUpdateStatus(0);
			},
			onRegisteredSW(_swScriptUrl, reg) {
				setRegistration(reg);
			},
		})
	: () => {};

/**
 * Loads the new version. The plugin's own update only activates a waiting
 * worker, and only reloads when that worker takes over a page it was already
 * controlling, so a page without a controller (first visit, hard reload) or
 * without a waiting worker (it activated straight away) never reloaded.
 */
const updateSW = () => {
	if (updateStatus() !== 2) {
		return;
	}

	setUpdateStatus(1);

	const reload = () => location.reload();

	if (!registration()?.waiting) {
		// Nothing left to activate: the new worker is already active, this page
		// just isn't running it yet.
		reload();
		return;
	}

	// A page without a controller gets no controllerchange, hence the fallback.
	const fallback = setTimeout(reload, RELOAD_FALLBACK_MS);
	navigator.serviceWorker.addEventListener(
		'controllerchange',
		() => {
			clearTimeout(fallback);
			reload();
		},
		{ once: true },
	);

	activateWaitingWorker();
};

export { updateStatus, updateSW, registration };
