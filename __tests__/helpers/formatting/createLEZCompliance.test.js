import { createLEZCompliance } from '#helpers/formatting/createLEZCompliance.js';

describe('missing or malformed data', () => {
	test('should handle no data', () => {
		expect(createLEZCompliance()).toStrictEqual({ lezTitle: '⚠️ LEZ', lezStatus: 'Cannot determine' });
	});

	describe('missing fuel type', () => {
		test('should handle VES missing fuel type', () => {
			const vehicle = { /*'ves':{fuelType: 'DIESEL'},*/ mot: { fuelType: 'Diesel' }, euro: { euroStatus: 'EURO 5' } };
			expect(createLEZCompliance(vehicle)).toStrictEqual({
				lezTitle: '❌ LEZ',
				lezStatus: 'Euro 5 Diesel\nNon-compliant',
			});
		});
		test('should handle MOT missing fuel type', () => {
			const vehicle = { ves: { fuelType: 'DIESEL' }, /*'mot':{fuelType: 'Diesel'},*/ euro: { euroStatus: 'EURO 5' } };
			expect(createLEZCompliance(vehicle)).toStrictEqual({
				lezTitle: '❌ LEZ',
				lezStatus: 'Euro 5 Diesel\nNon-compliant',
			});
		});
		test('should handle no fuel type', () => {
			const vehicle = { /*'ves':{fuelType: 'DIESEL'},'mot':{fuelType: 'Diesel'},*/ euro: { euroStatus: 'EURO 5' } };
			expect(createLEZCompliance(vehicle)).toStrictEqual({ lezTitle: '⚠️ LEZ', lezStatus: 'Cannot determine' });
		});
	});

	describe('missing manufacture date', () => {
		test('should handle MOT missing manufacture date', () => {
			const vehicle = { ves: { fuelType: 'DIESEL', monthOfFirstRegistration: '2013-03' }, mot: { fuelType: 'Diesel' } };
			expect(createLEZCompliance(vehicle)).toStrictEqual({
				lezTitle: '❌ LEZ',
				lezStatus: 'Pre-Euro 6 Diesel\nNon-compliant',
			});
		});

		test('should handle VES missing manufacture date', () => {
			const vehicle = { ves: { fuelType: 'DIESEL' }, mot: { fuelType: 'Diesel', registrationDate: '2013-03-20' } };
			expect(createLEZCompliance(vehicle)).toStrictEqual({
				lezTitle: '❌ LEZ',
				lezStatus: 'Pre-Euro 6 Diesel\nNon-compliant',
			});
		});
	});
});

describe('with HPI EURO API', () => {
	describe('test non-compliance', () => {
		test.each([
			['Diesel', 'EURO 1', '❌ LEZ', 'Euro 1 Diesel\nNon-compliant'],
			['Diesel', 'EURO 2', '❌ LEZ', 'Euro 2 Diesel\nNon-compliant'],
			['DIESEL', 'EURO 3', '❌ LEZ', 'Euro 3 Diesel\nNon-compliant'],
			['DIESEL', 'EURO 4', '❌ LEZ', 'Euro 4 Diesel\nNon-compliant'],
			['Diesel', 'EURO 5', '❌ LEZ', 'Euro 5 Diesel\nNon-compliant'],
		])('return non-compliant for %s %s', (fuel, euroStandard, expectedTitle, expectedStatus) => {
			const vehicle = {
				ves: { fuelType: fuel },
				mot: { fuelType: fuel },
				euro: { euroStatus: euroStandard },
			};
			expect(createLEZCompliance(vehicle)).toStrictEqual({ lezTitle: expectedTitle, lezStatus: expectedStatus });
		});

		test.each([
			['Petrol', 'EURO 1', '❌ LEZ', 'Euro 1 Petrol\nNon-compliant'],
			['PETROL', 'EURO 2', '❌ LEZ', 'Euro 2 Petrol\nNon-compliant'],
			['PETROL', 'EURO 3', '❌ LEZ', 'Euro 3 Petrol\nNon-compliant'],
		])('return non-compliant for %s %s', (fuel, euroStandard, expectedTitle, expectedStatus) => {
			const vehicle = {
				ves: { fuelType: fuel },
				mot: { fuelType: fuel },
				euro: { euroStatus: euroStandard },
			};
			expect(createLEZCompliance(vehicle)).toStrictEqual({ lezTitle: expectedTitle, lezStatus: expectedStatus });
		});
	});

	describe('test compliance', () => {
		test.each([['Diesel', 'EURO 6', '✅ LEZ', 'Euro 6 Diesel\nCompliant']])(
			'return compliant for %s %s',
			(fuel, euroStandard, expectedTitle, expectedStatus) => {
				const vehicle = {
					ves: { fuelType: fuel },
					mot: { fuelType: fuel },
					euro: { euroStatus: euroStandard },
				};
				expect(createLEZCompliance(vehicle)).toStrictEqual({ lezTitle: expectedTitle, lezStatus: expectedStatus });
			},
		);

		test.each([
			['Petrol', 'EURO 4', '✅ LEZ', 'Euro 4 Petrol\nCompliant'],
			['PETROL', 'EURO 5', '✅ LEZ', 'Euro 5 Petrol\nCompliant'],
			['PETROL', 'EURO 6', '✅ LEZ', 'Euro 6 Petrol\nCompliant'],
		])('return compliant for %s %s', (fuel, euroStandard, expectedTitle, expectedStatus) => {
			const vehicle = {
				ves: { fuelType: fuel },
				mot: { fuelType: fuel },
				euro: { euroStatus: euroStandard },
			};
			expect(createLEZCompliance(vehicle)).toStrictEqual({ lezTitle: expectedTitle, lezStatus: expectedStatus });
		});
	});
});

