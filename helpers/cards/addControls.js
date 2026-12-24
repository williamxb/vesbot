import { MessageFlags } from 'discord.js';
import { createChartUrl } from '#helpers/apis/quickChart.js';
import { DEFECTS_ID } from '#helpers/cards/vehicleCard.js';
import logger from '#helpers/logger.js';

const CONTROLS_TIMEOUT_MS = 300000;

/**
 * Make the buttons of a vehicle card switch pages, until they expire
 * @param {Object} options
 * @param {Message} options.message message that shows the card
 * @param {ChatInputCommandInteraction} options.interaction command that the message replies to
 * @param {Object} options.card card from createVehicleCard
 * @param {Object} options.vehicle formatted vehicle details
 */
function addControls({ message, interaction, card, vehicle }) {
	const collector = message.createMessageComponentCollector({ time: CONTROLS_TIMEOUT_MS });
	let view = { page: 'overview' };
	let latestClick = null;
	let chartRequest = null;

	const showPage = async (i) => {
		const page = i.customId === DEFECTS_ID ? 'mot' : i.customId;
		latestClick = i;

		if (page === 'mileage' && vehicle.mileageChart) {
			// The chart can take longer than the 3 seconds Discord allows for a response
			await i.deferUpdate();
			chartRequest ??= createChartUrl(vehicle.mileageChart);
			const chartUrl = await chartRequest;
			// Try again the next time the page is opened
			if (!chartUrl) chartRequest = null;
			const nextView = { page, chartUrl };
			// Another page was opened while the chart was loading
			if (latestClick !== i) return;
			await i.editReply(card.render(nextView));
			view = nextView;
			return;
		}

		const nextView = { page };
		await i.update(card.render(nextView));
		// Only after success, as the 'end' handler renders this page again
		view = nextView;
	};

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
			await showPage(i);
		} catch (error) {
			logger.error('Error handling component interaction', {
				error: error.stack,
				registration: vehicle.registration,
				component: i.customId,
				user: i.user.id,
			});
		}
	});

	collector.on('end', () => {
		// Remove the controls after timeout
		interaction.editReply(card.render({ ...view, expired: true })).catch(() => {});
	});
}

export { addControls };
