import { createMotStatus } from '#helpers/formatting/createMotStatus.js';
import { daysUntil } from '#helpers/formatting/discordDate.js';

const GREEN = 0x4caf50;
const AMBER = 0xffb300;
const RED = 0xe53935;

const SOON_DAYS = 30;

/**
 * Choose the colour of the vehicle card: red for a problem, amber for a warning or something that expires soon
 * @param {Object} data entire response from all successful APIs
 * @param {{ hasWarnings: boolean, latestTestFailed: boolean }} card what the vehicle card warns about
 * @returns {number} colour
 */
function getAccentColour({ ves, mot }, { hasWarnings, latestTestFailed }) {
	const { motStatus } = createMotStatus(ves, mot);
	const taxDaysLeft = daysUntil(ves?.taxDueDate);

	const isTaxExpired = ves?.taxStatus === 'Not Taxed for on Road Use' || (taxDaysLeft !== null && taxDaysLeft < 0);
	if (latestTestFailed || isTaxExpired || motStatus.startsWith('❌')) return RED;

	// The MOT status only has a relative time (:R>) when the date is close
	const isMotSoon = motStatus.startsWith('✅ ') && /:R>|today/.test(motStatus);
	const isExpiring = isMotSoon || (taxDaysLeft !== null && taxDaysLeft <= SOON_DAYS);
	const isUncertain = ves?.taxStatus === 'SORN' || motStatus.startsWith('⚠️');
	return hasWarnings || isUncertain || isExpiring ? AMBER : GREEN;
}

export { AMBER, GREEN, getAccentColour, RED };