describe('without HPI EURO API', () => {
	describe('test using VES data', () => {
		test.each([
			['DIESEL', '1990-03', '❌ LEZ', 'Pre-Euro 6 Diesel\nNon-compliant'],
			['DIESEL', '2013-03', '❌ LEZ', 'Pre-Euro 6 Diesel\nNon-compliant'],
			['DIESEL', '2016-03', '✅⚠️ LEZ', 'Euro 5/6 Diesel\nPotentially compliant'],
			['DIESEL', '2023-03', '✅ LEZ', 'Post-Euro 6 Diesel\nCompliant'],
			['PETROL', '1990-03', '❌ LEZ', 'Pre-Euro 4 Petrol\nNon-compliant'],
			['PETROL', '2004-03', '❌ LEZ', 'Pre-Euro 4 Petrol\nNon-compliant'],
			['PETROL', '2005-03', '✅⚠️ LEZ', 'Euro 3/4 Petrol\nPotentially compliant'],
			['PETROL', '2006-03', '✅ LEZ', 'Post-Euro 4 Petrol\nCompliant'],
			['PETROL', '2023-03', '✅ LEZ', 'Post-Euro 4 Petrol\nCompliant'],
		])('return compliant for %s %s', (fuel, registrationDate, expectedTitle, expectedStatus) => {
			const vehicle = {
				ves: { fuelType: fuel, monthOfFirstRegistration: registrationDate },
				mot: { fuelType: fuel },
			};
			expect(createLEZCompliance(vehicle)).toStrictEqual({ lezTitle: expectedTitle, lezStatus: expectedStatus });
		});
	});

	describe('test using MOT data', () => {
		test.each([
			['Diesel', '1990-03-01', '❌ LEZ', 'Pre-Euro 6 Diesel\nNon-compliant'],
			['Diesel', '2013-03-01', '❌ LEZ', 'Pre-Euro 6 Diesel\nNon-compliant'],
			['Diesel', '2016-03-01', '✅⚠️ LEZ', 'Euro 5/6 Diesel\nPotentially compliant'],
			['Diesel', '2023-03-01', '✅ LEZ', 'Post-Euro 6 Diesel\nCompliant'],
			['Petrol', '1990-03-01', '❌ LEZ', 'Pre-Euro 4 Petrol\nNon-compliant'],
			['Petrol', '2004-03-01', '❌ LEZ', 'Pre-Euro 4 Petrol\nNon-compliant'],
			['Petrol', '2005-03-01', '✅⚠️ LEZ', 'Euro 3/4 Petrol\nPotentially compliant'],
			['Petrol', '2006-03-01', '✅ LEZ', 'Post-Euro 4 Petrol\nCompliant'],
			['Petrol', '2023-03-01', '✅ LEZ', 'Post-Euro 4 Petrol\nCompliant'],
		])('return compliant for %s %s', (fuel, registrationDate, expectedTitle, expectedStatus) => {
			const vehicle = {
				ves: { fuelType: fuel },
				mot: { fuelType: fuel, registrationDate: registrationDate },
			};
			expect(createLEZCompliance(vehicle)).toStrictEqual({ lezTitle: expectedTitle, lezStatus: expectedStatus });
		});
	});
});

describe('fuel types without known cutoff dates', () => {
	test.each(['HYDROGEN', 'HEAVY OIL', 'ELECTRIC DIESEL'])('should handle %s', (fuelType) => {
		const vehicle = { ves: { fuelType, monthOfFirstRegistration: '2012-01' } };
		expect(createLEZCompliance(vehicle)).toStrictEqual({ lezTitle: '⚠️ LEZ', lezStatus: 'Cannot determine' });
	});
});

