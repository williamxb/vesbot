const REQUEST_TIMEOUT_MS = 8000;

/**
 * Create a signal that aborts a request which takes too long, so one slow API can't hold up a reply
 * @returns {AbortSignal} signal for a single fetch call
 */
function requestTimeout() {
	return AbortSignal.timeout(REQUEST_TIMEOUT_MS);
}

export { requestTimeout };
