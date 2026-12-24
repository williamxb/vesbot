/**
 * Check if a vehicle was registered abroad before it was registered in the UK.
 * DVLA can send the UK month for any vehicle, so it only shows an import when it differs from the first month.
 * @param {Object} vehicle data from DVLA VES API
 * @returns {boolean} true if imported
 */
function isImported(vehicle) {
	const ukMonth = vehicle?.monthOfFirstDvlaRegistration;
	return Boolean(ukMonth) && ukMonth !== vehicle.monthOfFirstRegistration;
}

/**
 * Create the warning for an imported vehicle
 * @param {Object} vehicle data from DVLA VES API
 * @returns {Object} warning if vehicle has been imported, otherwise null
 */
function createImportStatus(vehicle) {
	if (!isImported(vehicle)) return { importWarning: null };
	const year = vehicle.monthOfFirstDvlaRegistration.split('-')[0];
	return { importWarning: `**⚠️ Imported vehicle**\nFirst registered in the UK in ${year}` };
}

export { createImportStatus, isImported };
