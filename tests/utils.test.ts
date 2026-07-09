import { describe, expect, it } from 'bun:test';
import { generateState, notProviders, parseState } from '../src';

describe('notProviders', () => {
	it('should exclude non-provider Arctic exports', () => {
		expect(notProviders).toContain('generateCodeVerifier');
		expect(notProviders).toContain('generateState');
		expect(notProviders).toContain('decodeIdToken');
		expect(notProviders).toContain('OAuth2RequestError');
		expect(notProviders).toContain('ArcticFetchError');
		expect(notProviders).toContain('OAuth2Tokens');
		expect(notProviders).toContain('CodeChallengeMethod');
		expect(notProviders).toContain('UnexpectedErrorResponseBodyError');
		expect(notProviders).toContain('UnexpectedResponseError');
		expect(notProviders).toContain('OAuth2Client');
	});

	it('should not include actual provider names', () => {
		expect(notProviders).not.toContain('GitHub');
		expect(notProviders).not.toContain('Google');
		expect(notProviders).not.toContain('Discord');
	});
});

describe('generateState / parseState', () => {
	it('should roundtrip state with a provider', () => {
		const state = generateState('GitHub');
		const parsed = parseState(state);
		expect(parsed.provider).toBe('GitHub');
		expect(parsed.csrf).toBeDefined();
		expect(typeof parsed.csrf).toBe('string');
		expect(parsed.csrf.length).toBeGreaterThan(0);
	});

	it('should roundtrip state with payload', () => {
		const payload = { userId: 42, role: 'admin' };
		const state = generateState('Google', payload);
		const parsed = parseState(state);
		expect(parsed.provider).toBe('Google');
		expect(parsed.payload).toEqual(payload);
	});

	it('should produce different CSRF tokens each call', () => {
		const a = generateState('GitHub');
		const b = generateState('GitHub');
		const parsedA = parseState(a);
		const parsedB = parseState(b);
		expect(parsedA.csrf).not.toBe(parsedB.csrf);
	});
});
