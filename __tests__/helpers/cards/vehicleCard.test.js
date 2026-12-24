import { createVehicle } from '#helpers/cards/createVehicle.js';
import { createVehicleCard, formatRegistration } from '#helpers/cards/vehicleCard.js';

describe('formatRegistration', () => {
	test.each([
		['AB12CDE', 'AB12 CDE'],
		['V90WJB', 'V90 WJB'],
		['ABC123D', 'ABC 123D'],
		['1ABC', '1ABC'],
		['ABC1234', 'ABC 1234'],
		['ABC1', 'ABC 1'],
	])('should format %s as %s', (registration, expected) => {
		expect(formatRegistration(registration)).toBe(expected);
	});
});

test.each([
	['AB08OLD', true],
	['AB08 XYZ', false],
])('should show the plate from DVSA when it is different (%s)', (plate, isShown) => {
	const vehicle = { ...createVehicle('AB08XYZ', { mot: { registration: plate } }, []), accentColour: 0 };
	const text = JSON.stringify(createVehicleCard(vehicle).render());
	expect(text.includes('**DVSA lists it as** AB08 OLD')).toBe(isShown);
});
