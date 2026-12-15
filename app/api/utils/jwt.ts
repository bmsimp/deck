/**
 * Decodes the payload of a JWT, without verifying it.
 * `@atcute/client` no longer exposes its internal JWT helper.
 */
export const decodeJwt = (token: string): unknown => {
	const part = token.split('.')[1];

	if (typeof part !== 'string') {
		throw new Error(`invalid token: missing part 2`);
	}

	let b64 = part.replace(/-/g, '+').replace(/_/g, '/');
	switch (b64.length % 4) {
		case 0:
			break;
		case 2:
			b64 += '==';
			break;
		case 3:
			b64 += '=';
			break;
		default:
			throw new Error(`invalid token: invalid b64 for part 2`);
	}

	const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
	return JSON.parse(new TextDecoder().decode(bytes));
};
