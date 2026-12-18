export interface HoverIntentOptions<T> {
	/** How long the pointer rests on a trigger before the card opens, in ms */
	openDelay: number;
	/** How long after the pointer leaves the trigger and the card it closes, in ms */
	closeDelay: number;
	/** Called with the trigger whose card should show, or null to close it */
	onChange(target: T | null): void;
}

export interface HoverIntent<T> {
	enterTrigger(target: T): void;
	leaveTrigger(target: T): void;
	enterCard(): void;
	leaveCard(): void;
	/** A mouse button went down outside the card */
	press(): void;
	close(): void;
}

/**
 * The timing of the profile hover card: it opens after the pointer rests on a
 * trigger, and closes a moment after the pointer leaves both the trigger and
 * the card, so the pointer can cross the gap between them.
 */
export const createHoverIntent = <T>(options: HoverIntentOptions<T>): HoverIntent<T> => {
	let current: T | null = null;
	let pending: T | null = null;
	let showTimer: ReturnType<typeof setTimeout> | undefined;
	let hideTimer: ReturnType<typeof setTimeout> | undefined;

	const set = (target: T | null) => {
		if (current !== target) {
			current = target;
			options.onChange(target);
		}
	};

	const cancelShow = () => {
		clearTimeout(showTimer);
		pending = null;
	};

	const cancelHide = () => {
		clearTimeout(hideTimer);
	};

	const scheduleHide = () => {
		if (current === null) {
			return;
		}

		cancelHide();
		hideTimer = setTimeout(() => set(null), options.closeDelay);
	};

	const close = () => {
		cancelShow();
		cancelHide();
		set(null);
	};

	return {
		enterTrigger(target) {
			if (target === current) {
				cancelShow();
				cancelHide();
				return;
			}

			if (target === pending) {
				return;
			}

			cancelShow();
			pending = target;
			showTimer = setTimeout(() => {
				pending = null;
				cancelHide();
				set(target);
			}, options.openDelay);
		},
		leaveTrigger(target) {
			if (target === pending) {
				cancelShow();
			}

			scheduleHide();
		},
		enterCard: cancelHide,
		leaveCard: scheduleHide,
		press: close,
		close,
	};
};
