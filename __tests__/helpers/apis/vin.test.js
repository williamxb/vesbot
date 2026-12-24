import { jest } from '@jest/globals';

jest.unstable_mockModule('#helpers/logger.js', () => ({ default: { info() {}, warn() {}, error() {} } }));
jest.unstable_mockModule('#helpers/config.js', () => ({
	default: { apis: { vin: { url: 'https://vin.test/lookup', authUrl: 'https://vin.test/login' } } },
}));

const { fetchVIN } = await import('#helpers/apis/vin.js');

let rejectTokens;
const countLogins = () => global.fetch.mock.calls.filter(([url]) => url.endsWith('/login')).length;

beforeEach(() => {
	rejectTokens = 0;
	jest.useFakeTimers();
	global.fetch = jest.fn(async (url) => {
		if (url.endsWith('/login')) return { ok: true, status: 200, json: async () => ({ token: { token: 'abc' } }) };
		if (rejectTokens-- > 0) return { ok: false, status: 401 };
		return { ok: true, status: 200, json: async () => ({ plate_lookup: { vin: 'X' } }) };
	});
});
afterEach(() => jest.useRealTimers());

// The token is shared by the whole module, so these run in order
describe('fetchVIN', () => {
	test('should log in once for several lookups', async () => {
		await fetchVIN('AB12CDE');
		await fetchVIN('AB12CDF');
		expect(countLogins()).toBe(1);
	});

	test('should log in again when the token is rejected', async () => {
		rejectTokens = 1;
		expect(await fetchVIN('AB12CDE')).toStrictEqual({ vin: 'X' });
		expect(countLogins()).toBe(1);
	});

	test('should log in again once the token is old', async () => {
		jest.advanceTimersByTime(600000);
		await fetchVIN('AB12CDE');
		expect(countLogins()).toBe(1);
	});

	test('should give every request a timeout', async () => {
		jest.advanceTimersByTime(600000);
		await fetchVIN('AB12CDE');
		for (const [, options] of global.fetch.mock.calls) expect(options.signal).toBeInstanceOf(AbortSignal);
	});
});
