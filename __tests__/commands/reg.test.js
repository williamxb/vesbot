import { EventEmitter } from 'node:events';
import { jest } from '@jest/globals';

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };
jest.unstable_mockModule('#helpers/logger.js', () => ({ default: logger }));
jest.unstable_mockModule('#helpers/apis/fetchVehicleData.js', () => ({
	fetchVehicleData: async () => ({ data: { ves: { make: 'FORD', fuelType: 'PETROL' } }, failed: '\n' }),
}));

const { default: reg } = await import('../../commands/reg/reg.js');

async function runCommand() {
	const collector = new EventEmitter();
	const interaction = {
		user: { id: 'owner' },
		guildId: 'guild',
		options: { getString: () => 'AB12CDE' },
		deferReply: jest.fn(async () => {}),
		editReply: jest.fn(async () => ({ url: 'url', createMessageComponentCollector: () => collector })),
	};
	await reg.execute(interaction);
	// The command's own listener, called directly so that a rejection fails the test
	const [onCollect] = collector.listeners('collect');
	return { collector, interaction, onCollect };
}

describe('reg buttons', () => {
	const expired = async () => {
		throw new Error('Unknown interaction');
	};

	beforeEach(() => logger.error.mockClear());

	test('should log a failed page update instead of rejecting', async () => {
		const { onCollect } = await runCommand();
		await expect(
			onCollect({ user: { id: 'owner' }, customId: 'details', update: expired }),
		).resolves.toBeUndefined();
		expect(logger.error).toHaveBeenCalledTimes(1);
	});

	test('should log a failed reply to another user instead of rejecting', async () => {
		const { onCollect } = await runCommand();
		await expect(onCollect({ user: { id: 'other' }, customId: 'details', reply: expired })).resolves.toBeUndefined();
		expect(logger.error).toHaveBeenCalledTimes(1);
	});

	test('should keep the last page that was shown when an update fails', async () => {
		const { collector, interaction, onCollect } = await runCommand();
		await onCollect({ user: { id: 'owner' }, customId: 'details', update: expired });
		collector.emit('end');
		const fields = interaction.editReply.mock.lastCall[0].embeds[0].data.fields.map((field) => field.name);
		expect(fields).not.toContain('VIN');
	});
});
