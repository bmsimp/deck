import type { AppBskyActorDefs } from '@atcute/bluesky';

type VerificationState = AppBskyActorDefs.VerificationState;
type VerificationView = AppBskyActorDefs.VerificationView;

/** `verifier` is a trusted verifier, `verified` is an account verified by one */
export type VerificationBadgeKind = 'verifier' | 'verified';

export const VERIFICATION_BADGE_LABELS: Record<VerificationBadgeKind, string> = {
	verifier: `Trusted verifier`,
	verified: `Verified account`,
};

export const getVerificationBadge = (
	verification: VerificationState | undefined,
	hidden: boolean,
): VerificationBadgeKind | null => {
	if (hidden || !verification) {
		return null;
	}

	if (verification.trustedVerifierStatus === 'valid') {
		return 'verifier';
	}

	if (verification.verifiedStatus === 'valid') {
		return 'verified';
	}

	return null;
};

export const getValidVerifications = (verification: VerificationState | undefined): VerificationView[] => {
	if (!verification) {
		return [];
	}

	return verification.verifications.filter((view) => view.isValid);
};
