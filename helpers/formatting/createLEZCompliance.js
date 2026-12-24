import { isBefore, startOfDay } from 'date-fns';
import { getVehicleType, isHeavyVehicle } from '#helpers/formatting/getVehicleType.js';
import { parseRegistrationDate } from '#helpers/formatting/parseRegistrationDate.js';
import { toTitleCase } from '#helpers/formatting/toTitleCase.js';
import { isHistoric } from '#helpers/formatting/vehicleAge.js';

/**
 * Format a Euro status, which can have no space, a suffix such as 'EURO 6 AR', or Roman numerals for heavy vehicles
 * @param {string} euroStatus Euro status from any API
 * @returns {string} Euro status, such as Euro 6
 */
function formatEuroStatus(euroStatus) {
	const [, number] = euroStatus.match(/^EURO\s*(\d\+?|[IV]+)/i) || [];
	if (!number) return toTitleCase(euroStatus);
	const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'].indexOf(number.toUpperCase());
	return `Euro ${roman === -1 ? number : roman + 1}`;
}

/**
 * Estimate LEZ compliance
 * @param {Object} data entire response from all successful APIs
 * @returns {string} LEZ compliance
 */
function createLEZCompliance(data) {
	// fuel type is unknown, unable to calculate LEZ compliance
	if (!data?.ves?.fuelType && !data?.mot?.fuelType) return { lezTitle: '⚠️ LEZ', lezStatus: 'Cannot determine' };

	// ves/mot return TitleCase and UPPERCASE respectively. let's use one standard
	const fuelType = toTitleCase(data?.ves?.fuelType || data?.mot?.fuelType)
		.replace(' (clean)', '')
		.replace(/^(Gas Bi-fuel|Lpg)$/, 'Gas');
	// Cars that run on gas also have petrol engines, which have the same standards
	const isPetrol = ['Petrol', 'Gas'].includes(fuelType);
	const isMotorbike = getVehicleType(data?.ves, data?.mot) === 'motorbike';

	// electric/hybrid assumed to be compliant
	if (['Electricity', 'Electric', 'Hybrid Electric'].includes(fuelType)) {
		if (fuelType === 'Hybrid Electric') return { lezTitle: '✅ LEZ', lezStatus: `Hybrid\nCompliant` };
		return { lezTitle: '✅ LEZ', lezStatus: `EV\nCompliant` };
	}

	const registrationDate = parseRegistrationDate(data?.mot, data?.ves);

	// London exempts the historic tax class, and Scotland historic vehicles over 30 years old
	if (registrationDate && isHistoric(data?.ves?.yearOfManufacture || registrationDate.getFullYear())) {
		return { lezTitle: '✅⚠️ LEZ', lezStatus: 'over 40 years old\nUsually exempt' };
	}

	// Use EURO API to calculate LEZ compliance
	const knownEuroStatus = data?.euro?.euroStatus !== 'None' && data?.euro?.euroStatus;
	if (knownEuroStatus || data?.ves?.euroStatus) {
		const euroStatus = formatEuroStatus(knownEuroStatus || data.ves.euroStatus);

		// petrol - Euro 4 and later are compliant, or Euro 3 for motorbikes
		if (isPetrol) {
			const regex = isMotorbike ? /[3-9]/ : /[4-9]/;
			if (regex.test(euroStatus)) {
				return { lezTitle: '✅ LEZ', lezStatus: `${euroStatus} ${fuelType}\nCompliant` };
			} else {
				return { lezTitle: '❌ LEZ', lezStatus: `${euroStatus} ${fuelType}\nNon-compliant` };
			}
		}

		// diesel - Euro 6 and later are compliant
		if (fuelType === 'Diesel') {
			const regex = /[6-9]/;
			if (regex.test(euroStatus)) {
				return { lezTitle: '✅ LEZ', lezStatus: `${euroStatus} ${fuelType}\nCompliant` };
			} else {
				return { lezTitle: '❌ LEZ', lezStatus: `${euroStatus} ${fuelType}\nNon-compliant` };
			}
		}
	}

	// EURO API unavailable, but we can still estimate using manufacture date
	// no registrationDate, LEZ compliance incalculable
	if (!registrationDate) return { lezTitle: '⚠️ LEZ', lezStatus: 'Unknown' };

	// vehicle manufactured between introduction and enforcement MAY still be compliant
	// Motorbikes only need Euro 3, which TfL expects of those registered after July 2007
	const petrolStandard = isMotorbike ? 3 : 4;
	const CUTOFF_PetrolIntroduced = startOfDay(new Date(isMotorbike ? '2006-01-01' : '2005-01-01'));
	const CUTOFF_PetrolMandatory = startOfDay(new Date(isMotorbike ? '2007-07-01' : '2006-01-01'));
	// Euro 6 came earlier for heavy vehicles, where it is written Euro VI
	const isHgv = isHeavyVehicle(data?.ves, data?.mot);
	const CUTOFF_Euro6Introduced = startOfDay(new Date(isHgv ? '2012-12-31' : '2015-09-01'));
	const CUTOFF_Euro6Mandatory = startOfDay(new Date(isHgv ? '2013-12-31' : '2016-09-01'));

	switch (fuelType) {
		case 'Petrol':
		case 'Gas':
			if (!isBefore(registrationDate, CUTOFF_PetrolMandatory)) {
				// Vehicle manufactured on the day of or after Euro 4 (or Euro 3 for motorbikes) was made mandatory
				return { lezTitle: '✅ LEZ', lezStatus: `Post-Euro ${petrolStandard} ${fuelType}\nCompliant` };
			}

			if (!isBefore(registrationDate, CUTOFF_PetrolIntroduced)) {
				// Vehicle manufactured on the day of or after it was introduced
				return {
					lezTitle: '✅⚠️ LEZ',
					lezStatus: `Euro ${petrolStandard - 1}/${petrolStandard} ${fuelType}\nPotentially compliant`,
				};
			} else {
				return { lezTitle: '❌ LEZ', lezStatus: `Pre-Euro ${petrolStandard} ${fuelType}\nNon-compliant` };
			}

		case 'Diesel':
			if (!isBefore(registrationDate, CUTOFF_Euro6Mandatory)) {
				// Vehicle manufactured on the day of or after Euro 6 was made mandatory
				return { lezTitle: '✅ LEZ', lezStatus: `Post-Euro 6 ${fuelType}\nCompliant` };
			}

			if (!isBefore(registrationDate, CUTOFF_Euro6Introduced)) {
				// Vehicle manufactured on the day of or after Euro 6 was introduced
				return { lezTitle: '✅⚠️ LEZ', lezStatus: `Euro 5/6 ${fuelType}\nPotentially compliant` };
			} else {
				return { lezTitle: '❌ LEZ', lezStatus: `Pre-Euro 6 ${fuelType}\nNon-compliant` };
			}

		// other fuel types (e.g. heavy oil, hydrogen) have no known cutoff dates
		default:
			return { lezTitle: '⚠️ LEZ', lezStatus: 'Cannot determine' };
	}
}

export { createLEZCompliance };
