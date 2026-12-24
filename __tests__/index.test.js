import { jest } from '@jest/globals';
import { Client, Events, MessageFlags } from 'discord.js';

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };
jest.unstable_mockModule('#helpers/logger.js', () => ({ default: logger }));
jest.unstable_mockModule('#helpers/config.js', () => ({
	default: { discord: { token: 'token' }, apis: { ves: {}, mot: {}, vin: {} }, cache: {}, notifications: {} },
}));

const login = jest.spyOn(Client.prototype, 'login').mockResolvedValue('token');
await import('../index.js');
const client = login.mock.contexts[0];

describe('index', () => {
	beforeEach(() => logger.error.mockClear());
	afterAll(() => client.destroy());

	test('should survive an expired interaction when the error reply fails too', async () => {
		const expired = jest.fn(async () => {
			throw new Error('Unknown interaction');
		});
		const interaction = {
			client,
			commandName: 'reg',
			user: { id: 'user' },
			options: { getString: () => 'AB12CDE' },
			isChatInputCommand: () => true,
			deferReply: expired,
			reply: expired,
		};
		// Called directly so that a rejection fails the test
		const [onInteraction] = client.listeners(Events.InteractionCreate);
		await expect(onInteraction(interaction)).resolves.toBeUndefined();
		expect(expired).toHaveBeenCalledTimes(2);
		expect(logger.error).toHaveBeenLastCalledWith('Failed to send error reply', expect.any(Object));
	});

	test('should replace a public deferred reply with a private error that hides the details', async () => {
		const interaction = {
			client,
			commandName: 'broken',
			user: { id: 'user' },
			deferred: true,
			replied: false,
			isChatInputCommand: () => true,
			deleteReply: jest.fn(async () => {}),
			followUp: jest.fn(async () => {}),
		};
		client.commands.set('broken', {
			execute: async () => {
				throw new Error('secret detail');
			},
		});
		const [onInteraction] = client.listeners(Events.InteractionCreate);
		await onInteraction(interaction);
		const [payload] = interaction.followUp.mock.lastCall;
		expect(interaction.deleteReply).toHaveBeenCalledTimes(1);
		expect(payload.flags & MessageFlags.Ephemeral).toBeTruthy();
		expect(JSON.stringify(payload)).not.toContain('secret detail');
	});

	describe('when connected', () => {
		const [onReady] = client.listeners(Events.ClientReady);
		const connect = (set) => onReady({ user: { tag: 'vesbot#1' }, application: { commands: { set } } });

		beforeEach(() => jest.useFakeTimers());
		afterEach(() => {
			jest.clearAllTimers();
			jest.useRealTimers();
		});

		test('should register its commands with Discord', async () => {
			client.commands.delete('broken');
			const set = jest.fn(async (commands) => new Map(commands.map((command) => [command.name, command])));
			await connect(set);
			expect(set).toHaveBeenCalledTimes(1);
			expect(set.mock.lastCall[0]).toEqual([client.commands.get('reg').data.toJSON()]);
			expect(logger.error).not.toHaveBeenCalled();
		});

		test('should keep running when registering fails', async () => {
			const set = jest.fn().mockRejectedValue(new Error('Discord is down'));
			await expect(connect(set)).resolves.toBeUndefined();
			expect(logger.error).toHaveBeenCalledWith('Failed to register commands', expect.any(Object));
		});
	});

	test.each(['SIGTERM', 'SIGINT'])('should disconnect and exit on %s', async (signal) => {
		const destroy = jest.spyOn(client, 'destroy').mockResolvedValue();
		const exited = new Promise((resolve) => {
			jest.spyOn(process, 'exit').mockImplementation(resolve);
		});
		// The bot's listener was added last
		process.listeners(signal).at(-1)(signal);
		expect(await exited).toBe(0);
		expect(destroy).toHaveBeenCalledTimes(1);
		jest.restoreAllMocks();
	});

	test('should log client errors instead of throwing', () => {
		expect(() => client.emit(Events.Error, new Error('socket'))).not.toThrow();
		expect(logger.error).toHaveBeenCalledTimes(1);
	});
});
