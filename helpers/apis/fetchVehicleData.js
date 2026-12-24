import KeyvSqlite from '@keyv/sqlite';
import Keyv from 'keyv';
import { fetchAT } from '#helpers/apis/at.js';
import { fetchVES } from '#helpers/apis/dvlaVES.js';
import { fetchMOT } from '#helpers/apis/dvsaMOT.js';
import { fetchEuro } from '#helpers/apis/hpiEuro.js';
import { fetchVIN } from '#helpers/apis/vin.js';
import config from '#helpers/config.js';
import logger from '#helpers/logger.js';
import { notify } from '#helpers/notify.js';

const DAY_MS = 24 * 60 * 60 * 1000;

let cache = null;
if (config.cache.enabled) {
	cache = new Keyv(new KeyvSqlite({ uri: config.cache.uri, clearExpiredInterval: DAY_MS }), {
		ttl: config.cache.ttlDays * DAY_MS,
	});
	cache.on('error', (err) => logger.error('Cache connection error', { error: err.message }));
}

/**
 * Close the cache database, if there is one
 */
async function closeCache() {
	await cache?.disconnect();
}

async function timedFetch(apiName, fetchPromise, registration) {
	const start = Date.now();
	try {
		const result = await fetchPromise;
		const durationMs = Date.now() - start;
		logger.info(`Successfully fetched data from ${apiName}`, { api: apiName, registration, durationMs });
		return result;
	} catch (error) {
		const durationMs = Date.now() - start;
		if (error.message === '429') {
			logger.warn(`Rate Limit Hit on ${apiName}`, { api: apiName, registration, durationMs });
		} else {
			logger.warn(`API Error on ${apiName}`, { api: apiName, registration, durationMs, error: error.message });
		}
		throw error;
	}
}

async function fetchWithCache(apiName, fetchPromiseFn, registration) {
	// VES and MOT APIs change - do not cache
	if (!cache || apiName === 'mot' || apiName === 'ves') {
		return timedFetch(apiName, fetchPromiseFn(), registration);
	}

	const cacheKey = `${apiName}:${registration}`;
	const cachedData = await cache.get(cacheKey);

	if (cachedData) {
		logger.info(`Cache hit for ${apiName}`, { api: apiName, registration });
		return cachedData;
	}

	const data = await timedFetch(apiName, fetchPromiseFn(), registration);
	await cache.set(cacheKey, data);
	return data;
}

/**
 * Send requests to enabled APIs and return results
 * @param {string} registration Vehicle registration
 * @returns {Promise<Object>} Successful API responses and names of failed APIs. No responses means no such vehicle
 */
async function fetchVehicleData(registration) {
	const tasks = [];

	if (config.apis.ves.enabled)
		tasks.push({ name: 'ves', promise: fetchWithCache('ves', () => fetchVES(registration), registration) });
	if (config.apis.mot.enabled)
		tasks.push({ name: 'mot', promise: fetchWithCache('mot', () => fetchMOT(registration), registration) });
	if (config.apis.vin.enabled)
		tasks.push({ name: 'vin', promise: fetchWithCache('vin', () => fetchVIN(registration), registration) });

	// no authentication, so enabled by default
	tasks.push({ name: 'euro', promise: fetchWithCache('euro', () => fetchEuro(registration), registration) });
	tasks.push({ name: 'hpi', promise: fetchWithCache('hpi', () => fetchAT(registration), registration) });

	const successful = {},
		failed = {},
		results = await Promise.allSettled(tasks.map((t) => t.promise));
	results.forEach((result, i) => {
		const apiName = tasks[i].name;
		if (result.status === 'fulfilled') successful[apiName] = result.value;
		else failed[apiName] = result.reason.toString();
	});

	const errorArray = Object.keys(failed);

	// all APIs have failed, but DVLA or DVSA said that there is no such vehicle
	const notFound = Object.keys(successful).length === 0 && [failed.ves, failed.mot].includes('Error: 404');

	if (errorArray.length !== 0) {
		// Log the explicit failures cleanly for Grafana
		logger.warn(`One or more APIs failed to fetch data`, {
			registration,
			failedAPIs: errorArray,
			errorDetails: failed,
		});

		// Having no data on a vehicle is a normal answer. The VIN API's wording for it is unknown, so go by DVLA and DVSA
		const outages = Object.entries(failed).filter(
			([api, error]) => !['Error: 404', 'Error: No data found'].includes(error) && !(notFound && api === 'vin'),
		);
		if (outages.length !== 0) {
			notify('warning', `**${registration}** \n${outages.map(([api, error]) => `**${api}**: ${error}\n`).join('')}`);
		}
	}

	// all APIs have failed - trigger error message
	if (Object.keys(successful).length === 0 && !notFound) {
		throw new Error(`All APIs failed for vehicle ${registration}`);
	}

	return { data: successful, failed: errorArray };
}

export { closeCache, fetchVehicleData };
