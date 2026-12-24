import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	CollapsibleBuilder,
	ComponentType,
	ContainerBuilder,
	MenuActionItemStyle,
	MessageFlags,
	OverflowMenuBuilder,
} from 'discord.js';
import { formatReading } from '#helpers/formatting/createMileageStats.js';
import { discordDate } from '#helpers/formatting/discordDate.js';
import {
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
} from '#helpers/mot.js';

const PAGES = { overview: 'Overview', mot: 'MOT history', mileage: 'Mileage' };
// Opens the MOT history page, but needs an ID of its own as the page button is in the same message
const DEFECTS_ID = 'defects';
// Discord allows 10 items in a collapsible, and 4,000 characters of text in a message
const MAX_LISTED_MOTS = 10;
const MAX_DEFECT_TEXT = 2800;
const MIN_DEFECT_TEXT = 100;
const MAX_LISTED_READINGS = 10;
const FAILED_API_LABELS = { ves: 'tax and MOT status', mot: 'MOT history and mileage', vin: 'VIN', hpi: 'trim level' };

const capitalise = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Format a registration with a space where current, prefix, suffix and Northern Irish plates have one
 * @param {string} registration sanitised registration
 * @returns {string} registration for display
 */
function formatRegistration(registration) {
	return registration
		.replace(/^([A-Z]{2}\d{2}|[A-Z]\d{1,3})([A-Z]{3})$/, '$1 $2')
		.replace(/^([A-Z]{1,3})(\d{1,4}|\d{1,3}[A-Z])$/, '$1 $2');
}

/**
 * Format a date for a label, where Discord timestamps do not work
 * @param {string} date date of a test
 * @returns {string} short date
 */
