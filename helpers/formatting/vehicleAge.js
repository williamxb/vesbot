import { add } from 'date-fns';
import { getVehicleType } from '#helpers/formatting/getVehicleType.js';
import { parseRegistrationDate } from '#helpers/formatting/parseRegistrationDate.js';

/**
 * Check if a vehicle is old enough for the historic tax class, which costs nothing but has to be applied for.
 * It moves on every 1 April, to vehicles built before 1 January 40 years earlier.
 * @param {number} buildYear year the vehicle was built
 * @returns {boolean} true if it qualifies
 */
function isHistoric(buildYear) {
	const now = new Date();
	const taxYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
	return buildYear < taxYear - 40;
}

/**
 * Check if a vehicle is old enough to not need an MOT, which also depends on it not being substantially changed.
 * Lorries, buses and other commercial vehicles have rules of their own.
 * @param {Object} ves data from DVLA VES API
 * @param {Object} mot data from DVSA MOT API
 * @returns {boolean} true if it was first registered over 40 years ago
 */
function isOldEnoughForMotExemption(ves, mot) {
	const registrationDate = parseRegistrationDate(mot, ves);
	if (!registrationDate || !['car', 'van', 'motorbike'].includes(getVehicleType(ves, mot))) return false;
	return add(registrationDate, { years: 40 }) < new Date();
}

export { isHistoric, isOldEnoughForMotExemption };
