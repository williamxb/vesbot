import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ComponentType,
	ContainerBuilder,
	MenuActionItemStyle,
	MessageFlags,
	OverflowMenuBuilder,
	StringSelectMenuBuilder,
} from 'discord.js';
import { formatReading } from '#helpers/formatting/createMileageStats.js';
import { discordDate } from '#helpers/formatting/discordDate.js';
import {
	countDefects,
	describeResult,
	getDefects,
	isFailedTest,
	listAreas,
	listDefects,
	sortTests,
} from '#helpers/mot.js';

const PAGES = { overview: 'Overview', mot: 'MOT history', mileage: 'Mileage' };
const TEST_MENU_ID = 'test';
const MAX_LISTED_TESTS = 10;
const MAX_MENU_OPTIONS = 25;
const FAILED_API_LABELS = { ves: 'tax and MOT status', mot: 'MOT history and mileage', vin: 'VIN', hpi: 'trim level' };

const capitalise = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Format a registration with a space where current-style plates have one
 * @param {string} registration sanitised registration
 * @returns {string} registration for display
 */
function formatRegistration(registration) {
	return registration.replace(/^([A-Z]{2}\d{2})([A-Z]{3})$/, '$1 $2');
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
 * Create the pages of the vehicle card
 * @param {Object} vehicle formatted vehicle details
 * @returns {{ render: Function, warnings: Array }} function that renders a page, and the warnings shown
 */
function createVehicleCard(vehicle) {
	const tests = sortTests(vehicle.motTests);
	const testsWithDefects = tests.filter((test) => countDefects(test)).slice(0, MAX_MENU_OPTIONS);
	const warnings = [createMotWarning(tests[0]), vehicle.mileageWarning, vehicle.importWarning].filter(Boolean);

	const pages = ['overview'];
	if (tests.length > 0) pages.push('mot');
	if (vehicle.lastMileage) pages.push('mileage');

	const addText = (container, lines) => {
		const content = lines.filter(Boolean).join('\n');
		if (content) container.addSeparatorComponents((s) => s).addTextDisplayComponents((text) => text.setContent(content));
	};

	const addOverview = (container) => {
		const advisories = tests[0] && !isFailedTest(tests[0]) ? getDefects(tests[0], ['ADVISORY', 'USER ENTERED']) : [];
		const advisoryText =
			advisories.length > 0
				? ` · ${countDefects({ defects: advisories })} (${listAreas(advisories, tests[0].completedDate)})`
				: '';
		const missing = vehicle.failedApis.map((api) => FAILED_API_LABELS[api]).filter(Boolean);

		addText(container, [warnings.join('\n\n')]);
		addText(container, [
			vehicle.taxStatus + (vehicle.taxCost ? ` · ${vehicle.taxCost}` : ''),
			vehicle.motStatus + advisoryText,
			vehicle.lezStatus,
		]);
		addText(container, [
			vehicle.lastMileage &&
				`**Last mileage** ${vehicle.lastMileage}${vehicle.averageMileage ? ` · ${vehicle.averageMileage}` : ''}`,
			vehicle.lastV5 && `**Last V5C** ${vehicle.lastV5}`,
			vehicle.vin && `**VIN** \`${vehicle.vin}\``,
			missing.length > 0 && `-# Couldn't load: ${missing.join(', ')}`,
		]);
	};

	const addMot = (container, selected) => {
		const test = testsWithDefects[selected];
		if (test) {
			const reading = formatReading(test);
			addText(container, [
				`**${describeResult(test)}** on ${discordDate(test.completedDate)}${reading ? ` at ${reading}` : ''}\n`,
				listDefects(test),
			]);
			return;
		}

		const failed = tests.filter(isFailedTest).length;
		addText(container, [
			failed > 0 ? `**${failed} of ${tests.length} MOT tests failed**` : '**No failed MOT tests**',
			...tests.slice(0, MAX_LISTED_TESTS).flatMap((t) => {
				const counts = countDefects(t);
				return [
					[`${isFailedTest(t) ? '❌' : '✅'} ${discordDate(t.completedDate)}`, formatReading(t)].filter(Boolean).join(' · '),
					counts && `-# ${capitalise(counts)}: ${listAreas(t.defects, t.completedDate)}`,
				];
			}),
			tests.length > MAX_LISTED_TESTS && `-# ${tests.length - MAX_LISTED_TESTS} older tests not listed`,
		]);
	};

	const addMileage = (container) => {
		addText(container, [
			`**${vehicle.lastMileage}** at the last test, ${discordDate(vehicle.lastMileageDate, 'R')}`,
			vehicle.averageMileage && capitalise(vehicle.averageMileage),
			vehicle.mileageWarning,
		]);
		if (vehicle.mileageGraphUrl) {
			container.addMediaGalleryComponents((gallery) =>
				gallery.addItems((item) =>
					item.setURL(vehicle.mileageGraphUrl).setDescription('Line chart of the mileage at each MOT test'),
				),
			);
		}
	};

	const createTestMenu = (selected) =>
		new StringSelectMenuBuilder()
			.setCustomId(TEST_MENU_ID)
			.setPlaceholder('Read the defects from one test')
			.addOptions(
				testsWithDefects.map((test, i) => ({
					label: `${new Date(test.completedDate).toLocaleDateString('en-GB', { dateStyle: 'long', timeZone: 'UTC' })}: ${describeResult(test).toLowerCase()}`,
					description: countDefects(test).slice(0, 100),
					value: String(i),
					default: i === selected,
				})),
			);

	/**
	 * Render a page of the card
	 * @param {Object} view page name, index of the selected MOT test, and whether the controls have expired
	 * @returns {Object} message payload
	 */
	const render = ({ page = 'overview', selected = null, expired = false } = {}) => {
		const container = new ContainerBuilder()
			.setAccentColor(vehicle.accentColour)
			.addTextDisplayComponents((text) =>
				text.setContent(
					`### ${vehicle.name} · ${formatRegistration(vehicle.registration)}\n${vehicle.details.filter(Boolean).join(' · ')}`,
				),
			);

		if (page === 'mot') addMot(container, selected);
		else if (page === 'mileage') addMileage(container);
		else addOverview(container);

		if (expired && pages.length > 1) {
			container.addTextDisplayComponents((text) => text.setContent('-# Run the command again to see the other pages'));
		}
		if (!expired && page === 'mot' && testsWithDefects.length > 0) {
			container.addActionRowComponents(new ActionRowBuilder().addComponents(createTestMenu(selected)));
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

	return { render, warnings, latestTestFailed: Boolean(tests[0] && isFailedTest(tests[0])) };
}

export { createVehicleCard, formatRegistration, TEST_MENU_ID };
