import { discordDate } from '#helpers/formatting/discordDate.js';

/**
 * Create last V5C issue date
 * @param {Object} vehicle data from DVLA VES API
 * @returns {Object} last V5C issue date, or null if unknown
 */
function createLastV5(vehicle) {
	return { lastV5: discordDate(vehicle?.dateOfLastV5CIssued) };
}

export { createLastV5 };
