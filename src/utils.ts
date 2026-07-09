import * as arctic from 'arctic';
import type { Arctic, OAuth2State, Provider } from './types';

/**
 * List of arctic properties that aren't providers.
 *
 * @kravetsone Declined PR in arctic repo https://github.com/pilcrowonpaper/arctic/pull/159
 */
export const notProviders = [
	// Helpers
	'generateCodeVerifier',
	'generateState',
	'decodeIdToken',

	// Error classes
	'OAuth2RequestError',
	'ArcticFetchError',

	// Other classes
	'OAuth2Tokens',
	'CodeChallengeMethod',
	'UnexpectedErrorResponseBodyError',
	'UnexpectedResponseError',
	'OAuth2Client',
] as const satisfies (keyof Arctic)[];

/**
 * Generate a random state with payload and provider info.
 * @param provider
 * @param payload
 */
export function generateState(provider: Provider, payload?: unknown) {
	return Buffer.from(
		JSON.stringify({
			csrf: arctic.generateState(),
			provider,
			payload,
		} as OAuth2State),
	).toBase64({ alphabet: 'base64url' });
}

/**
 * Parse state string into an object.
 * @param state
 */
export function parseState(state: string) {
	return JSON.parse(
		Buffer.from(state, 'base64url').toString('utf8'),
	) as OAuth2State;
}
