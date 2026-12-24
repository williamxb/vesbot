import { jest } from '@jest/globals';

const reject = (message) => jest.fn(async () => Promise.reject(new Error(message)));
const fetchVES = reject('404');
const notify = jest.fn();
const fetchVIN = reject('some_vin_error');
const other = reject('No data found');

jest.unstable_mockModule('#helpers/logger.js', () => ({ default: { info() {}, warn() {}, error() {} } }));
jest.unstable_mockModule('#helpers/notify.js', () => ({ notify }));
jest.unstable_mockModule('#helpers/config.js', () => ({
	default: { apis: { ves: { enabled: true }, mot: {}, vin: { enabled: true } }, cache: {}, notifications: {} },
}));
jest.unstable_mockModule('#helpers/apis/dvlaVES.js', () => ({ fetchVES }));
jest.unstable_mockModule('#helpers/apis/dvsaMOT.js', () => ({ fetchMOT: other }));
jest.unstable_mockModule('#helpers/apis/hpiEuro.js', () => ({ fetchEuro: other }));
jest.unstable_mockModule('#helpers/apis/at.js', () => ({ fetchAT: other }));
jest.unstable_mockModule('#helpers/apis/vin.js', () => ({ fetchVIN }));

const { fetchVehicleData } = await import('#helpers/apis/fetchVehicleData.js');

describe('fetchVehicleData', () => {
	beforeEach(() => notify.mockClear());

	test('should not send an alert when there is no such vehicle', async () => {
		await fetchVehicleData('ZZ99ZZZ');
		expect(notify).not.toHaveBeenCalled();
	});

	test('should only include real failures in an alert', async () => {
		fetchVES.mockResolvedValueOnce({ make: 'FORD' });
		await fetchVehicleData('AB12CDE');
		expect(notify).toHaveBeenCalledTimes(1);
		expect(notify).toHaveBeenCalledWith('warning', '**AB12CDE** \n**vin**: Error: some_vin_error\n');
	});

	test('should return no data when DVLA has no such vehicle', async () => {
		expect(await fetchVehicleData('ZZ99ZZZ')).toStrictEqual({ data: {}, failed: ['ves', 'vin', 'euro', 'hpi'] });
	});

	test('should throw when every API fails for another reason', async () => {
		fetchVES.mockRejectedValueOnce(new Error('503'));
		await expect(fetchVehicleData('ZZ99ZZZ')).rejects.toThrow('All APIs failed');
	});

	test('should name the failed APIs when some succeed', async () => {
		fetchVES.mockResolvedValueOnce({ make: 'FORD' });
		expect(await fetchVehicleData('AB12CDE')).toStrictEqual({
			data: { ves: { make: 'FORD' } },
			failed: ['vin', 'euro', 'hpi'],
		});
	});
});
