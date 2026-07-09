import { describe, expect, it } from 'bun:test';
import { Elysia } from 'elysia';
import { generateState, oauth2 } from '../src';

describe('plugin structure', () => {
	it('should return an Elysia plugin with derive', () => {
		const app = new Elysia().use(oauth2({}));
		expect(app).toBeInstanceOf(Elysia);
	});

	it('should derive oauth2 property on context', async () => {
		const app = new Elysia().use(oauth2({})).get('/test', ({ oauth2: o }) => {
			expect(o).toBeDefined();
			expect(typeof o.createURL).toBe('function');
			expect(typeof o.redirect).toBe('function');
			expect(typeof o.authorize).toBe('function');
			expect(typeof o.refresh).toBe('function');
			expect(typeof o.revoke).toBe('function');
			return 'ok';
		});

		const res = await app.handle(new Request('http://localhost/test'));
		expect(await res.text()).toBe('ok');
	});
});

describe('authorize - state mismatch', () => {
	it('should throw STATE_MISMATCH when query.state does not match cookie state', async () => {
		const app = new Elysia()
			.use(oauth2({}))
			.get('/callback', async ({ oauth2 }) => oauth2.authorize());

		const res = await app.handle(
			new Request('http://localhost/callback?state=bad&code=abc'),
		);
		expect(res.status).toBe(500);
	});
});

describe('authorize - missing provider', () => {
	it('should throw when cookie state has unknown provider', async () => {
		const app = new Elysia()
			.use(oauth2({}))
			.get('/callback', async ({ oauth2 }) => oauth2.authorize());

		const state = generateState('Google');
		const res = await app.handle(
			new Request(`http://localhost/callback?state=${state}&code=abc`, {
				headers: { cookie: `state=${state}` },
			}),
		);
		expect(res.status).toBe(500);
	});
});

describe('createURL', () => {
	it('should set state cookie', async () => {
		const app = new Elysia()
			.use(
				oauth2({
					GitHub: ['client_id', 'client_secret', 'http://localhost/callback'],
				}),
			)
			.get('/login', ({ oauth2 }) => oauth2.createURL('GitHub', []));

		const res = await app.handle(new Request('http://localhost/login'));
		const setCookie = res.headers.get('set-cookie');
		expect(setCookie).toBeDefined();
		expect(setCookie).toContain('state=');
	});

	it('should return a URL with the correct origin', async () => {
		const app = new Elysia()
			.use(
				oauth2({
					GitHub: ['client_id', 'client_secret', 'http://localhost/callback'],
				}),
			)
			.get('/login', ({ oauth2 }) =>
				oauth2.createURL('GitHub', ['read:user'], undefined).toString(),
			);

		const res = await app.handle(new Request('http://localhost/login'));
		const url = new URL(await res.text());
		expect(url.origin).toBe('https://github.com');
	});
});

describe('redirect', () => {
	it('should redirect to the provider authorization URL', async () => {
		const app = new Elysia()
			.use(
				oauth2({
					GitHub: ['client_id', 'client_secret', 'http://localhost/callback'],
				}),
			)
			.get('/login', ({ oauth2 }) =>
				oauth2.redirect('GitHub', ['read:user'], undefined),
			);

		const res = await app.handle(new Request('http://localhost/login'));
		expect(res.status).toBe(302);
		const location = res.headers.get('location');
		expect(location).toBeDefined();
		expect(location).toContain('https://github.com/login/oauth/authorize');
	});
});

describe('refresh / revoke errors', () => {
	it('should throw when refreshing without a provider instance', async () => {
		const app = new Elysia().use(oauth2({})).get(
			'/refresh',
			// @ts-expect-error - no providers → keyof T is never
			async ({ oauth2 }) => oauth2.refresh('GitHub', 'token'),
		);

		const res = await app.handle(new Request('http://localhost/refresh'));
		expect(res.status).toBe(500);
	});

	it('should throw when revoking without a provider instance', async () => {
		const app = new Elysia().use(oauth2({})).get(
			'/revoke',
			// @ts-expect-error - no providers → keyof T is never
			async ({ oauth2 }) => oauth2.revoke('GitHub', 'token'),
		);

		const res = await app.handle(new Request('http://localhost/revoke'));
		expect(res.status).toBe(500);
	});
});
