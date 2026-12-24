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
	{ types: ['NON SPECIFIC', 'SYSTEM GENERATED'], heading: '❔ Other', one: 'other', many: 'other' },
];

const REFERENCE = /\s*\(\d+\.[\dA-Za-z.]*(?:\s*\(\w+\))*\)\s*$/;
const MS_PER_DAY = 1000 * 60 * 60 * 24;
// Covers the retest window of 10 working days, and slower repairs
const RETEST_DAYS = 30;
const MIN_GAP_DAYS = 30;
const FIRST_MOT_YEARS = 3;
// Vehicles of this age do not need an MOT
const EXEMPT_YEARS = 40;
// Online records start in 2005, so an earlier first MOT cannot be checked
const RECORDS_START = '2006-01-01';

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
	return getDefects(test, ['PRS']).length > 0 ? 'Passed after repair' : 'Passed';
}

/**
 * List the defects of a test in the tester's words, grouped by severity
 * @param {Object} test MOT test
 * @returns {Array} Markdown lines
 */
function listDefects(test) {
	const lines = SEVERITIES.flatMap(({ types, heading }) => {
		const defects = getDefects(test, types);
		if (defects.length === 0) return [];
		return [`**${heading}**`, ...defects.map(({ text }) => `- ${(text || 'No description').replace(REFERENCE, '')}`)];
	});
	return lines.length > 0 ? lines : ['No defects recorded'];
}

/**
 * Join lines, cutting them to a length and saying how many list items are hidden
 * @param {Array} lines Markdown lines
 * @param {number} maxLength length to cut to, before the note about hidden items
 * @returns {string} text
 */
function joinWithin(lines, maxLength) {
	let length = 0;
	const end = lines.findIndex((line) => {
		length += line.length + 1;
		return length > maxLength;
	});
	if (end === -1) return lines.join('\n');
	const hidden = lines.slice(end).filter((line) => line.startsWith('- ')).length;
	return [...lines.slice(0, end), hidden > 0 ? `…and ${hidden} more defects` : '…'].join('\n');
}

/**
 * Group each failed test with its retests. A test is a retest if the previous one was failed up to 30 days before.
 * @param {Array} motTests motTests from MOT API
 * @returns {Array} groups of tests, both newest first
 */
function groupRetests(motTests) {
	const groups = [];
	for (const test of sortTests(motTests)) {
		const next = groups[groups.length - 1];
		const days = next && (new Date(next[next.length - 1].completedDate) - new Date(test.completedDate)) / MS_PER_DAY;
		if (next && isFailedTest(test) && days <= RETEST_DAYS) next.push(test);
		else groups.push([test]);
	}
	return groups;
}

/**
 * Add years or months to a date
 * @param {string|Date} date date to add to
 * @param {{ years?: number, months?: number }} amount what to add
 * @returns {Date} new date
 */
function addTime(date, { years = 0, months = 0 }) {
	const result = new Date(date);
	result.setUTCMonth(result.getUTCMonth() + months + years * 12);
	return result;
}

/**
 * MOTs due from 30 March to 31 July 2020 were extended by 6 months
 * @param {Date} dueDate date the MOT was due
 * @returns {Date} date it was due after any extension
 */
function extendForPandemic(dueDate) {
	const isExtended = dueDate >= new Date('2020-03-30') && dueDate < new Date('2020-08-01');
	return isExtended ? addTime(dueDate, { months: 6 }) : dueDate;
}

/**
 * Find times without a valid MOT, from one expiring until the next pass
 * @param {Array} motTests motTests from MOT API
 * @param {Object} options
 * @param {string} options.registrationDate date of first registration, if known
 * @param {boolean} options.checkFirstMot whether the first MOT was due 3 years after registration
 * @returns {Map} days without an MOT, keyed by the test that ended the gap
 */
function findGaps(motTests, { registrationDate, checkFirstMot = false } = {}) {
	const gaps = new Map();
	const exemptFrom = registrationDate ? addTime(registrationDate, { years: EXEMPT_YEARS }) : null;
	let validUntil = null;

	if (registrationDate && checkFirstMot) {
		const firstDue = addTime(registrationDate, { years: FIRST_MOT_YEARS });
		if (firstDue >= new Date(RECORDS_START)) validUntil = extendForPandemic(firstDue);
	}

	for (const test of sortTests(motTests).reverse()) {
		if (isFailedTest(test)) continue;

		const isExempt = exemptFrom && validUntil >= exemptFrom;
		const days = validUntil ? Math.floor((new Date(test.completedDate) - validUntil) / MS_PER_DAY) : 0;
		if (!isExempt && days >= MIN_GAP_DAYS) gaps.set(test, days);

		validUntil = test.expiryDate ? extendForPandemic(new Date(test.expiryDate)) : null;
	}
	return gaps;
}

/**
 * Describe a number of days in months or years
 * @param {number} days number of days, at least 30
 * @returns {string} duration
 */
function describeDuration(days) {
	const months = Math.max(1, Math.round(days / 30.44));
	if (months < 24) return months === 1 ? '1 month' : `${months} months`;
	return `${Math.round(months / 12)} years`;
}

export {
	countDefects,
	describeDuration,
	describeResult,
	findGaps,
	getDefects,
	groupRetests,
	isFailedTest,
	joinWithin,
	listAreas,
	listDefects,
	sortTests,
};