function formatShortDate(date) {
	return new Date(date).toLocaleDateString('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
}

/**
 * Create the expanding list of MOTs
 * @param {Array} groups tests grouped with their retests
 * @param {Map} gaps days without an MOT, keyed by the test that ended the gap
 * @returns {CollapsibleBuilder} list
 */
function createMotList(groups, gaps) {
	let remaining = MAX_DEFECT_TEXT;

	const items = groups.map((group, i) => {
		const latest = group[0];
		const first = group[group.length - 1];
		const isRetested = group.length > 1;

		let result = describeResult(latest);
		if (isRetested) result = isFailedTest(latest) ? `Failed ${group.length} times` : 'Passed on retest';

		const gap = group.map((test) => gaps.get(test)).find(Boolean);
		const counts = countDefects(isRetested ? first : latest) || 'no defects';
		const description = [
			gap && `⚠️ No MOT for ${describeDuration(gap)} before this pass`,
			isRetested ? `First failed on ${formatShortDate(first.completedDate)}: ${counts}` : capitalise(counts),
		];

		const lines = group.flatMap((test, j) => {
			if (!isRetested) return listDefects(test);
			const reading = formatReading(test);
			const heading = `**${describeResult(test)}** on ${discordDate(test.completedDate)}${reading ? ` at ${reading}` : ''}`;
			return [...(j > 0 ? [''] : []), heading, ...listDefects(test)];
		});
		// Leave room for the older MOTs
		const content = joinWithin(lines, remaining - (groups.length - 1 - i) * MIN_DEFECT_TEXT);
		remaining -= content.length;

		return {
			label: [
				`${isFailedTest(latest) ? '❌' : '✅'} ${formatShortDate(latest.completedDate)}`,
				result,
				formatReading(latest),
			]
				.filter(Boolean)
				.join(' · '),
			description: description.filter(Boolean).join(' · ').slice(0, 100),
			expanded: i === 0 && isFailedTest(latest),
			components: [{ type: ComponentType.TextDisplay, content }],
		};
	});

	return new CollapsibleBuilder({ items });
}

/**
 * Create the menu of GOV.UK links. Links need no response from the bot, so they never expire.
 * @param {string} registration sanitised registration
 * @returns {OverflowMenuBuilder} menu
 */
function createLinkMenu(registration) {
	return new OverflowMenuBuilder({
		groups: [
			{
				label: 'Open on GOV.UK',
				components: [
					{
						type: ComponentType.MenuActionItem,
						style: MenuActionItemStyle.Link,
						label: 'MOT history',
						url: `https://www.check-mot.service.gov.uk/results?registration=${registration}`,
					},
					{
						type: ComponentType.MenuActionItem,
						style: MenuActionItemStyle.Link,
						label: 'Tax and MOT status',
						// DVLA has no link to a single vehicle, only to its search page
						description: `You'll need to enter ${formatRegistration(registration)}`,
						url: 'https://vehicleenquiry.service.gov.uk/?locale=en',
					},
				],
			},
		],
	});
}

/**
 * Create the warning for a failed latest MOT
 * @param {Object} test latest MOT test
 * @returns {string|null} warning, or null if the test was passed
 */
function createMotWarning(test) {
	if (!test || !isFailedTest(test)) return null;
	const defects = getDefects(test, ['DANGEROUS', 'MAJOR', 'FAIL']);
	const heading = `**⛔ Failed its latest MOT** on ${discordDate(test.completedDate)}`;
	if (defects.length === 0) return heading;
	return `${heading}\n${capitalise(countDefects({ defects }))}: ${listAreas(defects, test.completedDate)}`;
}

/**
 * List recent mileage readings, for when there is no chart
 * @param {Array} readings readings sorted newest to oldest
 * @returns {string} notice and list
 */
function createReadingList(readings) {
	const lines = readings
		.slice(0, MAX_LISTED_READINGS)
		.map(({ date, recordedText, failed, dropped, odd, likelyUnit }) =>
			[
				`- ${formatShortDate(date)}`,
				recordedText,
				likelyUnit && `probably ${likelyUnit}`,
				failed && '❌ Failed test',
				dropped && '⚠️ Mileage dropped',
				odd && '⚠️ Probably a typing error',
			]
				.filter(Boolean)
				.join(' · '),
		);
	const older = readings.length - lines.length;
	if (older > 0) lines.push(`-# ${older} older ${older === 1 ? 'reading' : 'readings'} not listed`);
	return ['**Recent readings**', "-# The mileage chart isn't available right now", ...lines].join('\n');
}

/**
 * Create the pages of the vehicle card
 * @param {Object} vehicle formatted vehicle details
 * @returns {{ render: Function, hasWarnings: boolean, latestTestFailed: boolean }} function that renders a page, and what it warns about
 */
function createVehicleCard(vehicle) {
	const tests = sortTests(vehicle.motTests);
	const motWarning = createMotWarning(tests[0]);
	const otherWarnings = [vehicle.exportWarning, vehicle.mileageWarning, vehicle.importWarning].filter(Boolean);

	const pages = ['overview'];
	if (tests.length > 0) pages.push('mot');
	if (vehicle.lastMileage) pages.push('mileage');

	const milesText = vehicle.lastMileageInMiles ? ` (${vehicle.lastMileageInMiles})` : '';

	const addText = (container, lines) => {
		const content = lines.filter(Boolean).join('\n');
		if (content)
			container.addSeparatorComponents((s) => s).addTextDisplayComponents((text) => text.setContent(content));
	};

	const addOverview = (container, expired) => {
		const advisories = tests[0] && !isFailedTest(tests[0]) ? getDefects(tests[0], ['ADVISORY', 'USER ENTERED']) : [];
		const advisoryText =
			advisories.length > 0
				? ` · ${countDefects({ defects: advisories })} (${listAreas(advisories, tests[0].completedDate)})`
				: '';
		const missing = vehicle.failedApis.map((api) => FAILED_API_LABELS[api]).filter(Boolean);

		if (motWarning && !expired) {
			container
				.addSeparatorComponents((s) => s)
				.addSectionComponents((section) =>
					section
						.addTextDisplayComponents((text) => text.setContent(motWarning))
						.setButtonAccessory((button) =>
							button.setCustomId(DEFECTS_ID).setLabel('See defects').setStyle(ButtonStyle.Secondary),
						),
				);
			if (otherWarnings.length > 0) {
				container.addTextDisplayComponents((text) => text.setContent(otherWarnings.join('\n\n')));
			}
		} else {
			addText(container, [[motWarning, ...otherWarnings].filter(Boolean).join('\n\n')]);
		}
		addText(container, [
			vehicle.taxStatus + (vehicle.taxCost ? ` · ${vehicle.taxCost}` : ''),
			vehicle.motStatus + advisoryText,
			vehicle.lezStatus,
		]);
		addText(container, [
			vehicle.lastMileage &&
				`**Last mileage** ${vehicle.lastMileage}${milesText}${vehicle.averageMileage ? ` · ${vehicle.averageMileage}` : ''}`,
			vehicle.lastV5 && `**Last V5C** ${vehicle.lastV5}`,
			vehicle.otherPlate && `**DVSA lists it as** ${formatRegistration(vehicle.otherPlate)}`,
			vehicle.vin && `**VIN** \`${vehicle.vin}\``,
			missing.length > 0 && `-# Couldn't load: ${missing.join(', ')}`,
		]);
	};

	const addMot = (container) => {
		const groups = groupRetests(tests);
		const failed = groups.filter((group) => isFailedTest(group[group.length - 1])).length;
		const gaps = findGaps(tests, vehicle);
		const longestGap = describeDuration(Math.max(...gaps.values()));

		addText(container, [
			failed > 0 ? `**${failed} of ${groups.length} MOTs failed on the first try**` : '**No failed MOTs**',
			gaps.size === 1 && `⚠️ ${longestGap} without a valid MOT on record. It may have been off the road.`,
			gaps.size > 1 &&
				`⚠️ ${gaps.size} gaps without a valid MOT on record, the longest ${longestGap}. It may have been off the road.`,
		]);
		container.addCollapsibleComponents(createMotList(groups.slice(0, MAX_LISTED_MOTS), gaps));
		if (groups.length > MAX_LISTED_MOTS) {
			container.addTextDisplayComponents((text) =>
				text.setContent(`-# ${groups.length - MAX_LISTED_MOTS} older MOTs not listed. See MOT history in the ⋯ menu.`),
			);
		}
	};

	const addMileage = (container, chartUrl) => {
		addText(container, [
			`**${vehicle.lastMileage}**${milesText} at the last test, ${discordDate(vehicle.lastMileageDate, 'R')}`,
			vehicle.averageMileage && capitalise(vehicle.averageMileage),
			vehicle.mileageWarning,
			vehicle.mileageNote,
		]);
		if (chartUrl) {
			container.addMediaGalleryComponents((gallery) =>
				gallery.addItems((item) => item.setURL(chartUrl).setDescription('Line chart of the mileage at each MOT test')),
			);
		} else {
			addText(container, [createReadingList(vehicle.mileageReadings)]);
		}
	};

	/**
	 * Render a page of the card
	 * @param {Object} view page name, whether the controls have expired, and the chart for the mileage page
	 * @returns {Object} message payload
	 */
	const render = ({ page = 'overview', expired = false, chartUrl = null } = {}) => {
		const container = new ContainerBuilder()
			.setAccentColor(vehicle.accentColour)
			.addTextDisplayComponents((text) =>
				text.setContent(
					`### ${vehicle.name} · ${formatRegistration(vehicle.registration)}\n${vehicle.details.filter(Boolean).join(' · ')}`,
				),
			);

		if (page === 'mot') addMot(container);
		else if (page === 'mileage') addMileage(container, chartUrl);
		else addOverview(container, expired);

		if (expired && pages.length > 1) {
			container.addTextDisplayComponents((text) => text.setContent('-# Run the command again to see the other pages'));
		}

		const controls = new ActionRowBuilder();
		if (!expired && pages.length > 1) {
			controls.addComponents(
				pages.map((id) =>
					new ButtonBuilder()
						.setCustomId(id)
						.setLabel(PAGES[id])
						.setStyle(id === page ? ButtonStyle.Primary : ButtonStyle.Secondary),
				),
			);
		}
		container.addActionRowComponents(controls.addComponents(createLinkMenu(vehicle.registration)));

		return { components: [container], flags: MessageFlags.IsComponentsV2 };
	};

	return {
		render,
		hasWarnings: Boolean(motWarning) || otherWarnings.length > 0,
		latestTestFailed: Boolean(motWarning),
	};
}

export { createVehicleCard, DEFECTS_ID, formatRegistration };
