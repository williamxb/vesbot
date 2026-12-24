const COOLDOWN_MS = 5000;

const coolingDown = new Set();

/**
 * Start a user's cooldown, which protects the quotas of the vehicle APIs
 * @param {string} userId Discord user ID
 * @returns {boolean} false if the user is still cooling down from an earlier lookup
 */
function startCooldown(userId) {
	if (coolingDown.has(userId)) return false;
	coolingDown.add(userId);
	setTimeout(() => coolingDown.delete(userId), COOLDOWN_MS).unref();
	return true;
}

export { COOLDOWN_MS, startCooldown };
