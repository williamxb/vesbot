import { EventEmitter } from 'node:events';
import { jest } from '@jest/globals';
import { ComponentType, MessageFlags } from 'discord.js';

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };
const fetchVehicleData = jest.fn();
jest.unstable_mockModule('#helpers/logger.js', () => ({ default: logger }));
jest.unstable_mockModule('#helpers/apis/fetchVehicleData.js', () => ({ fetchVehicleData }));

const { default: reg } = await import('../../commands/reg/reg.js');

const vehicle = {
	ves: { make: 'FORD', fuelType: 'PETROL', colour: 'GREY', yearOfManufacture: 2008, dateOfLastV5CIssued: '2024-08-21' },
	hpi: { model: 'Mondeo', derivativeShort: '2.0 Titanium 5dr' },
	mot: {
		motTests: [
			{
				completedDate: '2024-12-03T10:00:00Z',
				odometerValue: '98410',
				odometerUnit: 'MI',
				testResult: 'FAILED',
				defects: [
					{ type: 'DANGEROUS', text: 'Offside Front Brake pad(s) less than 1.5 mm thick (1.1.13 (a) (ii))' },
					{ type: 'ADVISORY', text: 'Oil leak, but not excessive (8.4.1 (a) (i))' },
				],
			},
			{ completedDate: '2023-12-01T10:00:00Z', odometerValue: '91200', odometerUnit: 'MI', testResult: 'PASSED', defects: [] },
		],
	},
};

async function runCommand(registration = 'AB08XYZ') {
	const collector = new EventEmitter();
	const interaction = {
		user: { id: 'owner' },
		guildId: 'guild',
		options: { getString: () => registration },
		deferReply: jest.fn(async () => {}),
		deleteReply: jest.fn(async () => {}),
		reply: jest.fn(async () => {}),
		followUp: jest.fn(async () => {}),
		editReply: jest.fn(async () => ({ url: 'url', createMessageComponentCollector: () => collector })),
	};
	await reg.execute(interaction);
	// The command's own listener, called directly so that a rejection fails the test
	const [onCollect] = collector.listeners('collect');
	return { collector, interaction, onCollect };
}

const getComponents = (payload) => payload.components[0].toJSON().components;
const getText = (payload) =>
	getComponents(payload)
		.map((component) => component.content)
		.filter(Boolean)
		.join('\n');
const getRowItems = (payload) => getComponents(payload).flatMap((component) => component.components || []);
const getControls = (payload) => getRowItems(payload).filter((item) => item.type !== ComponentType.OverflowMenu);
const getLinks = (payload) =>
	getRowItems(payload)
		.filter((item) => item.type === ComponentType.OverflowMenu)
		.flatMap((menu) => menu.groups.flatMap((group) => group.components.map(({ url }) => url)));

beforeEach(() => {
	jest.clearAllMocks();
	global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ success: true, url: 'https://chart.test/1' }) }));
	fetchVehicleData.mockResolvedValue({ data: vehicle, failed: ['vin'] });
});