test('should handle the name DVSA gives hybrids', () => {
	const vehicle = { mot: { fuelType: 'Hybrid Electric (Clean)' } };
	expect(createLEZCompliance(vehicle)).toStrictEqual({ lezTitle: '✅ LEZ', lezStatus: 'Hybrid\nCompliant' });
});

test.each(['PETROL', 'DIESEL'])('should count Euro 7 %s as compliant', (fuelType) => {
	const vehicle = { ves: { fuelType }, euro: { euroStatus: 'EURO 7' } };
	expect(createLEZCompliance(vehicle).lezTitle).toBe('✅ LEZ');
});

test('should use the Euro status from DVLA if there is no other', () => {
	const ves = { fuelType: 'DIESEL', euroStatus: 'EURO6' };
	const compliant = { lezTitle: '✅ LEZ', lezStatus: 'Euro 6 Diesel\nCompliant' };
	expect(createLEZCompliance({ ves })).toStrictEqual(compliant);
	expect(createLEZCompliance({ ves, euro: { euroStatus: 'None' } })).toStrictEqual(compliant);
	expect(createLEZCompliance({ ves, euro: { euroStatus: 'EURO 5' } }).lezTitle).toBe('❌ LEZ');
});

test.each([
	['2012-06', '❌ LEZ'],
	['2013-06', '✅⚠️ LEZ'],
	['2014-01', '✅ LEZ'],
])('should use the HGV dates of Euro 6 for %s', (monthOfFirstRegistration, lezTitle) => {
	const ves = { fuelType: 'DIESEL', typeApproval: 'N3', monthOfFirstRegistration };
	expect(createLEZCompliance({ ves }).lezTitle).toBe(lezTitle);
});

test.each([
	['EURO 6 AR', 'Euro 6 Diesel\nCompliant'],
	['EURO VI', 'Euro 6 Diesel\nCompliant'],
	['EURO V', 'Euro 5 Diesel\nNon-compliant'],
])('should read the Euro status %s', (euroStatus, lezStatus) => {
	expect(createLEZCompliance({ ves: { fuelType: 'DIESEL', euroStatus } }).lezStatus).toBe(lezStatus);
});

test.each([
	['large bus', { typeApproval: 'M3' }, {}],
	['coach with commercial tests', {}, { motTests: [{ dataSource: 'CVS' }] }],
])('should use the heavy vehicle dates of Euro 6 for a %s', (_, ves, mot) => {
	const data = { ves: { ...ves, fuelType: 'DIESEL', monthOfFirstRegistration: '2016-07' }, mot };
	expect(createLEZCompliance(data).lezTitle).toBe('✅ LEZ');
});

test.each([
	['2004-05', '❌ LEZ', 'Pre-Euro 4 Gas\nNon-compliant'],
	['2010-05', '✅ LEZ', 'Post-Euro 4 Gas\nCompliant'],
])('should use petrol dates for a gas bi-fuel car from %s', (monthOfFirstRegistration, lezTitle, lezStatus) => {
	const ves = { fuelType: 'GAS BI-FUEL', monthOfFirstRegistration };
	expect(createLEZCompliance({ ves })).toStrictEqual({ lezTitle, lezStatus });
});

test.each([
	[{ euroStatus: 'EURO 3' }, '✅ LEZ', 'Euro 3 Petrol\nCompliant'],
	[{ euroStatus: 'EURO 5+' }, '✅ LEZ', 'Euro 5+ Petrol\nCompliant'],
	[{ euroStatus: 'EURO 2' }, '❌ LEZ', 'Euro 2 Petrol\nNon-compliant'],
	[{ monthOfFirstRegistration: '2007-08' }, '✅ LEZ', 'Post-Euro 3 Petrol\nCompliant'],
	[{ monthOfFirstRegistration: '2006-08' }, '✅⚠️ LEZ', 'Euro 2/3 Petrol\nPotentially compliant'],
	[{ monthOfFirstRegistration: '2005-08' }, '❌ LEZ', 'Pre-Euro 3 Petrol\nNon-compliant'],
])('should only ask Euro 3 of a motorbike with %j', (ves, lezTitle, lezStatus) => {
	const data = { ves: { ...ves, wheelplan: '2 WHEEL', fuelType: 'PETROL' } };
	expect(createLEZCompliance(data)).toStrictEqual({ lezTitle, lezStatus });
});

test('should not call a historic vehicle non-compliant', () => {
	const ves = { fuelType: 'PETROL', yearOfManufacture: 1975, monthOfFirstRegistration: '1975-05' };
	expect(createLEZCompliance({ ves })).toStrictEqual({
		lezTitle: '✅⚠️ LEZ',
		lezStatus: 'over 40 years old\nUsually exempt',
	});
});
