import { EmbedBuilder } from 'discord.js';
import config from '#helpers/config.js';
import logger from '#helpers/logger.js';
import { requestTimeout } from '#helpers/requestTimeout.js';

/**
 * Notification functionality - sends Discord webhook to predefined endpoint.
 * @param {string} severity Severity of issue
 * @param {string} message Error message
 */
function notify(severity, message) {
	logger.info(`Sending Discord webhook notification`, { severity, webhookMessage: message });
	if (!config.notifications.enabled) return;
	const notificationUrl = config.notifications.webhookUrl;
	let colour = '';
	switch (severity) {
		case 'critical':
			colour = 0xff0000;
			break;
		case 'warning':
			colour = 0xffa500;
			break;
		case 'info':
			colour = 0x0000ff;
			break;
		default:
			colour = 0x0000ff;
	}

	const embed = new EmbedBuilder()
		.setColor(colour)
		.setFooter({
			text: 'vesbot',
		})
		.setTimestamp(new Date())
		.setFields({
			name: severity,
			value: message || 'No message provided',
			inline: false,
		});

	fetch(notificationUrl, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({
			content: null,
			embeds: [embed],
		}),
		signal: requestTimeout(),
	})
		.then((response) => {
			if (!response.ok) logger.error('Notification was rejected', { status: response.status });
		})
		.catch((error) => {
			logger.error('Error sending notification', { error: error.stack });
		});
}

export { notify };
