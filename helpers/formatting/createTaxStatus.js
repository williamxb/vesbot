import { describeExpiry } from '#helpers/formatting/discordDate.js';

/**
 * Create vehicle tax status
 * @param {Object} vehicle data from DVLA VES API
 * @returns {Object} one-line description of tax status
 */
function createTaxStatus(vehicle) {
	if (!vehicle?.taxStatus) return { taxStatus: '❔ **Tax** status unknown' };
	if (vehicle.taxStatus === 'SORN') return { taxStatus: '⚠️ **Tax** SORN, off the road' };
	if (vehicle.taxStatus === 'Not Taxed for on Road Use') return { taxStatus: '⚠️ **Tax** not taxed for road use' };

	const isTaxed = ['Valid', 'Taxed'].includes(vehicle.taxStatus);
	const expiry = describeExpiry(vehicle.taxDueDate);

	if (expiry?.expired) return { taxStatus: `❌ **Tax** ${expiry.text}` };
	if (!isTaxed) return { taxStatus: '❌ **Tax** not taxed' };
	return { taxStatus: `✅ **Tax** ${expiry ? expiry.text : 'valid, expiry unknown'}` };
}

export { createTaxStatus };
