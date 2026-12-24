import { daysUntil, describeExpiry, discordDate } from '#helpers/formatting/discordDate.js';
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
 * Create MOT status
 * @param {Object} ves data from DVLA VES API
 * @param {Object} mot data from DVSA MOT API
 * @returns {Object} one-line description of MOT status
 */
function createMotStatus(ves, mot) {
	// DVSA sends this until the first test. It allows for the longer wait in Northern Ireland
	const firstDue = discordDate(mot?.motTestDueDate);
	const isFirstDue = firstDue && new Date(mot.motTestDueDate) > new Date();

	// DVLA has no details of tests on lorries and buses, and can be unavailable, but the MOT history might have them
	const [latestExpiry] = (mot?.motTests || [])
		.filter((test) => !isFailedTest(test))
		.map((test) => test.expiryDate)
		.filter(Boolean)
		.sort()
		.reverse();
	const historyStatus = describeMotExpiry(latestExpiry);

	if (ves?.motStatus === 'No details held by DVLA') {
		if (historyStatus) return { motStatus: historyStatus };
		if (isFirstDue) return { motStatus: `✅ **MOT** not needed until ${firstDue}` };

		const firstRegistrationDate = mot?.registrationDate || ves?.monthOfFirstRegistration;

		// New car, no MOT required yet
		if (ves?.typeApproval === 'M1' && firstRegistrationDate) {
			const firstMotDue = new Date(firstRegistrationDate);
			firstMotDue.setFullYear(firstMotDue.getFullYear() + 3);
			if (firstMotDue > new Date()) {
				return { motStatus: `✅ **MOT** not needed until ${discordDate(firstMotDue)}` };
			}
		}

		return { motStatus: '⚠️ **MOT** no history held by DVLA' };
	}

	if (!['Valid', 'Not valid'].includes(ves?.motStatus)) {
		if (isFirstDue) return { motStatus: `✅ **MOT** not needed until ${firstDue}` };
		return { motStatus: historyStatus ?? '❔ **MOT** status unknown' };
	}

	// Newer tests can be missing from DVLA. A valid MOT is only replaced by one that is valid for longer
	const isNewer = latestExpiry > (ves.motExpiryDate || '');
	if (historyStatus && isNewer && (ves.motStatus === 'Not valid' || daysUntil(latestExpiry) >= 0)) {
		return { motStatus: historyStatus };
	}

	const expiry = describeExpiry(ves.motExpiryDate);

	if (ves.motStatus === 'Not valid' && !expiry?.expired) return { motStatus: '❌ **MOT** not valid' };
	return { motStatus: describeMotExpiry(ves.motExpiryDate) ?? '✅ **MOT** valid, expiry unknown' };
}

export { createMotStatus };
