import { ApplicationIntegrationType, InteractionContextType, SlashCommandBuilder } from 'discord.js';
import { fetchVehicleData } from '#helpers/apis/fetchVehicleData.js';
import { addControls } from '#helpers/cards/addControls.js';
import { createVehicle } from '#helpers/cards/createVehicle.js';
import { createErrorCard } from '#helpers/cards/errorCard.js';
import { createVehicleCard, formatRegistration } from '#helpers/cards/vehicleCard.js';
import { startCooldown } from '#helpers/cooldown.js';
import { getAccentColour } from '#helpers/formatting/getAccentColour.js';
import logger from '#helpers/logger.js';
import { sanitiseInput } from '#helpers/validation/sanitiseInput.js';
import { validateRegistration } from '#helpers/validation/validateRegistration.js';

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

		const vehicle = createVehicle(registration, data, failed);
		const card = createVehicleCard(vehicle);
		vehicle.accentColour = getAccentColour(data, card);

		const message = await interaction.editReply(card.render());

		logger.info(`Successfully processed registration`, {
			registration,
			user: interaction.user.id,
			guildId: interaction.guildId,
			messageUrl: message.url,
		});

		addControls({ message, interaction, card, vehicle });

		return message;
	},
};
