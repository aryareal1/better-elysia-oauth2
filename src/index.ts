import * as arctic from 'arctic';
import Elysia from 'elysia';
import type { ElysiaCookie } from 'elysia/cookies';
import type {
	ElysiaOAuth2Options,
	OAuth2Response,
	OpenIDConnect,
	Provider,
	ProviderAuthorizeOptions,
	ProviderInstance,
	ProviderOptions,
	ProviderURLOptions,
	RefreshableProvider,
	RevokableProvider,
} from './types';
import { generateState, parseState } from './utils';

export {
	ArcticFetchError,
	decodeIdToken,
	generateCodeVerifier,
	OAuth2RequestError,
	OAuth2Tokens,
} from 'arctic';
export type * from './types';
export * from './utils';

/**
 * Elysia Plugin for OAuth 2.0 Authorization Flow.
 * @param providers Declare providers options and creds.
 * @param config Optional configuration.
 * @returns
 */
export function oauth2<T extends ProviderOptions>(
	providers: T,
	config: ElysiaOAuth2Options = {},
) {
	const cookieProps = {
		secure: process.env.NODE_ENV === 'production',
		httpOnly: true,
		sameSite: 'lax',
		path: '/',
		maxAge: 60 * 10,
		...config.cookie,
	} as const satisfies ElysiaCookie;

	return new Elysia()
		.error('OAUTH2_REQUEST_ERROR', arctic.OAuth2RequestError)
		.error('ARCTIC_FETCH_ERROR', arctic.ArcticFetchError)
		.derive(({ query, cookie, redirect }) => {
			const instances = {} as {
				[K in keyof T]: ProviderInstance<K & Provider>;
			};

			for (const provider of Object.keys(providers) as Provider[]) {
				// @ts-expect-error `provider` is used correctly.
				instances[provider] = new arctic[provider](...providers[provider]);
			}

			return {
				oauth2: {
					/**
					 * Create an authorization URL for end-user to redirect to.
					 * @param provider The provider to create from.
					 * @param payload Optional data to store in state for use later.
					 * @returns
					 */
					createURL<P extends keyof T>(
						provider: P & Provider,
						...options: ProviderURLOptions<P & Provider>
					) {
						const opts = options.slice();

						const state = generateState(provider, opts.pop());
						cookie.state?.set({
							value: state,
							...cookieProps,
						});

						if (instances[provider].validateAuthorizationCode.length > 1) {
							const codeVerifier = arctic.generateCodeVerifier();
							cookie.code_verifier?.set({
								value: codeVerifier,
								...cookieProps,
							});
							opts.unshift(codeVerifier);
						}

						// @ts-expect-error `opts` is valid for args.
						return instances[provider].createAuthorizationURL(state, ...opts);
					},
					/**
					 * Create an authorization URL and immediately redirect the end-user to it.
					 * @param provider The provider to authenticate from.
					 * @param options Optional data to store in state for use later.
					 * @returns
					 */
					redirect<P extends keyof T>(
						provider: P & Provider,
						...options: ProviderURLOptions<P & Provider>
					) {
						return redirect(this.createURL(provider, ...options).href);
					},
					/**
					 * Validate and authorize the code for callback.
					 * @param provider The provider to validate.
					 * @returns
					 */
					async authorize<V, P extends keyof T = keyof T>(
						provider?: P & Provider,
						...options: ProviderAuthorizeOptions<P & Provider>
					) {
						const opts = options.slice();

						const state = cookie.state?.value as string;
						const codeVerifier = cookie.code_verifier?.value as string;
						cookie.state?.remove();
						cookie.code_verifier?.remove();

						if (query.state !== state) throw Error('STATE_MISMATCH');

						let { provider: selectedProvider, payload } = parseState(state);
						if (provider) selectedProvider = provider;
						const instance = instances[selectedProvider];
						if (!instance)
							throw Error(
								`Unknown provider: ${selectedProvider}. If you think this is a bug, please open an issue.`,
							);

						if (instance.validateAuthorizationCode.length > 1) {
							if (!codeVerifier)
								throw Error(
									`Missing code_verifier for ${selectedProvider}. If you think this is a bug, please open an issue.`,
								);
							opts.unshift(codeVerifier);
						}

						const tokens = await instance
							// @ts-expect-error `opts` is valid for args.
							?.validateAuthorizationCode(query.code, ...opts);

						const openId = tokens?.idToken()
							? (arctic.decodeIdToken(tokens.idToken()) as OpenIDConnect)
							: undefined;

						return {
							tokens,
							provider: selectedProvider,
							payload,
							openId,
						} as OAuth2Response<V>;
					},
					/**
					 * Generate new access token using a valid refresh token.
					 * @param provider
					 * @returns
					 */
					async refresh<P extends keyof T & RefreshableProvider>(
						provider: P,
						...options: Parameters<ProviderInstance<P>['refreshAccessToken']>
					) {
						// @ts-expect-error `options` is valid for args.
						return instances[provider].refreshAccessToken(...options);
					},
					/**
					 * Revoke token.
					 * @param provider
					 * @returns
					 */
					async revoke<P extends keyof T & RevokableProvider>(
						provider: P,
						...options: Parameters<ProviderInstance<P>['revokeToken']>
					) {
						// @ts-expect-error `options` is valid for args.
						return instances[provider].revokeToken(...options);
					},
				},
			};
		})
		.as('scoped');
}

export default oauth2;
