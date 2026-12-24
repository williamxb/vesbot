const KM_TO_MILES = 0.621371;
const MS_PER_YEAR = 1000 * 60 * 60 * 24 * 365.25;
// More than a lorry can do, so a rise this fast is a typing error
const MAX_MILES_PER_YEAR = 200000;

const formatNumber = (number) => new Intl.NumberFormat('en-GB').format(number);
const formatUnit = (unit) => ({ KM: 'km', MI: 'mi' })[unit];

/**
 * Format the odometer reading of an MOT test
 * @param {Object} test MOT test from DVSA MOT API
 * @returns {string|null} reading with its unit, or null if there is no reading
 */
function formatReading(test) {
	const value = parseInt(test.odometerValue, 10);
	if (Number.isNaN(value)) return null;
	const unit = formatUnit(test.odometerUnit);
	return unit ? `${formatNumber(value)} ${unit}` : formatNumber(value);
}

/**
 * Convert the odometer reading of an MOT test to miles
 * @param {Object} test MOT test
 * @returns {number} miles, or NaN if there is no reading
 */
function toMiles(test) {
	const value = parseInt(test.odometerValue, 10);
	return test.odometerUnit === 'KM' ? Math.round(value * KM_TO_MILES) : value;
}

/**
 * Fill in a missing unit, and correct one that was mistyped at one test, which would look like a mileage drop.
 * It is only corrected if the tests before and after it both use the other unit, and the reading then fits between them.
 * @param {Array} tests MOT tests with a reading, sorted oldest to newest
 * @returns {Array} tests with corrected units
 */
function correctUnits(tests) {
	return tests.map((test, i) => {
		const [before, after] = [tests[i - 1], tests[i + 1]];
		if (!test.odometerUnit) return { ...test, odometerUnit: (before ?? after)?.odometerUnit };
		if (!before || !after || before.odometerUnit !== after.odometerUnit) return test;
		const corrected = { ...test, odometerUnit: before.odometerUnit };
		const fits = (reading) => toMiles(before) <= toMiles(reading) && toMiles(reading) <= toMiles(after);
		return !fits(test) && fits(corrected) ? corrected : test;
	});
}

/**
 * Check if a reading is a typing error: it's impossibly high, and the one after it carries on from the one before it.
 * A normal rise followed by a fall is not one, as that could be clocking.
 * @param {Object} reading reading to check
 * @param {number} i its position
 * @param {Array} readings readings sorted oldest to newest
 * @returns {boolean} true if the reading does not fit
 */
function isOdd({ date, miles }, i, readings) {
	const [before, after] = [readings[i - 1], readings[i + 1]];
	if (!before || !after || after.miles < before.miles) return false;
	const possibleRise = Math.max(1000, (MAX_MILES_PER_YEAR * (date - before.date)) / MS_PER_YEAR);
	return miles > after.miles + 1000 && miles - before.miles > possibleRise;
}

/**
 * Find the first time the mileage fell by more than a small typing error
 * @param {Array} readings readings sorted oldest to newest
 * @returns {number} index of the lower reading, or -1
 */
function findDrop(readings) {
	return readings.findIndex((reading, i) => i > 0 && reading.miles < readings[i - 1].miles - 1000);
}

/**
 * Get the parts of the likely mileage that differ from what was recorded
 * @param {Array} readings readings sorted oldest to newest
 * @returns {Array} readings to join up, with null where the line breaks
 */
function getLikelyMileage(readings) {
	const line = [];
	readings.forEach((reading, i) => {
		if (i === 0 || reading.odd) return;
		const previousIndex = readings.findLastIndex((other, j) => j < i && !other.odd);
		const previous = readings[previousIndex];
		if (!previous || !(reading.isUnitCorrected || previous.isUnitCorrected || previousIndex < i - 1)) return;
		if (line.at(-1) !== previous) line.push(...(line.length > 0 ? [null] : []), previous);
		line.push(reading);
	});
	return line;
}

