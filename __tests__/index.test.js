import { jest } from '@jest/globals';
import { Client, Events } from 'discord.js';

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

	test('should log client errors instead of throwing', () => {
		expect(() => client.emit(Events.Error, new Error('socket'))).not.toThrow();
		expect(logger.error).toHaveBeenCalledTimes(1);
	});
});
