import type { RegisterSWOptions } from 'vite-plugin-pwa/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// `virtual:pwa-register` only exists in the Vite build. Stand in for it, keeping
// the options the module registers with so the tests can play the plugin's part.
const plugin = vi.hoisted(() => ({
	options: undefined as RegisterSWOptions | undefined,
	activate: undefined as ReturnType<typeof vi.fn> | undefined,
}));

vi.mock('virtual:pwa-register', () => ({
	registerSW: (options: RegisterSWOptions) => {
		plugin.options = options;
		return plugin.activate;
	},
}));

let serviceWorker: EventTarget;
let reload: ReturnType<typeof vi.fn>;
let page: EventTarget & { hidden: boolean };
let onLine: boolean;

/** Loads a fresh copy of the module and has the plugin report an update ready. */
const loadWithUpdateReady = async ({ waiting }: { waiting: boolean }) => {
	vi.resetModules();
	plugin.activate = vi.fn();

	const mod = await import('./service-worker');

	const registration = { waiting: waiting ? {} : null } as ServiceWorkerRegistration;
	plugin.options!.onRegisteredSW!('/sw.js', registration);
	plugin.options!.onNeedRefresh!();

	return mod;
};

beforeEach(() => {
	vi.useFakeTimers();

	serviceWorker = new EventTarget();
	reload = vi.fn();

	page = Object.assign(new EventTarget(), { hidden: false });
	onLine = true;

	vi.stubGlobal('navigator', {
		serviceWorker,
		get onLine() {
			return onLine;
		},
	});
	vi.stubGlobal('document', page);
	vi.stubGlobal('location', { reload });
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('updateSW', () => {
	it('reloads straight away when no worker is waiting, as the new one is already active', async () => {
		const { updateSW } = await loadWithUpdateReady({ waiting: false });

		updateSW();

		expect(reload).toHaveBeenCalledTimes(1);
	});

	it('activates the waiting worker and reloads once it takes control', async () => {
		const { updateSW, RELOAD_FALLBACK_MS } = await loadWithUpdateReady({ waiting: true });

		updateSW();
		expect(plugin.activate).toHaveBeenCalledTimes(1);
		expect(reload).not.toHaveBeenCalled();

		serviceWorker.dispatchEvent(new Event('controllerchange'));
		expect(reload).toHaveBeenCalledTimes(1);

		// The fallback doesn't reload a second time.
		vi.advanceTimersByTime(RELOAD_FALLBACK_MS);
		expect(reload).toHaveBeenCalledTimes(1);
	});

	it('reloads anyway when the page never changes controller', async () => {
		// A page that no worker controls gets no `controllerchange`.
		const { updateSW, RELOAD_FALLBACK_MS } = await loadWithUpdateReady({ waiting: true });

		updateSW();
		vi.advanceTimersByTime(RELOAD_FALLBACK_MS - 1);
		expect(reload).not.toHaveBeenCalled();

		vi.advanceTimersByTime(1);
		expect(reload).toHaveBeenCalledTimes(1);
	});

	it('leaves the ready state on click, disabling the button, and ignores repeat clicks', async () => {
		const { updateSW, updateStatus } = await loadWithUpdateReady({ waiting: true });
		expect(updateStatus()).toBe(2);

		updateSW();
		expect(updateStatus()).not.toBe(2);

		updateSW();
		expect(plugin.activate).toHaveBeenCalledTimes(1);
	});
});

describe('reloadApp', () => {
	it('applies an update that is ready', async () => {
		const { reloadApp } = await loadWithUpdateReady({ waiting: true });

		reloadApp();
		expect(plugin.activate).toHaveBeenCalledTimes(1);
		expect(reload).not.toHaveBeenCalled();

		serviceWorker.dispatchEvent(new Event('controllerchange'));
		expect(reload).toHaveBeenCalledTimes(1);
	});

	it('reloads the page when there is no update', async () => {
		vi.resetModules();
		plugin.activate = vi.fn();
		const { reloadApp } = await import('./service-worker');

		reloadApp();
		expect(reload).toHaveBeenCalledTimes(1);
		expect(plugin.activate).not.toHaveBeenCalled();
	});

	it('still works after someone stopped the first reload to keep an unsent post', async () => {
		const { reloadApp } = await loadWithUpdateReady({ waiting: true });

		reloadApp();
		serviceWorker.dispatchEvent(new Event('controllerchange'));
		expect(reload).toHaveBeenCalledTimes(1);

		reloadApp();
		expect(reload).toHaveBeenCalledTimes(2);
	});
});

describe('updateButton', () => {
	it('stays hidden while the new version downloads', async () => {
		vi.resetModules();
		const { updateButton } = await import('./service-worker');

		expect(updateButton()).toBe('hidden');

		plugin.options!.onBeginUpdate!();
		expect(updateButton()).toBe('hidden');
	});

	it('shows once the update is ready, and stays up while the page reloads', async () => {
		const { updateSW, updateButton } = await loadWithUpdateReady({ waiting: true });
		expect(updateButton()).toBe('ready');

		updateSW();
		expect(updateButton()).toBe('reloading');
	});
});

describe('looking for updates', () => {
	/** Loads a fresh copy of the module with a registered worker and no update yet. */
	const load = async (update = vi.fn(async () => {})) => {
		vi.resetModules();

		const mod = await import('./service-worker');
		plugin.options!.onRegisteredSW!('/sw.js', { update } as unknown as ServiceWorkerRegistration);

		return { update, interval: mod.UPDATE_CHECK_INTERVAL_MS };
	};

	const setHidden = (hidden: boolean) => {
		page.hidden = hidden;
		page.dispatchEvent(new Event('visibilitychange'));
	};

	it('keeps checking while the page stays open', async () => {
		const { update, interval } = await load();
		// Loading the page already checked.
		expect(update).not.toHaveBeenCalled();

		vi.advanceTimersByTime(interval);
		expect(update).toHaveBeenCalledTimes(1);

		vi.advanceTimersByTime(interval);
		expect(update).toHaveBeenCalledTimes(2);
	});

	it('waits while the page is hidden, then checks as soon as it is shown', async () => {
		const { update, interval } = await load();

		setHidden(true);
		vi.advanceTimersByTime(interval * 5);
		expect(update).not.toHaveBeenCalled();

		setHidden(false);
		expect(update).toHaveBeenCalledTimes(1);
	});

	it('does not check each time someone switches back to the tab', async () => {
		const { update } = await load();

		for (let i = 0; i < 5; i++) {
			setHidden(true);
			setHidden(false);
		}

		expect(update).not.toHaveBeenCalled();
	});

	it('waits for a connection', async () => {
		const { update, interval } = await load();

		onLine = false;
		vi.advanceTimersByTime(interval * 2);
		expect(update).not.toHaveBeenCalled();

		onLine = true;
		vi.advanceTimersByTime(interval);
		expect(update).toHaveBeenCalledTimes(1);
	});

	it('stops once an update is ready', async () => {
		const { update, interval } = await load();

		plugin.options!.onNeedRefresh!();
		vi.advanceTimersByTime(interval * 2);
		expect(update).not.toHaveBeenCalled();
	});

	it('tries again after a failed check', async () => {
		const { update, interval } = await load(vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));

		await vi.advanceTimersByTimeAsync(interval);
		await vi.advanceTimersByTimeAsync(interval);
		expect(update).toHaveBeenCalledTimes(2);
	});
});
