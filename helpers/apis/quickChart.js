import logger from '#helpers/logger.js';
import { requestTimeout } from '#helpers/requestTimeout.js';

// Discord rejects media URLs longer than this
const MAX_URL_LENGTH = 2048;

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

export { createChartUrl };
