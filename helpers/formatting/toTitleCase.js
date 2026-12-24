/**
 * Convert string to TitleCase
 * @param {string} str string to TitleCase
 * @returns {string} TitleCase string
 */
function toTitleCase(str) {
	return str
		.toLowerCase()
		.split(' ')
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
		.join(' ');
}

export { toTitleCase };
