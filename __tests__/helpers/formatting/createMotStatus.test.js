import { jest } from '@jest/globals';
import { createMotStatus } from '#helpers/formatting/createMotStatus.js';

describe('createMotStatus', () => {
	beforeEach(() => {
		// Mock system time
		jest.useFakeTimers();
		jest.setSystemTime(new Date('2025-10-17T12:00:00.000Z'));
	});

	describe('should handle missing inputs', () => {
		test('should handle missing input', () => {
			const ves = {};
			const result = createMotStatus(ves);
			expect(result).toStrictEqual({ motStatus: '❔ **MOT** status unknown' });
		});

		test('should handle undefined ves input', () => {
			const result = createMotStatus(undefined);
			expect(result).toStrictEqual({ motStatus: '❔ **MOT** status unknown' });
		});

		test('should handle null ves input', () => {
			const result = createMotStatus(null);
			expect(result).toStrictEqual({ motStatus: '❔ **MOT** status unknown' });
		});

		test('should handle undefined ves with mot input', () => {
			const result = createMotStatus(undefined, { registrationDate: '2023-01-01' });
			expect(result).toStrictEqual({ motStatus: '❔ **MOT** status unknown' });
		});

		test('should handle missing motStatus', () => {
			const ves = {
				taxStatus: 'Taxed',
				taxDueDate: '2026-11-01',
				// motStatus: 'Valid', test missing motStatus
				make: 'BMW',
				yearOfManufacture: 2013,
				engineCapacity: 2993,
				co2Emissions: 164,
				fuelType: 'DIESEL',
				markedForExport: false,
				colour: 'WHITE',
				typeApproval: 'M1',
				dateOfLastV5CIssued: '2024-11-01',
				motExpiryDate: '2025-12-26',
				wheelplan: '2 AXLE RIGID BODY',
				monthOfFirstRegistration: '2013-03',
			};
			const result = createMotStatus(ves);
			expect(result).toStrictEqual({ motStatus: '❔ **MOT** status unknown' });
		});

		test('should handle missing motExpiryDate', () => {
			const ves = {
				taxStatus: 'Taxed',
				taxDueDate: '2026-11-01',
				motStatus: 'Valid',
				make: 'BMW',
				yearOfManufacture: 2013,
				engineCapacity: 2993,
				co2Emissions: 164,
				fuelType: 'DIESEL',
				markedForExport: false,
				colour: 'WHITE',
				typeApproval: 'M1',
				dateOfLastV5CIssued: '2024-11-01',
				// motExpiryDate: '2025-12-26', test missing motExpiryDate
				wheelplan: '2 AXLE RIGID BODY',
				monthOfFirstRegistration: '2013-03',
			};
			const result = createMotStatus(ves);
			expect(result).toStrictEqual({ motStatus: '✅ **MOT** valid, expiry unknown' });
		});
	});

	test('should handle vehicles with current MOT', () => {
		const ves = {
			taxStatus: 'Valid',
			taxDueDate: '2026-11-01',
			motStatus: 'Valid',
			make: 'BMW',
			yearOfManufacture: 2013,
			engineCapacity: 2993,
			co2Emissions: 164,
			fuelType: 'DIESEL',
			markedForExport: false,
			colour: 'WHITE',
			typeApproval: 'M1',
			dateOfLastV5CIssued: '2024-11-01',
			motExpiryDate: '2025-12-26',
			wheelplan: '2 AXLE RIGID BODY',
			monthOfFirstRegistration: '2013-03',
		};
		const result = createMotStatus(ves);
		expect(result).toStrictEqual({ motStatus: '✅ **MOT** until <t:1766750400:D>' });
	});

	test('should handle vehicles MOT expiring today', () => {
		const ves = {
			taxStatus: 'Valid',
			taxDueDate: '2026-11-01',
			motStatus: 'Valid',
			make: 'BMW',
			yearOfManufacture: 2013,
			engineCapacity: 2993,
			co2Emissions: 164,
			fuelType: 'DIESEL',
			markedForExport: false,
			colour: 'WHITE',
			typeApproval: 'M1',
			dateOfLastV5CIssued: '2024-11-01',
			motExpiryDate: '2025-10-17',
			wheelplan: '2 AXLE RIGID BODY',
			monthOfFirstRegistration: '2013-03',
		};
		const result = createMotStatus(ves);
		expect(result).toStrictEqual({ motStatus: '✅ **MOT** expires today' });
	});

	test('should handle vehicles with expired MOT', () => {
		const ves = {
			taxStatus: 'Untaxed',
			taxDueDate: '2025-10-13',
			motStatus: 'Not valid',
			make: 'MINI',
			yearOfManufacture: 2014,
			engineCapacity: 1499,
			co2Emissions: 105,
			fuelType: 'PETROL',
			markedForExport: false,
			colour: 'ORANGE',
			typeApproval: 'M1',
			dateOfLastV5CIssued: '2025-10-13',
			motExpiryDate: '2024-11-23',
			wheelplan: '2 AXLE RIGID BODY',
			monthOfFirstRegistration: '2014-09',
		};
		const result = createMotStatus(ves);
		expect(result).toStrictEqual({ motStatus: '❌ **MOT** expired <t:1732363200:R>' });
	});

	test('should give the first MOT date of a new car', () => {
		const ves = { motStatus: 'No details held by DVLA', typeApproval: 'M1', monthOfFirstRegistration: '2025-09' };
		expect(createMotStatus(ves)).toStrictEqual({ motStatus: '✅ **MOT** not needed until <t:1851422400:D>' });
	});

	test('should prefer the first MOT date from DVSA', () => {
		const mot = { motTestDueDate: '2029-09-15' };
		const expected = { motStatus: '✅ **MOT** not needed until <t:1884168000:D>' };
		const ves = { motStatus: 'No details held by DVLA', typeApproval: 'M1', monthOfFirstRegistration: '2025-09' };
		expect(createMotStatus(ves, mot)).toStrictEqual(expected);
		expect(createMotStatus(undefined, mot)).toStrictEqual(expected);
	});

	test.each([undefined, { motStatus: 'No results returned' }])('should use the MOT history if DVLA sends %j', (ves) => {
		const status = (...expiryDates) =>
			createMotStatus(ves, { motTests: expiryDates.map((expiryDate) => ({ expiryDate })) }).motStatus;
		expect(status(undefined, '2025-12-26', '2024-12-26')).toBe('✅ **MOT** until <t:1766750400:D>');
		expect(status('2024-11-23')).toBe('❌ **MOT** expired <t:1732363200:R>');
		expect(status(undefined)).toBe('❔ **MOT** status unknown');
	});

	test('should use the MOT history of an HGV, which DVLA has no details of', () => {
		const ves = { motStatus: 'No details held by DVLA', typeApproval: 'N3' };
		const mot = { motTests: [{ expiryDate: '2025-12-26' }] };
		expect(createMotStatus(ves, mot)).toStrictEqual({ motStatus: '✅ **MOT** until <t:1766750400:D>' });
		expect(createMotStatus(ves, {})).toStrictEqual({ motStatus: '⚠️ **MOT** no history held by DVLA' });
	});

	test.each([
		['No results returned', undefined, '✅⚠️ **MOT** usually exempt, over 40 years old'],
		['Not valid', '2019-05-01', '✅⚠️ **MOT** usually exempt, over 40 years old · expired <t:1556712000:D>'],
		['Valid', '2026-07-18', '✅ **MOT** until <t:1784376000:D>'],
	])('should allow for the exemption of old cars when the status is %s', (motStatus, motExpiryDate, expected) => {
		const ves = { motStatus, motExpiryDate, monthOfFirstRegistration: '1985-05' };
		expect(createMotStatus(ves).motStatus).toBe(expected);
		expect(createMotStatus({ ...ves, typeApproval: 'N3' }).motStatus).not.toContain('exempt');
	});

	test.each([
		['AB25CDE', '2025-09', '✅ **MOT** not needed until <t:1851422400:D>'],
		['ABC1234', '2025-09', '✅ **MOT** not needed until <t:1851422400:D>'],
		['ABZ1234', '2025-09', '✅ **MOT** not needed until <t:1851422400:D>, or <t:1882958400:D> in Northern Ireland'],
		['ABZ1234', '2022-09', '⚠️ **MOT** due since <t:1756728000:D>, or not until <t:1788264000:D> in Northern Ireland'],
		['ABZ1234', '2020-09', '⚠️ **MOT** no history held by DVLA'],
	])('should estimate the first MOT of %s from %s', (registrationNumber, monthOfFirstRegistration, expected) => {
		const ves = { registrationNumber, monthOfFirstRegistration, typeApproval: 'M1' };
		expect(createMotStatus({ ...ves, motStatus: 'No details held by DVLA' }).motStatus).toBe(expected);
	});

	test('should prefer a newer pass from the MOT history', () => {
		const status = (ves, ...motTests) => createMotStatus(ves, { motTests }).motStatus;
		const pass = { expiryDate: '2025-12-26', testResult: 'PASSED' };
		const old = { motStatus: 'Not valid', motExpiryDate: '2022-07-18' };
		expect(status(old, pass)).toBe('✅ **MOT** until <t:1766750400:D>');
		expect(status(old, { ...pass, testResult: 'FAILED' })).toBe('❌ **MOT** expired <t:1658145600:D>');
		expect(status({ motStatus: 'Valid', motExpiryDate: '2026-07-18' }, pass)).toBe('✅ **MOT** until <t:1784376000:D>');
		expect(status({ motStatus: 'Valid' }, { expiryDate: '2024-11-23' })).toBe('✅ **MOT** valid, expiry unknown');
	});

	test('should add relative time in the last 30 days', () => {
		const ves = { motStatus: 'Valid', motExpiryDate: '2025-10-27' };
		expect(createMotStatus(ves).motStatus).toBe('✅ **MOT** until <t:1761566400:D> (<t:1761566400:R>)');
	});

	afterEach(() => {
		jest.useRealTimers();
	});
});
