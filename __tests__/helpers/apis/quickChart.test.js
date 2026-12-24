import { jest } from '@jest/globals';
import { createChartUrl } from '#helpers/apis/quickChart.js';
import logger from '#helpers/logger.js';

describe('createChartUrl', () => {
	beforeEach(() => jest.spyOn(logger, 'error').mockReset());

	test('uses the short URL when QuickChart returns one', async () => {
		global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ success: true, url: 'https://short' }) }));
		expect(await createChartUrl({ type: 'scatter' })).toBe('https://short');
	});

	test.each([
		['is unreachable', () => Promise.reject(new Error('Network disabled in test'))],
		['responds with an error', async () => ({ ok: false, status: 500 })],
		['returns no URL', async () => ({ ok: true, json: async () => ({ success: false }) })],
	])('returns nothing when QuickChart %s', async (_, response) => {
		global.fetch = jest.fn(response);
		expect(await createChartUrl({ type: 'scatter' })).toBeNull();
		expect(logger.error).toHaveBeenCalledTimes(1);
	});
});
