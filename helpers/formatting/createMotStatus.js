import { describeExpiry, discordDate } from '#helpers/formatting/discordDate.js';

/**
 * Create MOT status
 * @param {Object} ves data from DVLA VES API
 * @param {Object} mot data from DVSA MOT API
 * @returns {Object} one-line description of MOT status
 */
function createMotStatus(ves, mot) {
	if (ves?.motStatus === 'No details held by DVLA') {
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

	if (!['Valid', 'Not valid'].includes(ves?.motStatus)) return { motStatus: '❔ **MOT** status unknown' };

	const expiry = describeExpiry(ves.motExpiryDate);

	if (expiry?.expired) return { motStatus: `❌ **MOT** ${expiry.text}` };
	if (ves.motStatus === 'Not valid') return { motStatus: '❌ **MOT** not valid' };
	return { motStatus: `✅ **MOT** ${expiry ? expiry.text : 'valid, expiry unknown'}` };
}

export { createMotStatus };
