import { jest } from '@jest/globals';

jest.unstable_mockModule('#helpers/config.js', () => ({ default: { apis: { ves: { key: 'v' }, mot: { key: 'm' } } } }));
jest.unstable_mockModule('#helpers/auth/msal.js', () => ({ getAccessToken: async () => 'token' }));

const { fetchVES } = await import('#helpers/apis/dvlaVES.js');
const { fetchMOT } = await import('#helpers/apis/dvsaMOT.js');
const { fetchEuro } = await import('#helpers/apis/hpiEuro.js');
const { fetchAT } = await import('#helpers/apis/at.js');

const respond = (body, status = 200) => {
	global.fetch = jest.fn(async () => ({ ok: status === 200, status, json: async () => body }));
};

describe.each([
	['fetchVES', fetchVES, { make: 'FORD' }, { make: 'FORD' }],
	['fetchMOT', fetchMOT, { make: 'FORD' }, { make: 'FORD' }],
	['fetchEuro', fetchEuro, { euroStatus: 'EURO 5' }, { euroStatus: 'EURO 5' }],
	['fetchAT', fetchAT, { data: { vehicle: { vrmLookup: { make: 'Ford' } } } }, { make: 'Ford' }],
])('%s', (_, fetchApi, body, expected) => {
	test('should return the vehicle, with a timeout on the request', async () => {
		respond(body);
		expect(await fetchApi('AB12CDE')).toStrictEqual(expected);
		expect(global.fetch.mock.lastCall[1].signal).toBeInstanceOf(AbortSignal);
	});

	test('should throw the status of a failed request', async () => {
		respond({}, 404);
		await expect(fetchApi('AB12CDE')).rejects.toThrow('404');
	});
});

test.each([
	['fetchEuro', fetchEuro, { error: 'none' }],
	['fetchAT', fetchAT, { data: { vehicle: { vrmLookup: null } } }],
])('%s should throw when there is no data', async (_, fetchApi, body) => {
	respond(body);
	await expect(fetchApi('AB12CDE')).rejects.toThrow('No data found');
});

test('fetchVES should send JSON', async () => {
	respond({});
	await fetchVES('AB12CDE');
	expect(global.fetch.mock.lastCall[1].headers['content-type']).toBe('application/json');
});
