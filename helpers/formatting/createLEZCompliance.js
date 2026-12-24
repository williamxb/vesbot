import { isBefore, startOfDay } from 'date-fns';
import { isHeavyVehicle } from '#helpers/formatting/getVehicleType.js';
import { parseRegistrationDate } from '#helpers/formatting/parseRegistrationDate.js';
import { toTitleCase } from '#helpers/formatting/toTitleCase.js';

/**
 * Format a Euro status, which can have no space, a suffix such as 'EURO 6 AR', or Roman numerals for heavy vehicles
 * @param {string} euroStatus Euro status from any API
 * @returns {string} Euro status, such as Euro 6
 */
function formatEuroStatus(euroStatus) {
	const [, number] = euroStatus.match(/^EURO\s*(\d|[IV]+)/i) || [];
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
	const fuelType = toTitleCase(data?.ves?.fuelType || data?.mot?.fuelType).replace(' (clean)', '');

	// electric/hybrid assumed to be compliant
	if (['Electricity', 'Electric', 'Hybrid Electric'].includes(fuelType)) {
		if (fuelType === 'Hybrid Electric') return { lezTitle: '✅ LEZ', lezStatus: `Hybrid\nCompliant` };
		return { lezTitle: '✅ LEZ', lezStatus: `EV\nCompliant` };
	}

	// Use EURO API to calculate LEZ compliance
	const knownEuroStatus = data?.euro?.euroStatus !== 'None' && data?.euro?.euroStatus;
	if (knownEuroStatus || data?.ves?.euroStatus) {
		const euroStatus = formatEuroStatus(knownEuroStatus || data.ves.euroStatus);

		// petrol - Euro 4 and later are compliant
		if (fuelType === 'Petrol') {
			const regex = /[4-9]/;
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
	const registrationDate = parseRegistrationDate(data?.mot, data?.ves);

	// no registrationDate, LEZ compliance incalculable
	if (!registrationDate) return { lezTitle: '⚠️ LEZ', lezStatus: 'Unknown' };

	// vehicle manufactured between introduction and enforcement MAY still be compliant
	const CUTOFF_Euro4Introduced = startOfDay(new Date('2005-01-01'));
	const CUTOFF_Euro4Mandatory = startOfDay(new Date('2006-01-01'));
	// Euro 6 came earlier for heavy vehicles, where it is written Euro VI
	const isHgv = isHeavyVehicle(data?.ves, data?.mot);
	const CUTOFF_Euro6Introduced = startOfDay(new Date(isHgv ? '2012-12-31' : '2015-09-01'));
	const CUTOFF_Euro6Mandatory = startOfDay(new Date(isHgv ? '2013-12-31' : '2016-09-01'));

	switch (fuelType) {
		case 'Petrol':
			if (!isBefore(registrationDate, CUTOFF_Euro4Mandatory)) {
				// Vehicle manufactured on the day of or after Euro 4 was made mandatory
				return { lezTitle: '✅ LEZ', lezStatus: `Post-Euro 4 ${fuelType}\nCompliant` };
			}

			if (!isBefore(registrationDate, CUTOFF_Euro4Introduced)) {
				// Vehicle manufactured on the day of or after Euro 4 was introduced
				return { lezTitle: '✅⚠️ LEZ', lezStatus: `Euro 3/4 ${fuelType}\nPotentially compliant` };
			} else {
				return { lezTitle: '❌ LEZ', lezStatus: `Pre-Euro 4 ${fuelType}\nNon-compliant` };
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

		// other fuel types (e.g. gas bi-fuel, heavy oil) have no known cutoff dates
		default:
			return { lezTitle: '⚠️ LEZ', lezStatus: 'Cannot determine' };
	}
}

export { createLEZCompliance };
