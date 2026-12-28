import { createSignal } from 'solid-js';
import { registerSW } from 'virtual:pwa-register';

const REGISTER_SW = true;

/** How long to wait for the new worker to take control before reloading anyway. */
export const RELOAD_FALLBACK_MS = 3_000;

/** How often an open page looks for a new version. */
export const UPDATE_CHECK_INTERVAL_MS = 10 * 60_000;

const [updateStatus, setUpdateStatus] = createSignal<0 | 1 | 2>(0);
const [registration, setRegistration] = createSignal<ServiceWorkerRegistration>();
const [reloading, setReloading] = createSignal(false);

/**
 * What the update button shows. It stays hidden while the new version
 * downloads, since it can't do anything yet, and appears once clicking it
 * loads the new version. After the click it stays up while the page reloads.
 */
export const updateButton = (): 'hidden' | 'ready' | 'reloading' => {
	if (reloading()) {
		return 'reloading';
	}

	return updateStatus() === 2 ? 'ready' : 'hidden';
};

/**
 * Browsers look for a new worker when a page loads, but not while it stays
 * open, and a deck can stay open for days.
 */
const keepLookingForUpdates = (reg: ServiceWorkerRegistration) => {
	let lastCheck = Date.now();

	const check = () => {
		if (
			document.hidden ||
			!navigator.onLine ||
			updateStatus() !== 0 ||
			Date.now() - lastCheck < UPDATE_CHECK_INTERVAL_MS
		) {
			return;
		}

		lastCheck = Date.now();

		// Fails if the server can't be reached, the next check tries again.
		reg.update().catch(() => {});
	};

	// Runs more often than it checks, to catch up soon after being offline.
	setInterval(check, 60_000);
	document.addEventListener('visibilitychange', check);
};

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

				if (reg) {
					keepLookingForUpdates(reg);
				}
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
	setReloading(true);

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

/**
 * Loads the page again, on the new version if one is ready. Leaving the page can
 * be refused to keep an unsent post, so this has to work more than once.
 */
export const reloadApp = () => {
	if (updateStatus() === 2) {
		updateSW();
	} else {
		location.reload();
	}
};

export { updateStatus, updateSW, registration };
