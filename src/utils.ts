import type { Arctic } from './types';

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
