/**
 * Create a Discord timestamp, which Discord shows in the reader's own language and keeps up to date.
 * Midday UTC is used so that the day does not change in nearby time zones.
 * @param {string|Date} date date, or string starting with YYYY-MM-DD
 * @param {string} style D for a full date, R for relative time
 * @returns {string|null} Discord timestamp, or null if the date is invalid
 */
function discordDate(date, style = 'D') {
	const parsed = new Date(date);
	if (!date || Number.isNaN(parsed.getTime())) return null;
	parsed.setUTCHours(12, 0, 0, 0);
	return `<t:${parsed.getTime() / 1000}:${style}>`;
}

/**
 * Count the days until a date
 * @param {string|Date} date date to count to
 * @returns {number|null} days, negative if the date has passed, or null if the date is invalid
 */
function daysUntil(date) {
	const midnight = new Date(date).setUTCHours(0, 0, 0, 0);
	if (!date || Number.isNaN(midnight)) return null;
	return Math.round((midnight - new Date().setUTCHours(0, 0, 0, 0)) / 86400000);
}

/**
 * Describe when something expires or expired
 * @param {string} dateString expiry date
 * @returns {{ expired: boolean, text: string }|null} description, or null if the date is invalid
 */
function describeExpiry(dateString) {
	const full = discordDate(dateString);
	if (!full) return null;

	const days = daysUntil(dateString);
	const relative = discordDate(dateString, 'R');

	if (days === 0) return { expired: false, text: 'expires today' };
	if (days > 0) return { expired: false, text: days <= 30 ? `until ${full} (${relative})` : `until ${full}` };
	// Relative time is too vague after a year
	return { expired: true, text: `expired ${days >= -365 ? relative : full}` };
}

export { daysUntil, describeExpiry, discordDate };
