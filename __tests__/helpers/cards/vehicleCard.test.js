import { formatRegistration } from '#helpers/cards/vehicleCard.js';

describe('formatRegistration', () => {
	test.each([
		['AB12CDE', 'AB12 CDE'],
		['V90WJB', 'V90 WJB'],
		['ABC123D', 'ABC 123D'],
		['1ABC', '1ABC'],
		['ABC1234', 'ABC1234'],
	])('should format %s as %s', (registration, expected) => {
		expect(formatRegistration(registration)).toBe(expected);
	});
});
