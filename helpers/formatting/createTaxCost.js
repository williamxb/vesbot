import { add, isBefore, startOfDay } from 'date-fns';
import { daysUntil, discordDate } from '#helpers/formatting/discordDate.js';
import { parseRegistrationDate } from '#helpers/formatting/parseRegistrationDate.js';

/**
 * VED rates for calculating vehicle tax cost
 * @TODO: add tax bands to response and testing
 */
const RATES = {
	POST_2017_FLAT: '£200 a year',
	// Expensive car supplement, by list price when new. The threshold is higher for EVs
	POST_2017_FLAT_ECS: '£200 a year (£640 if over £40k new)',
	POST_2017_FLAT_ECS_EV: '£200 a year (£640 if over £50k new)',
	BAND_K_CAP: 445,
	BAND_K_CAP_TEXT: '£445 a year',
	POST_2001_BANDS: [
		{ co2: 100, band: 'A', rate: 20 },
		{ co2: 110, band: 'B', rate: 20 },
		{ co2: 120, band: 'C', rate: 35 },
		{ co2: 130, band: 'D', rate: 170 },
		{ co2: 140, band: 'E', rate: 200 },
		{ co2: 150, band: 'F', rate: 225 },
		{ co2: 165, band: 'G', rate: 275 },
		{ co2: 175, band: 'H', rate: 325 },
		{ co2: 185, band: 'I', rate: 360 },
		{ co2: 200, band: 'J', rate: 410 },
		{ co2: 225, band: 'K', rate: 445 },
		{ co2: 255, band: 'L', rate: 760 },
		{ co2: 999, band: 'M', rate: 790 },
	],
	HISTORIC: '£0 a year if taxed as historic',
	PRE_2001_LARGE_ENGINE: '£375 a year',
	PRE_2001_SMALL_ENGINE: '£230 a year',
};

// Goods vehicles above this weight are taxed as HGVs
const MAX_LIGHT_WEIGHT_KG = 3500;

/**
 * Cutoff dates for different VED calculations
 */
const DATES = {
	CUTOFF_EV_ECS: startOfDay(new Date('2025-04-01')),
	CUTOFF_2017: startOfDay(new Date('2017-04-01')),
	CUTOFF_2006: startOfDay(new Date('2006-03-23')),
	CUTOFF_2001: startOfDay(new Date('2001-03-01')),
};

/**
 * Calculate VED cost
 * @param {Number} co2Emissions
 * @returns {string} VED cost
 */
function getVedRate(co2Emissions) {
	const rate = RATES.POST_2001_BANDS.find((r) => co2Emissions <= r.co2);
	return rate?.rate;
}

/**
 * Check if a car is old enough for the historic tax class, which costs nothing but has to be applied for.
 * It moves on every 1 April, to cars built before 1 January 40 years earlier.
 * @param {number} buildYear year the car was built
 * @returns {boolean} true if it qualifies
 */
function isHistoric(buildYear) {
	const now = new Date();
	const taxYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
	return buildYear < taxYear - 40;
}

/**
 * Check if a vehicle is taxed as a car
 * @param {Object} ves data from DVLA VES API
 * @returns {boolean} true for cars, and for vehicles that can't be told apart from one
 */
function hasCarRates(ves) {
	if (ves?.typeApproval) return ves.typeApproval === 'M1';
	// Older vehicles have no type approval
	if (ves?.revenueWeight > MAX_LIGHT_WEIGHT_KG) return false;
	return !ves?.wheelplan || ves.wheelplan === '2 AXLE RIGID BODY';
}

/**
 * Name a type of vehicle that has its own tax rates
 * @param {Object} ves data from DVLA VES API, for a vehicle that is not taxed as a car
 * @returns {string|null} type, or null if unclear
 */
function describeOtherVehicle({ typeApproval = '', wheelplan = '', revenueWeight = 0 }) {
	if (/^L/i.test(typeApproval) || wheelplan.includes('2 WHEEL')) return 'motorbike';
	// Buses and trailers have a type approval that starts with M or O
	if (typeApproval && !/^N/i.test(typeApproval)) return null;
	const isHeavy =
		/^N[23]/i.test(typeApproval) || revenueWeight > MAX_LIGHT_WEIGHT_KG || /ARTIC|[3-9] AXLE/.test(wheelplan);
	if (isHeavy) return 'HGV';
	return /^N1/i.test(typeApproval) ? 'van' : null;
}

/**
 * Create vehicle tax cost
 * @param {Object} ves data from DVLA VES API
 * @param {Object} mot data from DVSA MOT API
 * @returns {Object} calculated tax cost
 */
function createTaxCost(ves, mot) {
	if (!hasCarRates(ves)) {
		const type = describeOtherVehicle(ves);
		return { taxCost: type ? `can't calculate ${type} rates` : 'Cannot calculate' };
	}

	const registrationDate = parseRegistrationDate(mot, ves);

	// no registrationDate, VED scheme incalculable
	if (!registrationDate) return { taxCost: 'Unknown' };

	// A car can't be built after it was registered, so that year is a safe fallback
	if (isHistoric(ves?.yearOfManufacture || registrationDate.getFullYear())) return { taxCost: RATES.HISTORIC };

	const isElectric = /^electric(ity)?$/i.test(ves?.fuelType || mot?.fuelType || '');
	const co2Emissions = ves?.co2Emissions;
	const engineCapacity = ves?.engineCapacity || mot?.engineSize;

	// Post-2017: flat rate
	if (!isBefore(registrationDate, DATES.CUTOFF_2017)) {
		// The supplement lasts 5 years, from the second year of tax
		const hasVedECS = isBefore(startOfDay(new Date()), add(registrationDate, { years: 6 }));
		// EVs registered before the cutoff never pay it
		const isExempt = isElectric && isBefore(registrationDate, DATES.CUTOFF_EV_ECS);

		if (isExempt) return { taxCost: RATES.POST_2017_FLAT };

		// DVLA sends this for some cars, so without it the supplement still can't be ruled out
		const daysLeft = daysUntil(ves?.artEndDate);
		if (daysLeft !== null) {
			if (daysLeft < 0) return { taxCost: RATES.POST_2017_FLAT };
			return { taxCost: `£640 a year until ${discordDate(ves.artEndDate)}, then £200` };
		}
		if (!hasVedECS) return { taxCost: RATES.POST_2017_FLAT };
		return { taxCost: isElectric ? RATES.POST_2017_FLAT_ECS_EV : RATES.POST_2017_FLAT_ECS };
	}

	// Post-2001: co2 based. Only an EV really emits 0, as DVLA also sends 0 for imports with unknown emissions
	if (!isBefore(registrationDate, DATES.CUTOFF_2001) && (co2Emissions || isElectric)) {
		const rate = getVedRate(isElectric ? 0 : co2Emissions);
		if (!rate) return { taxCost: 'Unknown' };

		// Pre-2006: Band K cap
		if (isBefore(registrationDate, DATES.CUTOFF_2006) && rate > RATES.BAND_K_CAP) {
			return { taxCost: RATES.BAND_K_CAP_TEXT };
		}

		return { taxCost: `£${rate} a year` };
	}

	// Pre-2001 or grey import: engine capacity based
	if (!engineCapacity) return { taxCost: 'Unknown' };
	return { taxCost: engineCapacity > 1549 ? RATES.PRE_2001_LARGE_ENGINE : RATES.PRE_2001_SMALL_ENGINE };
}

export { createTaxCost, DATES, RATES };