describe('reg pages', () => {
	test('should lead the overview with warnings', async () => {
		const { interaction } = await runCommand();
		const payload = interaction.editReply.mock.lastCall[0];
		const text = getText(payload);
		expect(payload.flags).toBe(MessageFlags.IsComponentsV2);
		expect(text).toContain('### 2008 Ford Mondeo · AB08 XYZ\n2.0 Titanium 5dr · Grey');
		expect(text).toContain('1 dangerous: brakes');
		expect(text.indexOf('Failed its latest MOT')).toBeLessThan(text.indexOf('**Tax**'));
		expect(text).toContain('**Last mileage** 98,410 mi');
		expect(text).toContain("Couldn't load: VIN");
		expect(getControls(payload).map(({ label }) => label)).toStrictEqual(['Overview', 'MOT history', 'Mileage']);
	});

	test('should show the defects of the test picked in the menu', async () => {
		const { onCollect } = await runCommand();
		const update = jest.fn(async () => {});
		await onCollect({ user: { id: 'owner' }, customId: 'mot', update });
		expect(getText(update.mock.lastCall[0])).toContain('1 of 2 MOT tests failed');
		await onCollect({ user: { id: 'owner' }, customId: 'test', values: ['0'], update });
		expect(getText(update.mock.lastCall[0])).toContain('- Offside Front Brake pad(s) less than 1.5 mm thick\n');
		expect(logger.error).not.toHaveBeenCalled();
	});

	test('should link to GOV.UK, even after the buttons expire', async () => {
		const links = [
			'https://www.check-mot.service.gov.uk/results?registration=AB08XYZ',
			'https://vehicleenquiry.service.gov.uk/?locale=en',
		];
		const { collector, interaction } = await runCommand();
		expect(getLinks(interaction.editReply.mock.lastCall[0])).toStrictEqual(links);
		collector.emit('end');
		expect(getLinks(interaction.editReply.mock.lastCall[0])).toStrictEqual(links);
	});

	test('should show the chart on the mileage page', async () => {
		const { onCollect } = await runCommand();
		const update = jest.fn(async () => {});
		await onCollect({ user: { id: 'owner' }, customId: 'mileage', update });
		const gallery = getComponents(update.mock.lastCall[0]).find((component) => component.items);
		expect(gallery.items[0].media.url).toBe('https://chart.test/1');
	});

	test('should have no buttons when there is only one page', async () => {
		fetchVehicleData.mockResolvedValue({ data: { ves: { make: 'FORD' } }, failed: ['mot'] });
		const { collector, interaction } = await runCommand();
		expect(getControls(interaction.editReply.mock.lastCall[0])).toStrictEqual([]);
		collector.emit('end');
		expect(getText(interaction.editReply.mock.lastCall[0])).not.toContain('Run the command again');
	});

	test('should stay within the Discord limits for a long history', async () => {
		const defects = Array.from({ length: 80 }, (_, i) => ({ type: 'MAJOR', text: `${'x'.repeat(90)} (${i % 10}.1.1 (a))` }));
		const motTests = Array.from({ length: 40 }, (_, i) => ({ ...vehicle.mot.motTests[0], completedDate: `${2024 - i}-01-01`, defects }));
		fetchVehicleData.mockResolvedValue({ data: { ...vehicle, mot: { motTests } }, failed: [] });
		const { onCollect } = await runCommand();
		const update = jest.fn(async () => {});
		await onCollect({ user: { id: 'owner' }, customId: 'mot', update });
		expect(getText(update.mock.lastCall[0]).length).toBeLessThan(4000);
		await onCollect({ user: { id: 'owner' }, customId: 'test', values: ['24'], update });
		expect(getText(update.mock.lastCall[0]).length).toBeLessThan(4000);
		expect(logger.error).not.toHaveBeenCalled();
	});
});

describe('reg errors', () => {
	const PRIVATE = MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral;

	test('should reject an invalid registration privately, without a lookup', async () => {
		const { interaction } = await runCommand('NOTAREG99');
		expect(interaction.reply.mock.lastCall[0].flags).toBe(PRIVATE);
		expect(interaction.deferReply).not.toHaveBeenCalled();
		expect(fetchVehicleData).not.toHaveBeenCalled();
	});

	test('should replace the public reply with a private one when no vehicle is found', async () => {
		fetchVehicleData.mockResolvedValue({ data: {}, failed: ['ves'] });
		const { interaction } = await runCommand();
		expect(interaction.deleteReply).toHaveBeenCalledTimes(1);
		expect(interaction.followUp.mock.lastCall[0].flags).toBe(PRIVATE);
		expect(getText(interaction.followUp.mock.lastCall[0])).toContain('No vehicle found for AB08 XYZ');
	});

	test('should describe an outage privately', async () => {
		fetchVehicleData.mockRejectedValue(new Error('All APIs failed'));
		const { interaction } = await runCommand();
		expect(interaction.followUp.mock.lastCall[0].flags).toBe(PRIVATE);
		expect(getText(interaction.followUp.mock.lastCall[0])).toContain("Couldn't look up AB08 XYZ");
	});
});

describe('reg buttons', () => {
	const expired = async () => {
		throw new Error('Unknown interaction');
	};

	test('should log a failed page update instead of rejecting', async () => {
		const { onCollect } = await runCommand();
		await expect(onCollect({ user: { id: 'owner' }, customId: 'mot', update: expired })).resolves.toBeUndefined();
		expect(logger.error).toHaveBeenCalledTimes(1);
	});

	test('should log a failed reply to another user instead of rejecting', async () => {
		const { onCollect } = await runCommand();
		await expect(onCollect({ user: { id: 'other' }, customId: 'mot', reply: expired })).resolves.toBeUndefined();
		expect(logger.error).toHaveBeenCalledTimes(1);
	});

	test('should keep the last page that was shown when an update fails, and remove the controls', async () => {
		const { collector, interaction, onCollect } = await runCommand();
		await onCollect({ user: { id: 'owner' }, customId: 'mot', update: expired });
		collector.emit('end');
		const payload = interaction.editReply.mock.lastCall[0];
		expect(getText(payload)).toContain('**Last V5C**');
		expect(getText(payload)).toContain('Run the command again');
		expect(getControls(payload)).toStrictEqual([]);
	});
});
