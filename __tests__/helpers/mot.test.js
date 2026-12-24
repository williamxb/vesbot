import {
	countDefects,
	describeDuration,
	describeResult,
	findGaps,
	groupRetests,
	joinWithin,
	listAreas,
	listDefects,
	sortTests,
} from '#helpers/mot.js';

const defect = (type, text) => ({ type, text });

describe('mot', () => {
	test('should sort newest first without changing the input', () => {
		const tests = [{ completedDate: '2023-01-01' }, { completedDate: '2025-01-01' }];
		expect(sortTests(tests).map((t) => t.completedDate)).toStrictEqual(['2025-01-01', '2023-01-01']);
		expect(tests[0].completedDate).toBe('2023-01-01');
		expect(sortTests(undefined)).toStrictEqual([]);
	});

	test('should count defects by severity', () => {
		const defects = ['ADVISORY', 'MAJOR', 'DANGEROUS', 'ADVISORY', 'PRS', 'MINOR'].map((type) => defect(type, ''));
		expect(countDefects({ defects })).toBe('1 dangerous, 1 major, 1 fixed on the day, 1 minor, 2 advisories');
		expect(countDefects({ defects: [{ type: 'NON SPECIFIC' }, { type: 'SYSTEM GENERATED' }] })).toBe('2 other');
		expect(countDefects({})).toBe('');
	});

	test('should describe results', () => {
		expect(describeResult({ testResult: 'FAILED', defects: [defect('PRS', '')] })).toBe('Failed');
		expect(describeResult({ testResult: 'PASSED', defects: [defect('PRS', '')] })).toBe('Passed after repair');
		expect(describeResult({ testResult: 'PASSED' })).toBe('Passed');
	});

	test('should group areas using the current manual', () => {
		const defects = [
			defect('MAJOR', 'Tyre tread depth below requirements (5.2.3 (e))'),
			defect('MAJOR', 'Coil spring fractured (5.3.1 (b) (i))'),
			defect('MAJOR', 'Suspension arm corroded (5.3.3 (b) (i))'),
			defect('ADVISORY', 'Number plate insecure	(0.1 (a))'),
			defect('ADVISORY', 'Manually typed advisory'),
			defect('ADVISORY', 'An anchorage insecure	(10.2 (d))'),
		];
		expect(listAreas(defects, '2025-01-01')).toBe('wheels and tyres, suspension ×2, number plate or VIN, other ×2');
	});

	test('should use the old section numbers for tests before 20 May 2018', () => {
		const defects = [defect('FAIL', 'Nearside Front Tyre worn (4.1.E.1)')];
		expect(listAreas(defects, '2018-05-19T10:00:00Z')).toBe('wheels and tyres');
	});

	test('should list defects by severity without manual references', () => {
		const defects = [
			defect('ADVISORY', 'Oil leak, but not excessive (8.4.1 (a) (i))'),
			defect('MAJOR', 'Brake pad(s) less than 1.5 mm thick (1.1.13 (a) (ii))'),
			defect('FAIL', 'Tyre worn (4.1.E.1)'),
		];
		expect(listDefects({ defects }).join('\n')).toBe(
			'**❌ Major**\n- Brake pad(s) less than 1.5 mm thick\n**❌ Failure**\n- Tyre worn\n**⚠️ Advisory**\n- Oil leak, but not excessive',
		);
	});

	test('should cut a long list and say how many defects are hidden', () => {
		expect(joinWithin(['**Major**', '- one', '- two'], 100)).toBe('**Major**\n- one\n- two');
		expect(joinWithin(['**Major**', '- one', '- two', '- three'], 17)).toBe('**Major**\n- one\n…and 2 more defects');
	});

	test('should describe durations', () => {
		expect([30, 150, 600, 1100].map(describeDuration)).toStrictEqual(['1 month', '5 months', '20 months', '3 years']);
	});
});

const mot = (completedDate, testResult = 'PASSED', expiryDate = undefined) => ({
	completedDate,
	testResult,
	expiryDate,
});

describe('groupRetests', () => {
	const group = (...tests) => groupRetests(tests).map((tests) => tests.map((test) => test.completedDate));

	test('should group a failure with a retest up to 30 days later', () => {
		expect(group(mot('2025-01-01', 'FAILED'), mot('2025-01-31'))).toStrictEqual([['2025-01-31', '2025-01-01']]);
		expect(group(mot('2025-01-01', 'FAILED'), mot('2025-02-01'))).toStrictEqual([['2025-02-01'], ['2025-01-01']]);
	});

	test('should follow several failures', () => {
		expect(group(mot('2025-01-01', 'FAILED'), mot('2025-01-20', 'FAILED'), mot('2025-02-10'))).toHaveLength(1);
	});

	test('should not group a test after a pass', () => {
		expect(group(mot('2025-01-01'), mot('2025-01-10'))).toHaveLength(2);
	});
});

describe('findGaps', () => {
	const gaps = (tests, options) => [...findGaps(tests, options).values()];

	test('should measure from the expiry to the next pass, ignoring failures', () => {
		const tests = [
			mot('2021-05-01', 'PASSED', '2022-05-01'),
			mot('2022-08-01', 'FAILED'),
			mot('2022-10-01', 'PASSED', '2023-10-01'),
			mot('2023-10-20', 'PASSED', '2024-10-19'),
		];
		const result = findGaps(tests);
		expect(result.size).toBe(1);
		expect(result.get(tests[2])).toBe(153);
	});

	test('should allow for the 2020 extension', () => {
		expect(gaps([mot('2019-04-01', 'PASSED', '2020-04-01'), mot('2020-09-20')])).toStrictEqual([]);
		expect(gaps([mot('2019-04-01', 'PASSED', '2020-04-01'), mot('2020-12-01')])).toStrictEqual([61]);
	});

	test('should check the first MOT only when asked to', () => {
		const registrationDate = '2015-01-01';
		expect(gaps([mot('2018-07-01')], { registrationDate, checkFirstMot: true })).toStrictEqual([181]);
		expect(gaps([mot('2018-07-01')], { registrationDate })).toStrictEqual([]);
		expect(gaps([mot('2006-07-01')], { registrationDate: '1999-01-01', checkFirstMot: true })).toStrictEqual([]);
	});

	test('should ignore vehicles old enough to be exempt', () => {
		const tests = [mot('2020-01-01', 'PASSED', '2021-01-01'), mot('2024-01-01')];
		expect(gaps(tests, { registrationDate: '1975-01-01' })).toStrictEqual([]);
	});

	test('should cope with a missing expiry date', () => {
		expect(gaps([mot('2020-01-01'), mot('2024-01-01')])).toStrictEqual([]);
	});
});
