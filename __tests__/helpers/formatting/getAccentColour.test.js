import { AMBER, GREEN, getAccentColour, RED } from '#helpers/formatting/getAccentColour.js';

const inDays = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
const threeYearsBefore = (days) => {
	const date = new Date(`${inDays(days)}T00:00:00Z`);
	date.setUTCFullYear(date.getUTCFullYear() - 3);
	return date.toISOString().slice(0, 10);
};
const noWarnings = { hasWarnings: false, latestTestFailed: false };
const newCar = (days) => ({
	ves: { motStatus: 'No details held by DVLA', typeApproval: 'M1' },
	mot: { registrationDate: threeYearsBefore(days) },
});

describe('getAccentColour', () => {
	test.each([
		['nothing known', {}, GREEN],
		[
			'tax and MOT valid for months',
			{ ves: { taxDueDate: inDays(90), motStatus: 'Valid', motExpiryDate: inDays(90) } },
			GREEN,
		],
		['tax due soon', { ves: { taxDueDate: inDays(10), motStatus: 'Valid', motExpiryDate: inDays(90) } }, AMBER],
		['tax expiring today', { ves: { taxDueDate: inDays(0) } }, AMBER],
		['MOT expiring today', { ves: { motStatus: 'Valid', motExpiryDate: inDays(0) } }, AMBER],
		['tax expired', { ves: { taxDueDate: inDays(-1) } }, RED],
		['MOT expired', { ves: { motStatus: 'Not valid', motExpiryDate: inDays(-1) } }, RED],
		['MOT not valid', { ves: { motStatus: 'Not valid' } }, RED],
		['untaxed', { ves: { taxStatus: 'Not Taxed for on Road Use' } }, RED],
		['SORN', { ves: { taxStatus: 'SORN' } }, AMBER],
		['invalid date', { ves: { taxDueDate: 'unknown' } }, GREEN],
		['first MOT due in months', newCar(90), GREEN],
		['first MOT due soon', newCar(10), AMBER],
		['first MOT overdue', newCar(-10), AMBER],
		[
			'newer MOT than DVLA has',
			{
				ves: { motStatus: 'Not valid', motExpiryDate: inDays(-900) },
				mot: { motTests: [{ testResult: 'PASSED', expiryDate: inDays(90) }] },
			},
			GREEN,
		],
		['old car without an MOT', { ves: { motStatus: 'Not valid', monthOfFirstRegistration: '1975-05' } }, GREEN],
	])('should handle %s', (_, data, colour) => {
		expect(getAccentColour(data, noWarnings)).toBe(colour);
	});

	test('should reflect the warnings on the card', () => {
		expect(getAccentColour({}, { hasWarnings: true, latestTestFailed: false })).toBe(AMBER);
		expect(getAccentColour({}, { hasWarnings: true, latestTestFailed: true })).toBe(RED);
	});
});
