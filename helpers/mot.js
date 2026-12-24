// Section numbers in the MOT manual, from 20 May 2018
const AREAS = {
	0: 'number plate or VIN',
	1: 'brakes',
	2: 'steering',
	3: 'visibility',
	4: 'lights and electrics',
	5.1: 'axles',
	5.2: 'wheels and tyres',
	5.3: 'suspension',
	6: 'bodywork',
	7: 'seat belts and safety systems',
	8: 'emissions and leaks',
	9: 'bus and coach checks',
};

// The previous manual numbered its sections differently
const AREAS_BEFORE_2018 = {
	1: 'lights and electrics',
	2: 'steering and suspension',
	3: 'brakes',
	4: 'wheels and tyres',
	5: 'seat belts and safety systems',
	6: 'bodywork',
	7: 'emissions and leaks',
	8: 'visibility',
};

const SEVERITIES = [
	{ types: ['DANGEROUS'], heading: '⛔ Dangerous', one: 'dangerous', many: 'dangerous' },
	{ types: ['MAJOR'], heading: '❌ Major', one: 'major', many: 'major' },
	{ types: ['FAIL'], heading: '❌ Failure', one: 'failure', many: 'failures' },
	{ types: ['PRS'], heading: '🔧 Fixed on the day', one: 'fixed on the day', many: 'fixed on the day' },
	{ types: ['MINOR'], heading: '⚠️ Minor', one: 'minor', many: 'minor' },
	{ types: ['ADVISORY', 'USER ENTERED'], heading: '⚠️ Advisory', one: 'advisory', many: 'advisories' },
];

const REFERENCE = /\s*\(\d+\.[\dA-Za-z.]*(?:\s*\(\w+\))*\)\s*$/;
const MAX_DEFECT_TEXT = 3000;

/**
 * Sort MOT tests, newest first
 * @param {Array} motTests motTests from MOT API
 * @returns {Array} sorted copy
 */
function sortTests(motTests) {
	return [...(motTests || [])].sort((a, b) => new Date(b.completedDate) - new Date(a.completedDate));
}

/**
 * Check if a test was failed
 * @param {Object} test MOT test
 * @returns {boolean} true if failed
 */
function isFailedTest(test) {
	return test.testResult === 'FAILED';
}

/**
 * Get defects of the given types
 * @param {Object} test MOT test
 * @param {Array} types defect types
 * @returns {Array} matching defects
 */
function getDefects(test, types) {
	return (test.defects || []).filter((defect) => types.includes(defect.type));
}

/**
 * Get the area of the vehicle a defect is in, from its MOT manual reference
 * @param {string} text defect description
 * @param {string} completedDate date of the test
 * @returns {string} area
 */
function getArea(text, completedDate) {
	const match = text?.match(/\((\d+)\.(\d+)?/);
	if (!match) return 'other';
	if (completedDate < '2018-05-20') return AREAS_BEFORE_2018[match[1]] || 'other';
	return AREAS[`${match[1]}.${match[2]}`] || AREAS[match[1]] || 'other';
}

/**
 * List the areas of the given defects
 * @param {Array} defects defects of one test
 * @param {string} completedDate date of the test
 * @returns {string} areas, such as "brakes, suspension ×2"
 */
function listAreas(defects, completedDate) {
	const counts = new Map();
	for (const defect of defects) {
		const area = getArea(defect.text, completedDate);
		counts.set(area, (counts.get(area) || 0) + 1);
	}
	return [...counts].map(([area, count]) => (count > 1 ? `${area} ×${count}` : area)).join(', ');
}

/**
 * Count the defects of a test by severity
 * @param {Object} test MOT test
 * @returns {string} counts, such as "1 dangerous, 2 major"
 */
function countDefects(test) {
	return SEVERITIES.map(({ types, one, many }) => {
		const { length } = getDefects(test, types);
		return length > 0 ? `${length} ${length === 1 ? one : many}` : null;
	})
		.filter(Boolean)
		.join(', ');
}

/**
 * Describe the result of a test
 * @param {Object} test MOT test
 * @returns {string} result
 */
function describeResult(test) {
	if (isFailedTest(test)) return 'Failed';
	return getDefects(test, ['PRS']).length > 0 ? 'Passed after a same-day repair' : 'Passed';
}

/**
 * List the defects of a test in the tester's words, grouped by severity
 * @param {Object} test MOT test
 * @returns {string} Markdown list
 */
function listDefects(test) {
	const lines = SEVERITIES.flatMap(({ types, heading }) => {
		const defects = getDefects(test, types);
		if (defects.length === 0) return [];
		return [`**${heading}**`, ...defects.map(({ text }) => `- ${(text || 'No description').replace(REFERENCE, '')}`)];
	});

	let output = '';
	for (const [i, line] of lines.entries()) {
		if (output.length + line.length > MAX_DEFECT_TEXT) {
			const hidden = lines.slice(i).filter((rest) => rest.startsWith('- ')).length;
			return `${output}…and ${hidden} more`;
		}
		output += `${line}\n`;
	}
	return output.trimEnd();
}

export { countDefects, describeResult, getDefects, isFailedTest, listAreas, listDefects, sortTests };