/**
 * Create the chart of readings as they were recorded, with a second line where they are probably wrong.
 * It has to survive JSON.stringify, so its one function is text, which createChartUrl turns into code.
 * @param {Array} readings readings sorted oldest to newest
 * @param {number} dropIndex index of the reading after a drop, or -1
 * @param {Object|null} start date the vehicle was new and its mileage then, if known
 * @returns {Object} Chart.js 2 config
 */
function createChartConfig(readings, dropIndex, start = null) {
	const toPoint = ({ date, miles }) => {
		const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
		return { x: Number((date.getUTCFullYear() + (date - yearStart) / MS_PER_YEAR).toFixed(2)), y: miles };
	};
	const toRecordedPoint = ({ date, recordedMiles }) => toPoint({ date, miles: recordedMiles });
	const points = readings.map(toRecordedPoint);
	const failed = readings.filter((reading) => reading.failed).map(toRecordedPoint);
	const likely = getLikelyMileage(readings);
	const line = { showLine: true, fill: false, lineTension: 0, borderWidth: 3, borderJoinStyle: 'round' };

	// Earlier datasets are drawn on top
	const datasets = [];
	if (failed.length > 0) {
		datasets.push({
			label: 'Failed test',
			data: failed,
			backgroundColor: '#ff6b6b',
			borderColor: '#ff6b6b',
			pointRadius: 5,
		});
	}
	if (likely.length > 0) {
		datasets.push({
			...line,
			label: 'Likely real mileage',
			data: likely.map((reading) => (reading ? toPoint(reading) : { x: null, y: null })),
			borderColor: '#4ade80',
			backgroundColor: '#4ade80',
			borderDash: [6, 5],
			pointRadius: likely.map((reading) => (reading?.isUnitCorrected ? 5 : 0)),
		});
	}
	const label = likely.length > 0 ? 'On MOT record' : 'Mileage';
	const mileage = { ...line, label, borderColor: '#7c8aff', backgroundColor: 'white', pointRadius: 5 };
	if (dropIndex === -1) {
		datasets.push({ ...mileage, data: points });
	} else {
		// The empty point breaks the line, which leaves the gap for the dashed drop
		datasets.push({
			...mileage,
			data: [...points.slice(0, dropIndex), { x: null, y: null }, ...points.slice(dropIndex)],
		});
		datasets.push({
			...line,
			label: 'Mileage dropped',
			data: points.slice(dropIndex - 1, dropIndex + 1),
			borderColor: '#ffb300',
			borderDash: [6, 5],
			pointRadius: 0,
		});
	}
	if (start) {
		// Dashed, as there are no readings to show how the mileage built up
		datasets.push({
			...line,
			label: 'Before first MOT',
			data: [toPoint(start), points[0]],
			borderColor: '#9a9aa5',
			borderDash: [6, 5],
			pointRadius: 0,
		});
	}

	const gridLines = { color: '#ffffff1a' };
	const fontColor = '#ffffffcc';
	const firstYear = Math.floor(start ? toPoint(start).x : points[0].x);
	const lastYear = Math.floor(points[points.length - 1].x) + 1;

	return {
		type: 'scatter',
		data: { datasets },
		options: {
			legend: { labels: { fontColor } },
			scales: {
				yAxes: [
					{
						gridLines,
						ticks: {
							fontColor,
							beginAtZero: true,
							maxTicksLimit: 6,
							callback: "(value) => value.toLocaleString('en-GB')",
						},
						scaleLabel: { display: true, labelString: 'Miles', fontColor },
					},
				],
				xAxes: [
					{
						gridLines,
						ticks: { fontColor, min: firstYear, max: lastYear, stepSize: Math.ceil((lastYear - firstYear) / 10) },
					},
				],
			},
		},
	};
}

/**
 * Create mileage summary
 * @param {Array} motTests motTests from MOT API
 * @param {Date|null} dateNew date the vehicle was new, or null if unknown
 * @returns {Object} last reading, the same in miles if it was in kilometres, yearly average, warning, note about units and chart config, each null if unavailable, and readings from newest to oldest
 */
