import { jest } from '@jest/globals';
import { createChartConfig, createMileageStats } from '#helpers/formatting/createMileageStats.js';

const reading = (completedDate, odometerValue, odometerUnit = 'MI', testResult = 'PASSED') => ({
	completedDate: `${completedDate}T10:00:00Z`,
	odometerValue,
	odometerUnit,
	testResult,
});

describe('createMileageStats', () => {
	beforeEach(() => {
		global.fetch = jest.fn(() => Promise.reject(new Error('Network disabled in test')));
	});

	test('returns nothing without readings', async () => {
		const empty = {
			lastMileage: null,
			lastMileageDate: null,
			averageMileage: null,
			mileageWarning: null,
			mileageGraphUrl: null,
		};
		expect(await createMileageStats([])).toStrictEqual(empty);
		expect(await createMileageStats(null)).toStrictEqual(empty);
		expect(await createMileageStats([reading('2022-01-01', null)])).toStrictEqual(empty);
	});

	test('calculates the last reading and average from tests in any order', async () => {
		const result = await createMileageStats([
			reading('2025-01-01', '127000'),
			reading('2022-01-01', '100000'),
			reading('2024-01-01', '112000'),
		]);
		expect(result.lastMileage).toBe('127,000 mi');
		expect(result.averageMileage).toBe('about 9,000 mi a year');
		expect(result.mileageWarning).toBeNull();
		expect(result.mileageGraphUrl).toContain('quickchart.io');
	});

	test('warns about a drop and leaves out the average', async () => {
		const result = await createMileageStats([
			reading('2022-01-01', '100000'),
			reading('2023-01-01', '60000'),
			reading('2024-01-01', '70000'),
		]);
		expect(result.mileageWarning).toContain('Mileage dropped by 40,000');
		expect(result.mileageWarning).toContain('100,000 mi in 2022, then 60,000 mi in 2023');
		expect(result.averageMileage).toBeNull();
	});

	test('ignores small typing errors', async () => {
		const result = await createMileageStats([reading('2022-01-01', '100000'), reading('2023-01-01', '99500')]);
		expect(result.mileageWarning).toBeNull();
	});

	test('compares kilometres with miles', async () => {
		const higher = await createMileageStats([reading('2022-01-01', '160000', 'KM'), reading('2023-01-01', '100000')]);
		expect(higher.mileageWarning).toBeNull();

		const lower = await createMileageStats([reading('2022-01-01', '100000'), reading('2023-01-01', '100000', 'KM')]);
		expect(lower.mileageWarning).toContain('100,000 mi in 2022, then 100,000 km in 2023');
	});

	test('uses the short chart URL when QuickChart returns one', async () => {
		global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ success: true, url: 'https://short' }) }));
		expect((await createMileageStats([reading('2022-01-01', '1')])).mileageGraphUrl).toBe('https://short');
	});

	test('leaves out a chart whose fallback URL is too long for Discord', async () => {
		const tests = Array.from({ length: 40 }, (_, i) => reading(`${1985 + i}-06-01`, String(i * 5000)));
		expect((await createMileageStats(tests)).mileageGraphUrl).toBeNull();
	});

	test('charts failed tests and the drop separately', () => {
		const readings = [
			{ date: new Date('2022-01-01'), miles: 100000, failed: true },
			{ date: new Date('2023-01-01'), miles: 60000, failed: false },
		];
		const labels = (dropIndex) => createChartConfig(readings, dropIndex).data.datasets.map(({ label }) => label);
		expect(labels(1)).toStrictEqual(['Failed test', 'Mileage', 'Mileage dropped']);
		expect(labels(-1)).toStrictEqual(['Failed test', 'Mileage']);
	});
});
