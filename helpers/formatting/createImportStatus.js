/**
 * Detect if a vehicle has been imported
 * @param {Object} vehicle data from DVLA VES API
 * @returns {Object} warning if vehicle has been imported, otherwise null
 */
function createImportStatus(vehicle) {
	if (!vehicle?.monthOfFirstDvlaRegistration) return { importWarning: null };
	const year = vehicle.monthOfFirstDvlaRegistration.split('-')[0];
	return { importWarning: `**⚠️ Imported vehicle**\nFirst registered in the UK in ${year}` };
}

export { createImportStatus };
