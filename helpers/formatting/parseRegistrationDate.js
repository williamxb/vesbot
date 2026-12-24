/**
 * Get the registration date of a vehicle
 * @param {Object} mot data from DVSA MOT API
 * @param {Object} ves data from DVLA VES API
 * @returns {Date|null} registration date, or null if missing or malformed
 */
function parseRegistrationDate(mot, ves) {
	const dateString = mot?.registrationDate ?? (ves?.monthOfFirstRegistration && `${ves.monthOfFirstRegistration}-01`);
	if (!dateString) return null;

	const parsedDate = new Date(dateString);
	return Number.isNaN(parsedDate.getTime()) ? null : parsedDate;
}

export { parseRegistrationDate };
