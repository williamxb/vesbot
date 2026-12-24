// Goods vehicles above this weight are HGVs
const MAX_LIGHT_WEIGHT_KG = 3500;

/**
 * Work out the type of a vehicle, as DVLA only sends clues to it
 * @param {Object} ves data from DVLA VES API
 * @param {Object} mot data from DVSA MOT API
 * @returns {string} car, van, motorbike, bus, HGV, commercial vehicle or other. A car if there are no clues
 */
function getVehicleType(ves, mot) {
	const { typeApproval, wheelplan = '', revenueWeight = 0 } = ves || {};

	if (typeApproval) {
		if (typeApproval === 'M1') return 'car';
		if (/^L/i.test(typeApproval)) return 'motorbike';
		if (/^N[23]/i.test(typeApproval)) return 'HGV';
		if (/^N1/i.test(typeApproval)) return 'van';
		if (/^M/i.test(typeApproval)) return 'bus';
		return 'other';
	}

	// Older vehicles have no type approval
	if (wheelplan.includes('2 WHEEL')) return 'motorbike';
	if (revenueWeight > MAX_LIGHT_WEIGHT_KG || /ARTIC|MULTI AXLE|[3-9] AXLE/.test(wheelplan)) return 'HGV';
	// CVS is the test service for lorries, buses and coaches
	if (mot?.motTests?.some((test) => test.dataSource === 'CVS')) return 'commercial vehicle';
	return !wheelplan || wheelplan === '2 AXLE RIGID BODY' ? 'car' : 'other';
}

/**
 * Check if a vehicle has the emission dates of heavy vehicles
 * @param {Object} ves data from DVLA VES API
 * @param {Object} mot data from DVSA MOT API
 * @returns {boolean} true for lorries and large buses. Minibuses are left out, as they can have either
 */
function isHeavyVehicle(ves, mot) {
	return ['HGV', 'commercial vehicle'].includes(getVehicleType(ves, mot)) || /^M3/i.test(ves?.typeApproval);
}

export { getVehicleType, isHeavyVehicle };
