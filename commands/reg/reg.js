import { ApplicationIntegrationType, InteractionContextType, MessageFlags, SlashCommandBuilder } from 'discord.js';
import { fetchVehicleData } from '#helpers/apis/fetchVehicleData.js';
import { createErrorCard } from '#helpers/cards/errorCard.js';
import { createVehicleCard, DEFECTS_ID, formatRegistration } from '#helpers/cards/vehicleCard.js';
import { startCooldown } from '#helpers/cooldown.js';
import { calculateColour } from '#helpers/formatting/calculateColour.js';
import { createImportStatus } from '#helpers/formatting/createImportStatus.js';
import { createLastV5 } from '#helpers/formatting/createLastV5.js';
import { createLEZCompliance } from '#helpers/formatting/createLEZCompliance.js';
import { createMileageStats } from '#helpers/formatting/createMileageStats.js';
import { createMotStatus } from '#helpers/formatting/createMotStatus.js';
import { createPowertrain } from '#helpers/formatting/createPowertrain.js';
import { createTaxCost } from '#helpers/formatting/createTaxCost.js';
import { createTaxStatus } from '#helpers/formatting/createTaxStatus.js';
import { createVehicleYear } from '#helpers/formatting/createVehicleYear.js';
import logger from '#helpers/logger.js';
import { sanitiseInput } from '#helpers/validation/sanitiseInput.js';
import { validateRegistration } from '#helpers/validation/validateRegistration.js';

/**
 * Convert an all-capitals name to title case, leaving short names such as BMW and mixed-case names alone
 * @param {string} name make or model
 * @returns {string} name for display
 */
function titleCaseName(name) {
	return name.replace(/[A-Z]{4,}/g, (word) => word.charAt(0) + word.slice(1).toLowerCase());
}

/**
 * Describe a colour, with an emoji where one matches
 * @param {string} colour colour from DVLA VES API
 * @returns {string|null} colour for display
 */
function describeColour(colour) {
	if (!colour) return null;
	const emoji = calculateColour(colour);
	const name = colour.charAt(0) + colour.slice(1).toLowerCase();
	return emoji === colour ? name : `${emoji} ${name}`;
}

