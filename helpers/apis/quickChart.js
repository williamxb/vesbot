import logger from '#helpers/logger.js';
import { requestTimeout } from '#helpers/requestTimeout.js';

/**
 * Get an image URL for a chart
 * @param {Object} chart Chart.js 2 config
 * @returns {Promise<string|null>} image URL, or null if QuickChart is unavailable
 */
async function createChartUrl(chart) {
	try {
		const response = await fetch('https://quickchart.io/chart/create', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ chart, width: 600, height: 300, backgroundColor: 'rgb(36,36,41)' }),
			signal: requestTimeout(),
		});
		if (!response.ok) throw new Error(response.status);
		const data = await response.json();
		if (!data.success || !data.url) throw new Error('No chart URL returned');
		return data.url;
	} catch (error) {
		logger.error('QuickChart API error', { error: error.stack });
		return null;
	}
}

export { createChartUrl };
