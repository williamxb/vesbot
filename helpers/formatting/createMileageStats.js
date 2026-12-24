import logger from '#helpers/logger.js';
import { requestTimeout } from '#helpers/requestTimeout.js';

const KM_TO_MILES = 0.621371;
const MS_PER_YEAR = 1000 * 60 * 60 * 24 * 365.25;
// Discord rejects media URLs longer than this
const MAX_URL_LENGTH = 2048;

const formatNumber = (number) => new Intl.NumberFormat('en-GB').format(number);

/**
 * Format the odometer reading of an MOT test
 * @param {Object} test MOT test from DVSA MOT API
 * @returns {string|null} reading with its unit, or null if there is no reading
 */
function formatReading(test) {
	const value = parseInt(test.odometerValue, 10);
	if (Number.isNaN(value)) return null;
	return `${formatNumber(value)} ${test.odometerUnit === 'KM' ? 'km' : 'mi'}`;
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
 * Create the chart of real readings. Contains no functions, so it survives JSON.stringify.
 * @param {Array} readings readings sorted oldest to newest
 * @param {number} dropIndex index of the reading after a drop, or -1
 * @returns {Object} Chart.js 2 config
 */
function createChartConfig(readings, dropIndex) {
	const toPoint = ({ date, miles }) => {
		const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
		return { x: Number((date.getUTCFullYear() + (date - yearStart) / MS_PER_YEAR).toFixed(2)), y: miles };
	};
	const points = readings.map(toPoint);
	const failed = readings.filter((reading) => reading.failed).map(toPoint);
	const line = { showLine: true, fill: false, lineTension: 0, borderWidth: 3 };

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
	const mileage = { ...line, label: 'Mileage', borderColor: '#7c8aff', backgroundColor: 'white', pointRadius: 5 };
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

	const gridLines = { color: '#ffffff1a' };
	const fontColor = '#ffffffcc';
	const firstYear = Math.floor(points[0].x);
	const lastYear = Math.floor(points[points.length - 1].x) + 1;

	return {
		type: 'scatter',
		data: { datasets },
		options: {
			legend: { labels: { fontColor } },
			scales: {
				yAxes: [{ gridLines, ticks: { fontColor, beginAtZero: true, maxTicksLimit: 6 } }],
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
 * Get an image URL for a chart
 * @param {Object} chart Chart.js 2 config
 * @returns {Promise<string|null>} image URL, or null if none fits in a Discord message
 */
async function createChartUrl(chart) {
	const size = { width: 600, height: 300, backgroundColor: 'rgb(36,36,41)' };

	try {
		const response = await fetch('https://quickchart.io/chart/create', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ chart, ...size }),
			signal: requestTimeout(),
		});
		if (response.ok) {
			const data = await response.json();
			if (data.success && data.url) return data.url;
		}
	} catch (error) {
		logger.error('QuickChart API error', { error: error.stack });
	}

	// Single quotes are not percent-encoded, which makes the URL about a third shorter
	const compact = JSON.stringify(chart).replaceAll('"', "'");
	const url = `https://quickchart.io/chart?bkg=${size.backgroundColor}&w=${size.width}&h=${size.height}&c=${encodeURIComponent(compact)}`;
	return url.length <= MAX_URL_LENGTH ? url : null;
}

/**
 * Create mileage summary and chart
 * @param {Array} motTests motTests from MOT API
 * @returns {Promise<Object>} last reading, yearly average, drop warning and chart URL, each null if unavailable
 */
async function createMileageStats(motTests) {
	const readings = (motTests || [])
		.map((test) => {
			const value = parseInt(test.odometerValue, 10);
			return {
				date: new Date(test.completedDate),
				miles: test.odometerUnit === 'KM' ? Math.round(value * KM_TO_MILES) : value,
				text: formatReading(test),
				failed: test.testResult === 'FAILED',
			};
		})
		.filter((reading) => reading.text !== null)
		.sort((a, b) => a.date - b.date);

	if (readings.length === 0) {
		return {
			lastMileage: null,
			lastMileageDate: null,
			averageMileage: null,
			mileageWarning: null,
			mileageGraphUrl: null,
		};
	}

	const oldest = readings[0];
	const newest = readings[readings.length - 1];
	const dropIndex = findDrop(readings);

	let mileageWarning = null;
	let averageMileage = null;

	if (dropIndex !== -1) {
		const before = readings[dropIndex - 1];
		const after = readings[dropIndex];
		mileageWarning =
			`**⚠️ Mileage dropped by ${formatNumber(before.miles - after.miles)}**\n` +
			`${before.text} in ${before.date.getUTCFullYear()}, then ${after.text} in ${after.date.getUTCFullYear()}. ` +
			'It may be clocked, or a test entry may be wrong.';
	} else {
		// An average across a drop would be meaningless
		const years = (newest.date - oldest.date) / MS_PER_YEAR;
		const average = Math.round((newest.miles - oldest.miles) / years / 100) * 100;
		if (years >= 0.9 && average > 0) averageMileage = `about ${formatNumber(average)} mi a year`;
	}

	return {
		lastMileage: newest.text,
		lastMileageDate: newest.date,
		averageMileage,
		mileageWarning,
		mileageGraphUrl: await createChartUrl(createChartConfig(readings, dropIndex)),
	};
}

export { createChartConfig, createMileageStats, formatReading };
