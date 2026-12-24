import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
// Require the necessary discord.js classes
import { Client, Collection, Events, GatewayIntentBits } from 'discord.js';
import { closeCache } from '#helpers/apis/fetchVehicleData.js';
import { createErrorCard } from '#helpers/cards/errorCard.js';
import config from '#helpers/config.js';
import logger from '#helpers/logger.js';

const token = config.discord.token;

// Create a new client instance
const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.commands = new Collection();
const foldersPath = path.join(import.meta.dirname, 'commands');
const commandFolders = fs
	.readdirSync(foldersPath, { withFileTypes: true })
	.filter((dirent) => dirent.isDirectory())
	.map((dirent) => dirent.name);

for (const folder of commandFolders) {
	const commandsPath = path.join(foldersPath, folder);
	const commandFiles = fs.readdirSync(commandsPath).filter((file) => file.endsWith('.js'));
	for (const file of commandFiles) {
		const filePath = path.join(commandsPath, file);

		// Use dynamic import for ESM
		const fileUrl = pathToFileURL(filePath).href;
		const commandModule = await import(fileUrl);
		const command = commandModule.default || commandModule;

		// Set a new item in the Collection with the key as the command name and the value as the exported module
		if ('data' in command && 'execute' in command) {
			client.commands.set(command.data.name, command);
		} else {
			logger.warn(`The command at ${filePath} is missing a required 'data' or 'execute' property.`, { file: filePath });
		}
	}
}

client.on(Events.InteractionCreate, async (interaction) => {
	if (!interaction.isChatInputCommand()) return;

	const command = interaction.client.commands.get(interaction.commandName);

	if (!command) {
		logger.error(`No command matching ${interaction.commandName}`, {
			command: interaction.commandName,
			user: interaction.user.id,
		});
		return;
	}

	try {
		await command.execute(interaction);
	} catch (error) {
		logger.error(error.message || 'Error executing command', {
			error: error.stack,
			command: interaction.commandName,
			user: interaction.user.id,
		});
		// The interaction may have expired, so reporting the error can fail too
		try {
			const errorCard = createErrorCard('Something went wrong', 'Try again in a few minutes.');
			if (interaction.replied || interaction.deferred) {
				// A deferred reply is public, so remove it to show the error privately
				if (!interaction.replied) await interaction.deleteReply();
				await interaction.followUp(errorCard);
			} else {
				await interaction.reply(errorCard);
			}
		} catch (replyError) {
			logger.error('Failed to send error reply', {
				error: replyError.stack,
				command: interaction.commandName,
				user: interaction.user.id,
			});
		}
	}
});

// Without a listener, an 'error' event is thrown and ends the process
client.on(Events.Error, (error) => {
	logger.error('Discord client error', { error: error.stack });
});

// When the client is ready, run this code (only once).
client.once(Events.ClientReady, async (readyClient) => {
	logger.info(`Ready! Logged in as ${readyClient.user.tag}`, { user: readyClient.user.tag });

	// Log Discord Gateway Heartbeat every 10 minutes
	setInterval(() => {
		if (client.ws.ping !== -1) {
			logger.info('Discord Gateway Heartbeat', { gatewayPingMs: client.ws.ping });
		}
	}, 600000);

	// Replaces the app's whole command list, so Discord always matches this version of the bot
	try {
		const registered = await readyClient.application.commands.set(
			client.commands.map((command) => command.data.toJSON()),
		);
		logger.info(`Registered ${registered.size} commands`, { count: registered.size });
	} catch (error) {
		// Commands registered by an earlier start still work
		logger.error('Failed to register commands', { error: error.stack });
	}
});

// Docker stops the bot with SIGTERM, which Node ignores by default when it is the container's main process
const shutdown = async (signal) => {
	logger.info(`Received ${signal}, shutting down`);
	try {
		await client.destroy();
		await closeCache();
	} catch (error) {
		logger.error('Error shutting down', { error: error.stack });
	}
	process.exit(0);
};
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);

// Log in to Discord with your client's token
client.login(token);
