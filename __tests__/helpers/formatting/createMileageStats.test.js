import { createChartConfig, createMileageStats } from '#helpers/formatting/createMileageStats.js';

const reading = (completedDate, odometerValue, odometerUnit = 'MI', testResult = 'PASSED') => ({
	completedDate: `${completedDate}T10:00:00Z`,
	odometerValue,
	odometerUnit,
	testResult,
});

describe('createMileageStats', () => {
	test('returns nothing without readings', () => {
		const empty = {
			lastMileage: null,
			lastMileageInMiles: null,
			lastMileageDate: null,
			averageMileage: null,
			mileageWarning: null,
			mileageNote: null,
			mileageChart: null,
			mileageReadings: [],
		};
		expect(createMileageStats([])).toStrictEqual(empty);
		expect(createMileageStats(null)).toStrictEqual(empty);
		expect(createMileageStats([reading('2022-01-01', null)])).toStrictEqual(empty);
	});

	test('calculates the last reading and average from tests in any order', () => {
		const result = createMileageStats([
			reading('2025-01-01', '127000'),
			reading('2022-01-01', '100000'),
			reading('2024-01-01', '112000'),
		]);
		expect(result.lastMileage).toBe('127,000 mi');
		expect(result.lastMileageInMiles).toBeNull();
		expect(result.averageMileage).toBe('about 9,000 mi a year');
		expect(result.mileageWarning).toBeNull();
		expect(result.mileageChart.type).toBe('scatter');
	});

	test('counts from when the vehicle was new', () => {
		const tests = [reading('2025-06-01', '84000'), reading('2026-06-01', '96000')];
		const { averageMileage, mileageChart } = createMileageStats(tests, new Date('2022-06-01'));
		expect(averageMileage).toBe('about 24,000 mi a year');
		const start = mileageChart.data.datasets.find(({ label }) => label === 'Before first MOT');
		expect(start.data).toStrictEqual([
			{ x: 2022.41, y: 0 },
			{ x: 2025.41, y: 84000 },
		]);
		expect(mileageChart.options.scales.xAxes[0].ticks.min).toBe(2022);
	});

	test('ignores a date new that is after the first reading', () => {
		const tests = [reading('2022-01-01', '100000'), reading('2023-01-01', '110000')];
		expect(createMileageStats(tests, new Date('2022-06-01'))).toStrictEqual(createMileageStats(tests));
	});

	test('warns about a drop and leaves out the average', () => {
		const result = createMileageStats([
			reading('2022-01-01', '100000'),
			reading('2023-01-01', '60000'),
			reading('2024-01-01', '70000'),
		]);
		expect(result.mileageWarning).toContain('Mileage dropped by 40,000');
		expect(result.mileageWarning).toContain('100,000 mi in 2022, then 60,000 mi in 2023');
		expect(result.averageMileage).toBeNull();
	});

	test('lists readings from newest to oldest, with the failed test and the drop', () => {
		const { mileageReadings } = createMileageStats([
			reading('2022-01-01', '100000'),
			reading('2024-01-01', '70000', 'MI', 'FAILED'),
			reading('2023-01-01', '60000'),
		]);
		expect(mileageReadings).toMatchObject([
			{ text: '70,000 mi', failed: true, dropped: false },
			{ text: '60,000 mi', failed: false, dropped: true },
			{ text: '100,000 mi', failed: false, dropped: false },
		]);
	});

	test('corrects a unit that was mistyped at one test', () => {
		const result = createMileageStats([
			reading('2021-10-01', '990000', 'KM'),
			reading('2022-10-01', '1070000'),
			reading('2023-10-01', '1140000', 'KM'),
		]);
		expect(result.mileageWarning).toBeNull();
		expect(result.averageMileage).toBe('about 46,600 mi a year');
		expect(result.lastMileage).toBe('1,140,000 km');
		expect(result.lastMileageInMiles).toBe('about 708,000 mi');
		expect(result.mileageReadings[1]).toMatchObject({ recordedText: '1,070,000 mi', likelyUnit: 'km' });
		expect(result.mileageNote).toBe('The 2022 test says 1,070,000 mi, but km fits the tests around it.');
		const [likely, recorded] = result.mileageChart.data.datasets;
		expect(likely.label).toBe('Likely real mileage');
		expect(likely.data.map(({ y }) => y)).toStrictEqual([615157, 664867, 708363]);
		expect(likely.pointRadius).toStrictEqual([0, 5, 0]);
		expect(recorded.label).toBe('On MOT record');
		expect(recorded.data.map(({ y }) => y)).toStrictEqual([615157, 1070000, 708363]);
	});

	test('keeps a different unit that fits, and warns if correcting it does not help', () => {
		const fits = createMileageStats([
			reading('2021-01-01', '100000', 'KM'),
			reading('2022-01-01', '70000'),
			reading('2023-01-01', '130000', 'KM'),
		]);
		expect(fits.mileageReadings[1].text).toBe('70,000 mi');
		const drop = createMileageStats([
			reading('2021-01-01', '100000', 'KM'),
			reading('2022-01-01', '20000'),
			reading('2023-01-01', '130000', 'KM'),
		]);
		expect(drop.mileageWarning).toContain('then 20,000 mi in 2022');
	});

	test('breaks the likely mileage between two corrections', () => {
		const result = createMileageStats([
			reading('2018-01-01', '100000', 'KM'),
			reading('2019-01-01', '110000'),
			reading('2020-01-01', '120000', 'KM'),
			reading('2021-01-01', '130000', 'KM'),
			reading('2022-01-01', '140000'),
			reading('2023-01-01', '150000', 'KM'),
		]);
		const { data } = result.mileageChart.data.datasets[0];
		expect(data.map(({ x }) => x)).toStrictEqual([2018, 2019, 2020, null, 2021, 2022, 2023]);
	});

	test('charts a reading with an impossible jump, but not as likely', () => {
		const result = createMileageStats([
			reading('2020-07-01', '94000'),
			reading('2021-06-22', '104000'),
			reading('2021-07-19', '350000'),
			reading('2022-07-01', '114000'),
		]);
		expect(result.mileageWarning).toContain('**⚠️ Odd mileage in 2021**');
		expect(result.mileageWarning).not.toContain('dropped');
		expect(result.averageMileage).toBe('about 10,000 mi a year');
		expect(result.mileageReadings.map(({ odd }) => odd)).toStrictEqual([false, true, false, false]);
		const [likely, recorded] = result.mileageChart.data.datasets;
		expect(likely.data.map(({ y }) => y)).toStrictEqual([104000, 114000]);
		expect(recorded.data.map(({ y }) => y)).toStrictEqual([94000, 104000, 350000, 114000]);
	});

	test('still warns of a drop that later readings overtake', () => {
		const result = createMileageStats([
			reading('2020-01-01', '90000'),
			reading('2021-01-01', '40000'),
			reading('2022-01-01', '95000'),
		]);
		expect(result.mileageWarning).toContain('Mileage dropped by 50,000');
	});

	test('still warns of a drop after a normal rise', () => {
		const result = createMileageStats([
			reading('2020-01-01', '90000'),
			reading('2021-01-01', '110000'),
			reading('2022-01-01', '95000'),
		]);
		expect(result.mileageWarning).toContain('Mileage dropped by 15,000');
	});

	test('fills in a missing unit from the next test', () => {
		const tests = [reading('2018-04-13', '96232', null), reading('2019-05-17', '158202', 'KM')];
		const { mileageReadings, mileageNote, mileageChart } = createMileageStats(tests);
		expect(mileageReadings[1]).toMatchObject({ recordedText: '96,232', likelyUnit: 'km' });
		expect(mileageNote).toContain("The 2018 test says 96,232 with no unit. It's probably km");
		expect(mileageChart.data.datasets.map(({ label }) => label)).toStrictEqual(['Mileage']);
		expect(createMileageStats(tests.slice(0, 1)).lastMileage).toBe('96,232');
	});

	test('ignores small typing errors', () => {
		const result = createMileageStats([reading('2022-01-01', '100000'), reading('2023-01-01', '99500')]);
		expect(result.mileageWarning).toBeNull();
	});

	test('compares kilometres with miles', () => {
		const higher = createMileageStats([reading('2022-01-01', '160000', 'KM'), reading('2023-01-01', '100000')]);
		expect(higher.mileageWarning).toBeNull();

		const lower = createMileageStats([reading('2022-01-01', '100000'), reading('2023-01-01', '100000', 'KM')]);
		expect(lower.mileageWarning).toContain('100,000 mi in 2022, then 100,000 km in 2023');
	});

	test('charts failed tests and the drop separately', () => {
		const readings = [
			{ date: new Date('2022-01-01'), miles: 100000, recordedMiles: 100000, failed: true },
			{ date: new Date('2023-01-01'), miles: 60000, recordedMiles: 60000, failed: false },
		];
		const labels = (dropIndex) => createChartConfig(readings, dropIndex).data.datasets.map(({ label }) => label);
		expect(labels(1)).toStrictEqual(['Failed test', 'Mileage', 'Mileage dropped']);
		expect(labels(-1)).toStrictEqual(['Failed test', 'Mileage']);
	});
});
