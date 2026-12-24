import { jest } from '@jest/globals';

const reject = (message) => jest.fn(async () => Promise.reject(new Error(message)));
const fetchVES = reject('404');
const other = reject('No data found');

jest.unstable_mockModule('#helpers/logger.js', () => ({ default: { info() {}, warn() {}, error() {} } }));
jest.unstable_mockModule('#helpers/notify.js', () => ({ notify() {} }));
jest.unstable_mockModule('#helpers/config.js', () => ({
	default: { apis: { ves: { enabled: true }, mot: {}, vin: {} }, cache: {}, notifications: {} },
}));
jest.unstable_mockModule('#helpers/apis/dvlaVES.js', () => ({ fetchVES }));
jest.unstable_mockModule('#helpers/apis/dvsaMOT.js', () => ({ fetchMOT: other }));
jest.unstable_mockModule('#helpers/apis/hpiEuro.js', () => ({ fetchEuro: other }));
jest.unstable_mockModule('#helpers/apis/at.js', () => ({ fetchAT: other }));
jest.unstable_mockModule('#helpers/apis/vin.js', () => ({ fetchVIN: other }));

const { fetchVehicleData } = await import('#helpers/apis/fetchVehicleData.js');

describe('fetchVehicleData', () => {
	test('should return no data when DVLA has no such vehicle', async () => {
		expect(await fetchVehicleData('ZZ99ZZZ')).toStrictEqual({ data: {}, failed: ['ves', 'euro', 'hpi'] });
	});

	test('should throw when every API fails for another reason', async () => {
		fetchVES.mockRejectedValueOnce(new Error('503'));
		await expect(fetchVehicleData('ZZ99ZZZ')).rejects.toThrow('All APIs failed');
	});

	test('should name the failed APIs when some succeed', async () => {
		fetchVES.mockResolvedValueOnce({ make: 'FORD' });
		expect(await fetchVehicleData('AB12CDE')).toStrictEqual({ data: { ves: { make: 'FORD' } }, failed: ['euro', 'hpi'] });
	});
});
