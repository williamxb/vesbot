import { add } from 'date-fns';
import { daysUntil, describeExpiry, discordDate } from '#helpers/formatting/discordDate.js';
import { parseRegistrationDate } from '#helpers/formatting/parseRegistrationDate.js';
import { isOldEnoughForMotExemption } from '#helpers/formatting/vehicleAge.js';
import { isFailedTest } from '#helpers/mot.js';

/**
 * Describe an expiry date of an MOT
 * @param {string} date expiry date
 * @returns {string|null} MOT status, or null if the date is missing or invalid
 */
function describeMotExpiry(date) {
	const expiry = describeExpiry(date);
	return expiry && `${expiry.expired ? '❌' : '✅'} **MOT** ${expiry.text}`;
}

/**
 * Describe when the first MOT of a new car is due, for when DVSA doesn't say
 * @param {Object} ves data from DVLA VES API
 * @param {Object} mot data from DVSA MOT API
 * @returns {string|null} MOT status, or null if it is overdue or unknown
 */
function estimateFirstMot(ves, mot) {
	const registrationDate = parseRegistrationDate(mot, ves);
	if (ves?.typeApproval !== 'M1' || !registrationDate) return null;

	const [due, dueInNI] = [3, 4].map((years) => add(registrationDate, { years }));
	// These plates come from Northern Ireland, but can be used on any car
	const mayBeNI = /^(?=[A-Z]*[IZ])[A-Z]{2,3}\d{1,4}$/.test(ves.registrationNumber);
	if (daysUntil(due) > 0) {
		const niText = mayBeNI ? `, or ${discordDate(dueInNI)} in Northern Ireland` : '';
		return `✅ **MOT** not needed ${describeExpiry(due).text}${niText}`;
	}
	if (mayBeNI && daysUntil(dueInNI) > 0) {
		return `⚠️ **MOT** due since ${discordDate(due)}, or not until ${discordDate(dueInNI)} in Northern Ireland`;
	}
	return null;
}

/**
 * Create MOT status
 * @param {Object} ves data from DVLA VES API
 * @param {Object} mot data from DVSA MOT API
 * @returns {Object} one-line description of MOT status
 */
function createMotStatus(ves, mot) {
	const motStatus = describeMotStatus(ves, mot);
	if (motStatus.startsWith('✅') || !isOldEnoughForMotExemption(ves, mot)) return { motStatus };

	// A last MOT from years ago is still worth showing
	const lastMot = motStatus.startsWith('❌ **MOT** expired') ? ` · ${motStatus.replace('❌ **MOT** ', '')}` : '';
	return { motStatus: `✅⚠️ **MOT** usually exempt, over 40 years old${lastMot}` };
}

/**
 * Describe MOT status, without the exemption for old vehicles
 * @param {Object} ves data from DVLA VES API
 * @param {Object} mot data from DVSA MOT API
 * @returns {string} one-line description of MOT status
 */
function describeMotStatus(ves, mot) {
	// DVSA sends this until the first test. It allows for the longer wait in Northern Ireland
	const isFirstDue = daysUntil(mot?.motTestDueDate) > 0;

	// DVLA has no details of tests on lorries and buses, and can be unavailable, but the MOT history might have them
	const [latestExpiry] = (mot?.motTests || [])
		.filter((test) => !isFailedTest(test))
		.map((test) => test.expiryDate)
		.filter(Boolean)
		.sort()
		.reverse();
	const historyStatus = describeMotExpiry(latestExpiry);

	if (ves?.motStatus === 'No details held by DVLA') {
		if (historyStatus) return historyStatus;
		if (isFirstDue) return `✅ **MOT** not needed ${describeExpiry(mot.motTestDueDate).text}`;

		return estimateFirstMot(ves, mot) ?? '⚠️ **MOT** no history held by DVLA';
	}

	if (!['Valid', 'Not valid'].includes(ves?.motStatus)) {
		if (isFirstDue) return `✅ **MOT** not needed ${describeExpiry(mot.motTestDueDate).text}`;
		return historyStatus ?? '❔ **MOT** status unknown';
	}

	// Newer tests can be missing from DVLA. A valid MOT is only replaced by one that is valid for longer
	const isNewer = latestExpiry > (ves.motExpiryDate || '');
	if (historyStatus && isNewer && (ves.motStatus === 'Not valid' || daysUntil(latestExpiry) >= 0)) {
		return historyStatus;
	}

	const expiry = describeExpiry(ves.motExpiryDate);

	if (ves.motStatus === 'Not valid' && !expiry?.expired) return '❌ **MOT** not valid';
	return describeMotExpiry(ves.motExpiryDate) ?? '✅ **MOT** valid, expiry unknown';
}

export { createMotStatus };
