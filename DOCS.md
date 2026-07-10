# better-elysia-oauth2 Documentation

## Table of Contents

- [better-elysia-oauth2 Documentation](#better-elysia-oauth2-documentation)
  - [Table of Contents](#table-of-contents)
  - [Installation](#installation)
  - [Usage](#usage)
    - [Setup Providers](#setup-providers)
      - [Dynamic Redirect URI](#dynamic-redirect-uri)
    - [Create Authorization URL](#create-authorization-url)
      - [redirect](#redirect)
      - [createURL](#createurl)
    - [Handle the Callback](#handle-the-callback)
      - [Provider Specified](#provider-specified)
      - [Type-safe payload](#type-safe-payload)
      - [OpenID Connect on callback](#openid-connect-on-callback)
    - [Refresh Tokens](#refresh-tokens)
    - [Revoke Tokens](#revoke-tokens)
  - [Concepts](#concepts)
    - [Dynamic Redirect URI](#dynamic-redirect-uri-1)
    - [Payload Passthrough](#payload-passthrough)
    - [OpenID Connect](#openid-connect)
  - [Error Handling](#error-handling)
    - [Common errors](#common-errors)
  - [Configuration](#configuration)
    - [Cookie](#cookie)
  - [API Reference](#api-reference)
    - [`oauth2(providers, config?)`](#oauth2providers-config)
    - [Context: `oauth2`](#context-oauth2)
      - [`oauth2.createURL(provider, ...options)`](#oauth2createurlprovider-options)
      - [`oauth2.redirect(provider, ...options)`](#oauth2redirectprovider-options)
      - [`oauth2.authorize(provider?, ...options)`](#oauth2authorizeprovider-options)
      - [`oauth2.refresh(provider, ...args)`](#oauth2refreshprovider-args)
      - [`oauth2.revoke(provider, ...args)`](#oauth2revokeprovider-args)
    - [Exported utilities](#exported-utilities)
    - [Type exports](#type-exports)

---

## Installation

```bash
bun add better-elysia-oauth2 arctic
```

> **Note:** `arctic` is a peer dependency. When Arctic releases new providers, just update it independently:
> ```bash
> bun add arctic@latest
> ```
> All newly added providers become instantly available — no plugin update needed.

---

## Usage

### Setup Providers

Pass a configuration object to the `oauth2()` plugin where each **key** is an Arctic provider class name and the **value** is an array of its constructor arguments (the last argument must be the redirect URI).

```typescript
import { Elysia } from 'elysia';
import { oauth2 } from 'better-elysia-oauth2';

const app = new Elysia()
  .use(
    oauth2({
      GitHub: [
        process.env.GITHUB_CLIENT_ID!,
        process.env.GITHUB_CLIENT_SECRET!,
        'http://localhost:3000/auth/callback',
      ],
      Google: [
        process.env.GOOGLE_CLIENT_ID!,
        process.env.GOOGLE_CLIENT_SECRET!,
        'http://localhost:3000/auth/callback',
      ],
      Discord: [
        process.env.DISCORD_CLIENT_ID!,
        process.env.DISCORD_CLIENT_SECRET!,
        'http://localhost:3000/auth/callback'
        ],
    }),
  )
  .listen(3000);
```

The plugin supports **60+ providers** — any class exported by Arctic is automatically available. Refer to the [Arctic documentation](https://arcticjs.dev/) for the exact constructor parameters of each provider.

#### Dynamic Redirect URI

Instead of a static string, you can pass a **function** that receives the incoming `Request` object and returns the redirect URI. This is useful when your app's origin differs between environments (e.g., local dev vs. production, or multiple domains).

```typescript
import { Elysia } from 'elysia';
import { oauth2 } from 'better-elysia-oauth2';

const app = new Elysia()
  .use(
    oauth2({
      GitHub: [
        process.env.GITHUB_CLIENT_ID!,
        process.env.GITHUB_CLIENT_SECRET!,
        (request: Request) =>
          `${new URL(request.url).origin}/auth/callback`,
      ],
    }),
  )
  .listen(3000);
```

See the [Dynamic Redirect URI concept](#dynamic-redirect-uri-1) section for more details.

### Create Authorization URL

Once providers are configured, the `oauth2` object is available on every route's context with two methods to start the authorization flow.

#### redirect

The simplest approach — creates the authorization URL and immediately issues a **302 redirect** to the provider.

```typescript
app.get('/auth/github', ({ oauth2 }) =>
  oauth2.redirect('GitHub', ['read:user', 'repo']);
);
```

Arguments after the provider name are forwarded as additional parameters to Arctic's `createAuthorizationURL`. For most providers this is the **scopes array**. The **last argument** can optionally be a [payload](#payload-passthrough) value.

#### createURL

Use `createURL` when you need to inspect or modify the authorization URL before redirecting (e.g., adding search parameters like `access_type=offline` for Google).

```typescript
app.get('/auth/google', ({ oauth2, redirect }) => {
  const url = oauth2.createURL('Google', ['openid', 'email', 'profile']);
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'consent');
  return redirect(url.href);
});
```

`createURL` returns a standard `URL` object. It automatically:

- Generates a **CSRF state token** and stores it in a signed cookie
- Generates a **PKCE code verifier** if the provider requires it and stores it in a cookie
- Encodes the provider name and optional payload into the state cookie

### Handle the Callback

After the user authorizes your app, the provider redirects back to your redirect URI with a `code` and `state` query parameter. Call `authorize()` to validate and exchange the code for tokens.

```typescript
app.get('/auth/callback', async ({ oauth2 }) => {
  const { tokens, provider, payload, openId } = await oauth2.authorize();

  const accessToken = tokens.accessToken();
  // Store the token, create a session, etc.
});
```

The `authorize()` method:

1. Reads the `state` and `code_verifier` from cookies
2. Validates that `query.state` matches the cookie state (CSRF protection)
3. Clears the state and code_verifier cookies (single-use)
4. Extracts the provider name and payload from the state
5. Exchanges the authorization code for tokens via Arctic
6. Decodes the ID token if present (OpenID Connect)

#### Provider Specified

You can also explicitly specify which provider to authorize against by passing it as the first argument. This overrides whatever provider was encoded in the state cookie — useful when you have a single callback route handling multiple providers:

```typescript
// All providers redirect here: /auth/callback?provider=github
app.get('/auth/callback', async ({ oauth2, query }) => {
  const { tokens, provider, payload } = await oauth2.authorize(query.provider);
  // `provider` reflects the one you passed in
});
```

This pattern is handy when your callback URL is the same for every provider and you distinguish them via a query parameter rather than separate routes.

Returns an `OAuth2Response` object:

| Property   | Type                         | Description                                     |
| ---------- | ---------------------------- | ----------------------------------------------- |
| `tokens`   | `OAuth2Tokens`               | Token set from Arctic (access, refresh, id…)    |
| `provider` | `Provider`                   | The provider used for authentication            |
| `payload`  | `V` (generic)                | The payload stored in the state, or `undefined` |
| `openId`   | `OpenIDConnect \| undefined` | Decoded ID token payload, if available          |

#### Type-safe payload

If you pass a typed payload, the generic parameter on `authorize` infers the type:

```typescript
app.get('/auth/callback', async ({ oauth2 }) => {
  const { tokens, payload } = await oauth2.authorize<{ redirectBackTo: string }>();
  // payload.redirectBackTo is fully typed
});
```

#### OpenID Connect on callback

When the provider returns an ID token, `openId` is automatically populated:

```typescript
app.get('/auth/callback', async ({ oauth2 }) => {
  const { tokens, openId } = await oauth2.authorize();

  if (openId) {
    console.log('Welcome', openId.sub);     // Unique subject identifier
    console.log('Email', openId.email);     // If email scope was requested
    console.log('Issuer', openId.iss);      // e.g. https://accounts.google.com
  }
});
```

### Refresh Tokens

Providers that return a refresh token and support token refresh expose the `refresh` method.

```typescript
app.post('/refresh', async ({ oauth2, body }) => {
  const { tokens } = await oauth2.refresh('GitHub', body.refreshToken);
  const newAccessToken = tokens.accessToken();
  return { accessToken: newAccessToken };
});
```

The arguments are forwarded directly to Arctic's `refreshAccessToken` method, so consult the provider's Arctic documentation for exact parameters.

### Revoke Tokens

Providers that support token revocation expose the `revoke` method.

```typescript
app.post('/revoke', async ({ oauth2, body }) => {
  await oauth2.revoke('GitHub', body.accessToken);
  return { success: true };
});
```

The arguments are forwarded directly to Arctic's `revokeToken` method.

---

## Concepts

### Dynamic Redirect URI

Some applications need different redirect URIs depending on the incoming request — for example:

- **Multi-tenant apps** where each tenant has its own domain
- **Dev/Production parity** when the origin differs between environments
- **Proxy scenarios** when your app sits behind a reverse proxy with a different external URL

You can provide a **function** instead of a string as the redirect URI in your provider configuration:

```typescript
oauth2({
  GitHub: [
    process.env.GITHUB_CLIENT_ID!,
    process.env.GITHUB_CLIENT_SECRET!,
    (request: Request) => `${new URL(request.url).origin}/auth/callback`,
  ],
})
```

The function receives the raw `Request` object and must return a string. This function is called lazily — once when `createURL` or `redirect` is invoked — ensuring `request.url` reflects the actual incoming request at that moment.

### Payload Passthrough

The payload feature lets you embed arbitrary data in the authorization state, which is then returned to you in the callback — without external sessions or databases.

**Common use cases:**

- Remembering which page the user came from so you can redirect them back after login
- Storing a user ID or plan information before the user authorizes
- Passing tenant or organization context through the OAuth flow

```typescript
// Step 1 — Store the payload when creating the URL
app.get('/auth/github', ({ oauth2, query }) => {
  return oauth2.redirect('GitHub',
    ['read:user'],                               // Scopes
    { returnTo: query.redirect ?? '/dashboard' }, // Payload
  );
});

// Step 2 — Retrieve the payload on callback
app.get('/auth/callback', async ({ oauth2, redirect }) => {
  const { tokens, payload } = await oauth2.authorize<{ returnTo: string }>();

  return redirect(payload?.returnTo ?? '/');
});
```

**How it works under the hood:**

1. The payload is serialized into the state cookie as a base64url-encoded JSON string
2. The cookie is set with `httpOnly`, `secure` (in production), and `sameSite: lax`
3. On callback, the state is read from the cookie, parsed, and the payload is extracted
4. The cookie is immediately removed after `authorize()` is called — single use

**Security considerations:**

- The payload is **not encrypted**, only encoded. Never store sensitive data (passwords, secrets, PII) in the payload.
- The payload is protected from tampering by the CSRF state check — an attacker cannot forge a valid state without the cookie.

### OpenID Connect

[OpenID Connect](https://openid.net/connect/) (OIDC) is an identity layer built on top of OAuth 2.0. When a provider is OIDC-compliant (e.g., Google, Microsoft, Apple) and you request the `openid` scope, the provider returns an **ID token** — a signed JWT containing information about the authenticated user.

This plugin **automatically** detects and decodes the ID token for you:

```typescript
app.get('/auth/callback', async ({ oauth2 }) => {
  const { openId } = await oauth2.authorize();

  if (openId) {
    // Standard claims
    console.log(openId.iss);  // 'https://accounts.google.com'
    console.log(openId.sub);  // '1234567890'
    console.log(openId.aud);  // 'your-client-id'
    console.log(openId.exp);  // 1718000000
    console.log(openId.iat);  // 1717996400

    // Provider-specific claims (depending on scopes)
    console.log(openId.email);         // 'user@gmail.com'
    console.log(openId.email_verified); // true
    console.log(openId.name);          // 'John Doe'
    console.log(openId.picture);       // 'https://...'
  }
});
```

If the provider does not return an ID token (or the `openid` scope was not requested), `openId` is `undefined`.

The `OpenIDConnect` interface includes these standard [registered claims](https://openid.net/specs/openid-connect-core-1_0.html#StandardClaims):

| Claim | Type                 | Description                                       |
| ----- | -------------------- | ------------------------------------------------- |
| `iss` | `string`             | Issuer identifier                                 |
| `sub` | `string`             | Subject identifier — unique user ID at the issuer |
| `aud` | `string \| string[]` | Audience — your client ID                         |
| `exp` | `number`             | Expiration time (Unix timestamp, seconds)         |
| `iat` | `number`             | Issued at time (Unix timestamp, seconds)          |
| ...   | `unknown`            | Additional claims from the provider               |

---

## Error Handling

The plugin defines two custom Elysia error types that you can catch with Elysia's built-in `onError`:

```typescript
import { Elysia } from 'elysia';
import { oauth2, OAuth2RequestError, ArcticFetchError } from 'better-elysia-oauth2';

const app = new Elysia()
  .use(oauth2({ /* ... */ }))
  .onError(({ code, error, set }) => {
    switch (code) {
      case 'OAUTH2_REQUEST_ERROR':
        // The provider returned an error (e.g., invalid code, expired token)
        set.status = 400;
        return { error: 'OAuth provider error', message: error.message };

      case 'ARCTIC_FETCH_ERROR':
        // A network error occurred while contacting the provider
        set.status = 502;
        return { error: 'Failed to reach OAuth provider', message: error.message };
    }
  });
```

### Common errors

| Error                  | Cause                                                                |
| ---------------------- | -------------------------------------------------------------------- |
| `STATE_MISMATCH`       | The OAuth state in the query string doesn't match the cookie (CSRF). |
| `OAUTH2_REQUEST_ERROR` | Arctic's `OAuth2RequestError` — the provider rejected the request.   |
| `ARCTIC_FETCH_ERROR`   | Arctic's `ArcticFetchError` — a network or parsing failure.          |

---

## Configuration

The `oauth2()` plugin accepts an optional second argument with configuration options:

```typescript
oauth2(
  { /* providers */ },
  {
    cookie: {
      secure: true,
      httpOnly: true,
      sameSite: 'strict',
      path: '/',
      maxAge: 600,
    },
  },
);
```

### Cookie

The `cookie` property lets you override any cookie setting supported by Elysia's `ElysiaCookie` type (except `value`, which is set internally). These options apply to both the **state** and **code_verifier** cookies.

Default cookie values:

| Property   | Default Value        | Description                                  |
| ---------- | -------------------- | -------------------------------------------- |
| `secure`   | `true` in production | Only send over HTTPS                         |
| `httpOnly` | `true`               | Not accessible via JavaScript                |
| `sameSite` | `'lax'`              | CSRF protection while allowing top-level nav |
| `path`     | `'/'`                | Available across the entire site             |
| `maxAge`   | `600` (10 minutes)   | Expires after 10 minutes                     |

Example — custom cookie config for development:

```typescript
oauth2(
  { /* providers */ },
  {
    cookie: {
      secure: false,             // Allow HTTP in dev
      sameSite: 'lax',
      maxAge: 60 * 30,           // Extend to 30 minutes
      domain: '.example.com',    // Share across subdomains
    },
  },
```

---

## API Reference

### `oauth2(providers, config?)`

The main plugin function.

- **`providers`** — An object mapping provider names to their Arctic constructor argument arrays.
  - Keys: Any Arctic provider class name (e.g., `'GitHub'`, `'Google'`, `'Discord'`).
  - Values: Tuples matching the provider's constructor parameters, with the last element being a `RedirectURI` (string or `(request: Request) => string`).
- **`config`** — Optional. Object with a `cookie` property containing `ElysiaCookie` overrides (except `value`).

Returns an Elysia plugin instance (scoped).

---

### Context: `oauth2`

The plugin derives the `oauth2` object on every route's context with the following methods:

#### `oauth2.createURL(provider, ...options)`

Creates an authorization URL without redirecting.

- **`provider`** — The provider name (e.g., `'GitHub'`). Must be a configured key.
- **`...options`** — Provider-specific scopes/parameters. The last element can be a payload.
- **Returns** — `URL` object.

Automatically sets the `state` cookie (and `code_verifier` cookie for PKCE providers).

#### `oauth2.redirect(provider, ...options)`

Creates an authorization URL and immediately redirects the user.

- **`provider`** — The provider name.
- **`...options`** — Provider-specific scopes/parameters. The last element can be a payload.
- **Returns** — A redirect response (302).

Internally calls `createURL` and then `redirect()`.

#### `oauth2.authorize(provider?, ...options)`

Validates the authorization code and exchanges it for tokens.

- **`provider`** — Optional. Overrides the provider detected from the state cookie.
- **`...options`** — Additional options forwarded to `validateAuthorizationCode`.
- **Returns** — `Promise<OAuth2Response<V>>` where `V` is the payload type.

Clears the `state` and `code_verifier` cookies after successful validation.

#### `oauth2.refresh(provider, ...args)`

Refreshes an access token using a refresh token.

- **`provider`** — The provider name. Must support `refreshAccessToken`.
- **`...args`** — Forwarded to Arctic's `refreshAccessToken`.
- **Returns** — `Promise<OAuth2Tokens>`.

#### `oauth2.revoke(provider, ...args)`

Revokes a token.

- **`provider`** — The provider name. Must support `revokeToken`.
- **`...args`** — Forwarded to Arctic's `revokeToken`.
- **`Returns`** — `Promise<void>`.

---

### Exported utilities

| Export                 | Description                                                         |
| ---------------------- | ------------------------------------------------------------------- |
| `generateState`        | Generates a signed state string with provider and optional payload. |
| `parseState`           | Parses a state string back into an `OAuth2State` object.            |
| `generateCodeVerifier` | Re-exported from Arctic. Generates a PKCE code verifier.            |
| `decodeIdToken`        | Re-exported from Arctic. Decodes a JWT ID token payload.            |
| `OAuth2Tokens`         | Re-exported from Arctic. The token response class.                  |
| `OAuth2RequestError`   | Re-exported from Arctic. Error class for provider errors.           |
| `ArcticFetchError`     | Re-exported from Arctic. Error class for network errors.            |

---

### Type exports

| Type                       | Description                                        |
| -------------------------- | -------------------------------------------------- |
| `Provider`                 | Union of all Arctic provider class names.          |
| `ProviderOptions`          | Object type for provider configuration.            |
| `ProviderInstance<T>`      | Instance type for a given provider.                |
| `ProviderURLOptions<T>`    | Parameter tuple for `createURL` / `redirect`.      |
| `ProviderAuthorizeOptions` | Parameter tuple for `authorize`.                   |
| `OAuth2Response<V>`        | Return type of `authorize()`.                      |
| `OAuth2State<P, T>`        | Shape of the encoded state object.                 |
| `OpenIDConnect`            | Shape of the decoded ID token payload.             |
| `RedirectURI`              | String or function that returns a string.          |
| `ElysiaOAuth2Options`      | Configuration options type.                        |
| `RefreshableProvider`      | Subset of providers that support token refresh.    |
| `RevokableProvider`        | Subset of providers that support token revocation. |