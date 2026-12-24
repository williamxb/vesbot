import { toTitleCase } from '#helpers/formatting/toTitleCase.js';

/**
 * Create vehicle powertrain details
 * @param {Object} data  - entire response from all successful APIs
 * @returns {Object} - object with powertrain property
 */
function createPowertrain(data) {
	// check ves and mot for fuelType
	const rawFuelType = data?.ves?.fuelType || data?.mot?.fuelType;
	if (!rawFuelType) return { powertrain: 'Unknown' };

	// DVSA calls hybrids 'Hybrid Electric (Clean)'
	const fuelType = toTitleCase(rawFuelType.replace(/\s*\(clean\)/i, ''));

	// return 'EV' if Electric
	if (fuelType === 'Electricity' || fuelType === 'Electric') {
		return { powertrain: 'EV' };
	}

	let powertrainDetails = fuelType;

	// check if M1 or bike. Return cc for bike, litres otherwise.
	const engineCapacityCc = data?.ves?.engineCapacity || data?.mot?.engineSize;
	if (engineCapacityCc) {
		const typeApproval = data?.ves?.typeApproval || '';
		const wheelplan = data?.ves?.wheelplan || '';

		const isBike = typeApproval.toUpperCase().startsWith('L') || wheelplan.toUpperCase().includes('2 WHEEL');

		let engineCapacityStr = '';
		if (isBike) {
			engineCapacityStr = `${engineCapacityCc}cc`;
		} else {
			engineCapacityStr = `${(engineCapacityCc / 1000).toFixed(1)}L`;
		}

		// return engineCapacity + " " + fuelType for petrol, diesel, hybrid, LPG, etc.
		powertrainDetails = `${engineCapacityStr} ${fuelType}`.trim();
	}

	return { powertrain: powertrainDetails };
}

export { createPowertrain };
