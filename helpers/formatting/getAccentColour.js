import { daysUntil } from '#helpers/formatting/discordDate.js';

const GREEN = 0x4caf50;
const AMBER = 0xffb300;
const RED = 0xe53935;

const FIRST_MOT_YEARS = 3;
const SOON_DAYS = 30;

/**
 * Choose the colour of the vehicle card: red for a problem, amber for a warning or something that expires soon
 * @param {Object} data entire response from all successful APIs
 * @param {{ hasWarnings: boolean, latestTestFailed: boolean }} card what the vehicle card warns about
 * @returns {number} colour
 */
function getAccentColour({ ves, mot }, { hasWarnings, latestTestFailed }) {
	const daysLeft = [daysUntil(ves?.taxDueDate)];

	if (ves?.motExpiryDate) {
		daysLeft.push(daysUntil(ves.motExpiryDate));
	} else if (ves?.motStatus === 'No details held by DVLA') {
		const firstRegistrationDate = mot?.registrationDate || ves.monthOfFirstRegistration;
		if (firstRegistrationDate) {
			const firstMotDue = new Date(firstRegistrationDate);
			firstMotDue.setFullYear(firstMotDue.getFullYear() + FIRST_MOT_YEARS);
			daysLeft.push(daysUntil(firstMotDue));
		}
	}

	const isInvalid = ves?.taxStatus === 'Not Taxed for on Road Use' || ves?.motStatus === 'Not valid';
	if (latestTestFailed || isInvalid || daysLeft.some((days) => days !== null && days < 0)) return RED;

	const isExpiring = daysLeft.some((days) => days !== null && days <= SOON_DAYS);
	return hasWarnings || ves?.taxStatus === 'SORN' || isExpiring ? AMBER : GREEN;
}

export { AMBER, GREEN, getAccentColour, RED };