function createMileageStats(motTests, dateNew = null) {
	const tests = (motTests || [])
		.filter((test) => formatReading(test) !== null)
		.sort((a, b) => new Date(a.completedDate) - new Date(b.completedDate));
	const allReadings = correctUnits(tests)
		.map((test, i) => ({
			date: new Date(test.completedDate),
			miles: toMiles(test),
			// A missing unit is not a different reading, so it is the same as the likely one
			recordedMiles: toMiles({ ...tests[i], odometerUnit: tests[i].odometerUnit || test.odometerUnit }),
			text: formatReading(test),
			recordedText: formatReading(tests[i]),
			likelyUnit: tests[i].odometerUnit !== test.odometerUnit ? formatUnit(test.odometerUnit) : undefined,
			failed: test.testResult === 'FAILED',
			isUnitCorrected: Boolean(tests[i].odometerUnit) && tests[i].odometerUnit !== test.odometerUnit,
		}))
		.map((reading, i, all) => ({ ...reading, odd: isOdd(reading, i, all) }));
	const readings = allReadings.filter(({ odd }) => !odd);

	if (readings.length === 0) {
		return {
			lastMileage: null,
			lastMileageInMiles: null,
			lastMileageDate: null,
			averageMileage: null,
			mileageWarning: null,
			mileageNote: null,
			mileageChart: null,
			mileageReadings: [],
		};
	}

	const oldest = readings[0];
	const newest = readings[readings.length - 1];
	const dropIndex = findDrop(readings);
	// The first MOT is usually after 3 years, so without this those years would be missing
	const start = dateNew && dateNew < oldest.date ? { date: dateNew, miles: 0 } : null;

	const warnings = [];
	let averageMileage = null;

	if (dropIndex !== -1) {
		const before = readings[dropIndex - 1];
		const after = readings[dropIndex];
		warnings.push(
			`**⚠️ Mileage dropped by ${formatNumber(before.miles - after.miles)}**\n` +
				`${before.text} in ${before.date.getUTCFullYear()}, then ${after.text} in ${after.date.getUTCFullYear()}. ` +
				'It may be clocked, or a test entry may be wrong.',
		);
	} else {
		// An average across a drop would be meaningless
		const from = start ?? oldest;
		const years = (newest.date - from.date) / MS_PER_YEAR;
		const average = Math.round((newest.miles - from.miles) / years / 100) * 100;
		if (years >= 0.9 && average > 0) averageMileage = `about ${formatNumber(average)} mi a year`;
	}

	for (const { date, text } of allReadings.filter(({ odd }) => odd)) {
		warnings.push(
			`**⚠️ Odd mileage in ${date.getUTCFullYear()}**\n${text} doesn't fit the tests before and after it, so it's probably a typing error.`,
		);
	}

	const notes = allReadings
		.filter(({ likelyUnit }) => likelyUnit)
		.map(({ date, recordedText, likelyUnit, isUnitCorrected }) =>
			isUnitCorrected
				? `The ${date.getUTCFullYear()} test says ${recordedText}, but ${likelyUnit} fits the tests around it.`
				: `The ${date.getUTCFullYear()} test says ${recordedText} with no unit. It's probably ${likelyUnit}, like the test next to it.`,
		);

	return {
		lastMileage: newest.text,
		// The average and the chart are in miles, so a reading in kilometres needs both
		lastMileageInMiles: newest.text.endsWith('km')
			? `about ${formatNumber(Number(newest.miles.toPrecision(3)))} mi`
			: null,
		lastMileageDate: newest.date,
		averageMileage,
		mileageWarning: warnings.join('\n\n') || null,
		mileageNote: notes.join('\n') || null,
		mileageChart: createChartConfig(allReadings, allReadings.indexOf(readings[dropIndex]), start),
		mileageReadings: allReadings
			.map((reading) => ({ ...reading, dropped: dropIndex !== -1 && reading === readings[dropIndex] }))
			.reverse(),
	};
}

export { createChartConfig, createMileageStats, formatReading };
