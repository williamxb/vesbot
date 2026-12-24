import * as msal from '@azure/msal-node';
import appConfig from '#helpers/config.js';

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
	const response = await cca.acquireTokenByClientCredential(tokenRequest);
	return response.accessToken;
}

export {
	getAccessToken,
};
