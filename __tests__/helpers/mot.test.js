import { countDefects, describeResult, listAreas, listDefects, sortTests } from '#helpers/mot.js';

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
		expect(countDefects({})).toBe('');
	});

	test('should describe results', () => {
		expect(describeResult({ testResult: 'FAILED', defects: [defect('PRS', '')] })).toBe('Failed');
		expect(describeResult({ testResult: 'PASSED', defects: [defect('PRS', '')] })).toBe('Passed after a same-day repair');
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
		expect(listDefects({ defects })).toBe(
			'**❌ Major**\n- Brake pad(s) less than 1.5 mm thick\n**❌ Failure**\n- Tyre worn\n**⚠️ Advisory**\n- Oil leak, but not excessive',
		);
	});

	test('should cut a long defect list and say how many are hidden', () => {
		const defects = Array.from({ length: 60 }, () => defect('ADVISORY', 'x'.repeat(98)));
		const output = listDefects({ defects });
		expect(output.length).toBeLessThan(3100);
		const shown = output.split('\n').filter((line) => line.startsWith('- ')).length;
		expect(output).toContain(`…and ${60 - shown} more`);
	});
});
