/**
 * Create vehicle year
 * @param {Object} data entire response from all successful APIs
 * @returns {string} // year of vehicle
 */
function createVehicleYear(data) {
	const year =
		data?.ves?.yearOfManufacture ||
		data?.mot?.manufactureYear ||
		data?.mot?.manufactureDate?.split('-')[0] ||
		data?.vin?.year ||
		'Unknown Year';
	return { year: `${year} ` };
}

export { createVehicleYear };
