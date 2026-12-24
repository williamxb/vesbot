import { calculateColour } from '#helpers/formatting/calculateColour.js';
import { createImportStatus, isImported } from '#helpers/formatting/createImportStatus.js';
import { createLastV5 } from '#helpers/formatting/createLastV5.js';
import { createLEZCompliance } from '#helpers/formatting/createLEZCompliance.js';
import { createMileageStats } from '#helpers/formatting/createMileageStats.js';
import { createMotStatus } from '#helpers/formatting/createMotStatus.js';
import { createPowertrain } from '#helpers/formatting/createPowertrain.js';
import { createTaxCost } from '#helpers/formatting/createTaxCost.js';
import { createTaxStatus } from '#helpers/formatting/createTaxStatus.js';
import { createVehicleYear } from '#helpers/formatting/createVehicleYear.js';
import { parseRegistrationDate } from '#helpers/formatting/parseRegistrationDate.js';

/**
 * Convert an all-capitals name to title case, leaving short names such as BMW and mixed-case names alone
 * @param {string} name make or model
 * @returns {string} name for display
 */
function titleCaseName(name) {
	return name.replace(/[A-Z]{4,}/g, (word) => word.charAt(0) + word.slice(1).toLowerCase());
}

/**
 * Describe a colour, with an emoji where one matches
 * @param {string} colour colour from DVLA VES API
 * @returns {string|null} colour for display
 */
function describeColour(colour) {
	if (!colour) return null;
	const emoji = calculateColour(colour);
	const name = colour.charAt(0) + colour.slice(1).toLowerCase();
	return emoji === colour ? name : `${emoji} ${name}`;
}

/**
 * Combine the API responses into the details shown on the vehicle card
 * @param {string} registration sanitised registration
 * @param {Object} data entire response from all successful APIs
 * @param {Array} failed names of the APIs that failed
 * @returns {Object} vehicle details, formatted for display
 */
function createVehicle(registration, data, failed) {
	const make = data?.ves?.make || data?.mot?.make || data?.vin?.make || data?.hpi?.make || 'Unknown make';
	const motModel = data?.mot?.model === 'UNKNOWN' ? null : data?.mot?.model;
	const model = data?.hpi?.model || motModel || data?.vin?.model || '';
	const trim = data?.hpi?.derivativeShort || data?.vin?.description;
	const { year } = createVehicleYear(data);
	const { powertrain } = createPowertrain(data);
	const { taxCost } = createTaxCost(data?.ves, data?.mot);
	const { lezTitle, lezStatus } = createLEZCompliance(data);
	const [lezStandard, lezResult] = lezStatus.split('\n');
	// Only DVLA shows whether a vehicle was imported, and a used import was not new when it was registered
	const wasNewWhenRegistered = data?.ves && !isImported(data.ves);

	return {
		registration,
		name: `${year}${titleCaseName(make)} ${titleCaseName(model)}`.trim(),
		details: [
			trim,
			// The trim usually includes the engine
			(!trim || powertrain === 'EV') && powertrain !== 'Unknown' && powertrain,
			describeColour(data?.ves?.colour),
		],
		vin: data?.vin?.vin,
		motTests: data?.mot?.motTests,
		// DVSA can still have the plate that a vehicle had before or after this one
		otherPlate: data?.mot?.registration?.replace(/\s/g, '') !== registration ? data?.mot?.registration : null,
		registrationDate: data?.mot?.registrationDate,
		// Imports can arrive with an older registration date, and Northern Ireland allows 4 years
		checkFirstMot:
			data?.ves?.typeApproval === 'M1' &&
			!isImported(data.ves) &&
			!data?.mot?.motTests?.some((test) => test.dataSource === 'DVA NI'),
		// A new car has no MOT history to load
		failedApis: failed.filter((api) => api !== 'mot' || data?.ves?.motStatus !== 'No details held by DVLA'),
		taxCost: ['Unknown', 'Cannot calculate'].includes(taxCost) ? null : taxCost,
		lezStatus: `${lezTitle.replace('LEZ', '**LEZ**')} ${lezResult ? `${lezResult.toLowerCase()} · ${lezStandard}` : lezStandard.toLowerCase()}`,
		exportWarning: data?.ves?.markedForExport
			? '**⚠️ Marked for export**\nDVLA has been told that it is leaving the UK'
			: null,
		...createImportStatus(data?.ves),
		...createLastV5(data?.ves),
		...createTaxStatus(data?.ves),
		...createMotStatus(data?.ves, data?.mot),
		...createMileageStats(data?.mot?.motTests, wasNewWhenRegistered ? parseRegistrationDate(data.mot, data.ves) : null),
	};
}

export { createVehicle };
