import { ContainerBuilder, MessageFlags } from 'discord.js';

/**
 * Create an error message that only the person who ran the command can see
 * @param {string} title what happened
 * @param {string} advice what to do next
 * @returns {Object} message payload
 */
function createErrorCard(title, advice) {
	const container = new ContainerBuilder()
		.setAccentColor(0xffb300)
		.addTextDisplayComponents((text) => text.setContent(`### ${title}\n${advice}`));
	return { components: [container], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral };
}

export { createErrorCard };
