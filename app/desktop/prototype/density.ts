// PROTOTYPE (#139, branch prototype/139-density): throwaway. Never merge.
//
// Density: an app setting plus a per-column override ("Same as app" by default),
// following the font size pattern decided in #135. Stored in localStorage only.

import { createSignal } from 'solid-js';

export type Density = 'comfortable' | 'compact';
export type PaneDensity = Density | 'inherit';

const APP_KEY = 'proto-density-app';
const PANE_KEY = 'proto-density-panes';

const readPanes = (): Record<string, PaneDensity> => {
	try {
		return JSON.parse(localStorage.getItem(PANE_KEY) || '{}');
	} catch {
		return {};
	}
};

const [appDensity, setAppDensityRaw] = createSignal<Density>(
	(localStorage.getItem(APP_KEY) as Density) || 'comfortable',
);
const [paneDensities, setPaneDensities] = createSignal(readPanes());

export { appDensity };

export const setAppDensity = (next: Density) => {
	localStorage.setItem(APP_KEY, next);
	setAppDensityRaw(next);
};

export const getPaneDensity = (paneId: string): PaneDensity => paneDensities()[paneId] ?? 'inherit';

export const setPaneDensity = (paneId: string, next: PaneDensity) => {
	const map = { ...paneDensities(), [paneId]: next };
	localStorage.setItem(PANE_KEY, JSON.stringify(map));
	setPaneDensities(map);
};

export const resolvePaneDensity = (paneId: string): Density => {
	const own = getPaneDensity(paneId);
	return own === 'inherit' ? appDensity() : own;
};
