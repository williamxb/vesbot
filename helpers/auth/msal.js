import * as msal from '@azure/msal-node';
import appConfig from '#helpers/config.js';
import { requestTimeout } from '#helpers/requestTimeout.js';

const config = {
	auth: {
		clientId: appConfig.apis.mot.clientId,
		authority: appConfig.apis.mot.authority,
		clientSecret: appConfig.apis.mot.clientSecret,
	},
};

// Created on first use: the constructor throws if MOT credentials are not configured
let cca = null;

/**
 * Authenticate client: Run MSAL OAuth 2.0 client credentials flow
 * @returns OAuth 2.0 Bearer Token
 */
async function getAccessToken() {
	cca ??= new msal.ConfidentialClientApplication(config);
	const tokenRequest = { scopes: [appConfig.apis.mot.scope] };
	// MSAL has no timeout option for token requests
	const signal = requestTimeout();
	const timedOut = new Promise((_, reject) => {
		signal.addEventListener('abort', () => reject(signal.reason));
	});
	const response = await Promise.race([cca.acquireTokenByClientCredential(tokenRequest), timedOut]);
	return response.accessToken;
}

export {
	getAccessToken,
};
