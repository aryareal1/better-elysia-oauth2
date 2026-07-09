import type * as arctic from 'arctic';
import type { ElysiaCookie } from 'elysia/cookies';
import type { notProviders } from './utils';

export type Arctic = typeof arctic;
export type Provider = Exclude<keyof Arctic, (typeof notProviders)[number]>;
export type RefreshableProvider = {
	[K in Provider]: ProviderInstance<K> extends { refreshAccessToken: Function }
		? K
		: never;
}[Provider];
export type RevokableProvider = {
	[K in Provider]: ProviderInstance<K> extends { revokeToken: Function }
		? K
		: never;
}[Provider];

export type ProviderOptions = {
	[K in Provider]?: ProviderParameters<ConstructorParameters<Arctic[K]>>;
};
export interface ElysiaOAuth2Options {
	cookie?: Omit<ElysiaCookie, 'value'>;
}

export type ProviderParameters<T extends any[]> = T extends [
	...infer R,
	redirectURI: string,
]
	? [...R, redirectURI: RedirectURI]
	: T;
export type ProviderInstance<T extends Provider> = InstanceType<Arctic[T]>;

export type ProviderURLOptions<T extends Provider> = [
	...(Parameters<ProviderInstance<T>['createAuthorizationURL']> extends [
		state: string,
		...infer R,
	]
		? R extends [codeVerifier: string, ...infer R]
			? R
			: R
		: Parameters<ProviderInstance<T>['createAuthorizationURL']>),
	payload?: unknown,
];
export type ProviderAuthorizeOptions<T extends Provider> =
	Parameters<ProviderInstance<T>['validateAuthorizationCode']> extends [
		code: string,
		...infer R,
	]
		? R extends [codeVerifier: string, ...infer R]
			? R
			: R
		: Parameters<ProviderInstance<T>['validateAuthorizationCode']>;

export type RedirectURI = string | ((request: Request) => string);
export interface OAuth2State<P extends Provider = Provider, T = unknown> {
	csrf: string;
	provider: P;
	payload?: T;
}
export interface OAuth2Response<V> {
	/**
	 * The tokens info returned from Arctic.
	 */
	tokens: arctic.OAuth2Tokens;
	/**
	 * Provider that used for the authentication.
	 */
	provider: Provider;
	/**
	 * Stored payload in the state.
	 */
	payload: V;
	/**
	 * OpenID Connect information when it exists.
	 */
	openId?: OpenIDConnect;
}
export interface OpenIDConnect {
	/**
	 * **Issuer Identifier**:
	 * Identifies the OpenID Provider that issued the ID Token.
	 *
	 * @example 'https://accounts.google.com'
	 */
	iss: string;
	/**
	 * **Subject Identifier**:
	 * A unique and never-reassigned identifier for the authenticated user
	 * within the issuer.
	 */
	sub: string;
	/**
	 * **Audience**:
	 * Identifies the intended recipient(s) of the ID Token.
	 * Usually the OAuth Client ID.
	 */
	aud: string | string[];
	/**
	 * **Expiration time**:
	 * Unix timestamp (seconds) after which the ID Token must not be accepted.
	 */
	exp: number;
	/**
	 * **Issued-at time**:
	 * Unix timestamp (seconds) when the ID Token was issued.
	 */
	iat: number;
	[key: string]: unknown;
}