// Command handler
export default {
	data: new SlashCommandBuilder()
		.setName('reg')
		.setDescription('Check vehicle details and status')
		.addStringOption((option) =>
			option.setName('registration').setDescription('Enter vehicle registration').setRequired(true),
		)
		.setContexts(InteractionContextType.Guild, InteractionContextType.PrivateChannel, InteractionContextType.BotDM)
		.setIntegrationTypes(ApplicationIntegrationType.UserInstall, ApplicationIntegrationType.GuildInstall),

	async execute(interaction) {
		const registration = sanitiseInput(interaction.options.getString('registration'));

		if (!validateRegistration(registration)) {
			// Checked before deferring, as only the first response can choose to be private
			logger.warn(`Registration failed validation`, {
				registration,
				user: interaction.user.id,
				guildId: interaction.guildId,
			});
			return interaction.reply(
				createErrorCard("That isn't a UK registration", "Try something like AB12 CDE. Spaces don't matter."),
			);
		}

		if (!startCooldown(interaction.user.id)) {
			return interaction.reply(createErrorCard('Slow down a little', 'You can look up one vehicle every 5 seconds.'));
		}

		// acknowledge interaction
		await interaction.deferReply();

		// The deferred reply is public, so it is replaced with a private message
		const replyPrivately = async (title, advice) => {
			await interaction.deleteReply();
			return interaction.followUp(createErrorCard(title, advice));
		};

		let data, failed;
		try {
			const response = await fetchVehicleData(registration);
			data = response.data;
			failed = response.failed;
		} catch (error) {
			logger.error('Error fetching vehicle data', {
				error: error.stack,
				registration,
				user: interaction.user.id,
				guildId: interaction.guildId,
			});
			return replyPrivately(
				`Couldn't look up ${formatRegistration(registration)}`,
				'The vehicle data services are not responding. Try again in a few minutes.',
			);
		}

		if (Object.keys(data).length === 0) {
			// Registration does not exist
			logger.info(`Vehicle not found`, {
				registration,
				user: interaction.user.id,
				guildId: interaction.guildId,
			});
			return replyPrivately(
				`No vehicle found for ${formatRegistration(registration)}`,
				'Check for mix-ups such as O and 0, or I and 1.',
			);
		}

		const make = data?.ves?.make || data?.mot?.make || data?.vin?.make || data?.hpi?.make || 'Unknown make';
		const model = data?.hpi?.model || data?.mot?.model || data?.vin?.model || '';
		const trim = data?.hpi?.derivativeShort || data?.vin?.description;
		const { year } = createVehicleYear(data);
		const { powertrain } = createPowertrain(data);
		const { taxCost } = createTaxCost(data?.ves, data?.mot);
		const { lezTitle, lezStatus } = createLEZCompliance(data);
		const [lezStandard, lezResult] = lezStatus.split('\n');

		const vehicle = {
			registration,
			name: `${year}${titleCaseName(make)} ${titleCaseName(model)}`.trim(),
			details: [
				trim,
				// The trim usually includes the engine
				(!trim || powertrain === 'EV') && powertrain !== 'Unknown' && powertrain,
				describeColour(data?.ves?.colour),
			],
			vin: data?.vin?.vin,
			motTests: data?.mot?.motTests,
			registrationDate: data?.mot?.registrationDate,
			// Imports can arrive with an older registration date, and Northern Ireland allows 4 years
			checkFirstMot:
				data?.ves?.typeApproval === 'M1' &&
				!data.ves.monthOfFirstDvlaRegistration &&
				!data?.mot?.motTests?.some((test) => test.dataSource === 'DVA NI'),
			// A new car has no MOT history to load
			failedApis: failed.filter((api) => api !== 'mot' || data?.ves?.motStatus !== 'No details held by DVLA'),
			taxCost: taxCost.startsWith('£') ? taxCost : null,
			lezStatus: `${lezTitle.replace('LEZ', '**LEZ**')} ${lezResult ? `${lezResult.toLowerCase()} · ${lezStandard}` : lezStandard.toLowerCase()}`,
			...createImportStatus(data?.ves),
			...createLastV5(data?.ves),
			...createTaxStatus(data?.ves),
			...createMotStatus(data?.ves, data?.mot),
			...(await createMileageStats(data?.mot?.motTests)),
		};
		const card = createVehicleCard(vehicle);

		// Create accent colour
		let isRed = card.latestTestFailed;
		let isAmber = card.hasWarnings;
		const now = new Date();
		const in30Days = new Date();
		in30Days.setDate(now.getDate() + 30);

		if (data?.ves) {
			const ves = data.ves;
			// Tax
			if (ves?.taxStatus === 'Not Taxed for on Road Use') isRed = true;
			else if (ves?.taxStatus === 'SORN') isAmber = true;

			if (ves?.taxDueDate) {
				const taxDue = new Date(ves.taxDueDate);
				if (taxDue < now) isRed = true;
				else if (taxDue < in30Days) isAmber = true;
			}

			// MOT
			if (ves?.motStatus === 'Not valid') isRed = true;

			if (ves?.motExpiryDate) {
				const motDue = new Date(ves.motExpiryDate);
				if (motDue < now) isRed = true;
				else if (motDue < in30Days) isAmber = true;
			} else if (ves?.motStatus === 'No details held by DVLA') {
				const firstReg = data?.mot?.registrationDate || ves?.monthOfFirstRegistration;
				if (firstReg) {
					const firstMotDue = new Date(firstReg);
					firstMotDue.setFullYear(firstMotDue.getFullYear() + 3);
					if (firstMotDue < now) isRed = true;
					else if (firstMotDue < in30Days) isAmber = true;
				}
			}
		}

		if (isRed) vehicle.accentColour = 0xe53935;
		else if (isAmber) vehicle.accentColour = 0xffb300;
		else vehicle.accentColour = 0x4caf50;

		let view = { page: 'overview' };
		const message = await interaction.editReply(card.render(view));

		logger.info(`Successfully processed registration`, {
			registration,
			user: interaction.user.id,
			guildId: interaction.guildId,
			messageUrl: message.url,
		});

		// Interactive Component Collector (5-minute timeout)
		const collector = message.createMessageComponentCollector({ time: 300000 });

		collector.on('collect', async (i) => {
			// Nothing awaits this listener, so an uncaught error here would end the process
			try {
				// Ensure only the user who ran the command can use the controls
				if (i.user.id !== interaction.user.id) {
					await i.reply({
						content: 'These controls are not for you! Run the command yourself to use them.',
						flags: MessageFlags.Ephemeral,
					});
					return;
				}
				const nextView = { page: i.customId === DEFECTS_ID ? 'mot' : i.customId };
				await i.update(card.render(nextView));
				// Only after success, as the 'end' handler renders this page again
				view = nextView;
			} catch (error) {
				logger.error('Error handling component interaction', {
					error: error.stack,
					registration,
					component: i.customId,
					user: i.user.id,
				});
			}
		});

		collector.on('end', () => {
			// Remove the controls after timeout
			interaction.editReply(card.render({ ...view, expired: true })).catch(() => {});
		});

		return message;
	},
};
