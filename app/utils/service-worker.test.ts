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

	vi.stubGlobal('navigator', { serviceWorker });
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
		const { updateSW } = await loadWithUpdateReady({ waiting: true });

		updateSW();
		expect(plugin.activate).toHaveBeenCalledTimes(1);
		expect(reload).not.toHaveBeenCalled();

		serviceWorker.dispatchEvent(new Event('controllerchange'));
		expect(reload).toHaveBeenCalledTimes(1);

		// The fallback doesn't reload a second time.
		vi.runAllTimers();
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
