import { jest } from '@jest/globals';
import { createChartUrl } from '#helpers/apis/quickChart.js';
import logger from '#helpers/logger.js';

describe('createChartUrl', () => {
	beforeEach(() => jest.spyOn(logger, 'error').mockImplementation(() => {}));

	test('uses the short URL when QuickChart returns one', async () => {
		global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ success: true, url: 'https://short' }) }));
		expect(await createChartUrl({ type: 'scatter' })).toBe('https://short');
	});

	test('falls back to a URL that contains the chart', async () => {
		global.fetch = jest.fn(() => Promise.reject(new Error('Network disabled in test')));
		expect(await createChartUrl({ type: 'scatter' })).toContain('quickchart.io/chart?');
	});

	test('leaves out a chart whose fallback URL is too long for Discord', async () => {
		global.fetch = jest.fn(async () => ({ ok: false }));
		expect(await createChartUrl({ data: 'x'.repeat(2048) })).toBeNull();
	});
});
