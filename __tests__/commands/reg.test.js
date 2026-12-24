import { EventEmitter } from 'node:events';
import { jest } from '@jest/globals';
import { ComponentType, MessageFlags } from 'discord.js';

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };
const fetchVehicleData = jest.fn();
jest.unstable_mockModule('#helpers/logger.js', () => ({ default: logger }));
jest.unstable_mockModule('#helpers/apis/fetchVehicleData.js', () => ({ fetchVehicleData }));
const startCooldown = jest.fn(() => true);
jest.unstable_mockModule('#helpers/cooldown.js', () => ({ startCooldown }));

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
			{
				completedDate: '2023-12-01T10:00:00Z',
				odometerValue: '91200',
				odometerUnit: 'MI',
				testResult: 'PASSED',
				defects: [],
			},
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
		.flatMap((component) => [component, ...(component.components || [])])
		.map((component) => component.content)
		.filter(Boolean)
		.join('\n');
const getMots = (payload) =>
	getComponents(payload).find((component) => component.type === ComponentType.Collapsible).items;
const getRowItems = (payload) => getComponents(payload).flatMap((component) => component.components || []);
const getControls = (payload) => getRowItems(payload).filter((item) => item.type === ComponentType.Button);
const getLinks = (payload) =>
	getRowItems(payload)
		.filter((item) => item.type === ComponentType.OverflowMenu)
		.flatMap((menu) => menu.groups.flatMap((group) => group.components.map(({ url }) => url)));

const getChart = (payload) => getComponents(payload).find((component) => component.items).items[0].media.url;
const openMileage = () => ({
	user: { id: 'owner' },
	customId: 'mileage',
	deferUpdate: jest.fn(async () => {}),
	editReply: jest.fn(async () => {}),
});

beforeEach(() => {
	jest.clearAllMocks();
	global.fetch = jest.fn(async () => ({
		ok: true,
		json: async () => ({ success: true, url: 'https://chart.test/1' }),
	}));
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

	test('should open the failed test from the button beside the warning', async () => {
		const { interaction, onCollect } = await runCommand();
		const section = getComponents(interaction.editReply.mock.lastCall[0]).find((component) => component.accessory);
		expect(section.accessory.label).toBe('See defects');

		const update = jest.fn(async () => {});
		await onCollect({ user: { id: 'owner' }, customId: section.accessory.custom_id, update });
		expect(getText(update.mock.lastCall[0])).toContain('1 of 2 MOTs failed on the first try');
		const [failed, passed] = getMots(update.mock.lastCall[0]);
		expect(failed.label).toBe('❌ 3 Dec 2024 · Failed · 98,410 mi');
		expect(failed.expanded).toBe(true);
		expect(failed.components[0].content).toContain('- Offside Front Brake pad(s) less than 1.5 mm thick\n');
		expect(passed.description).toBe('No defects');
		expect(passed.expanded).toBe(false);
		expect(logger.error).not.toHaveBeenCalled();
	});

	test('should show a retest and a gap on one MOT', async () => {
		const [failed, passed] = vehicle.mot.motTests;
		const motTests = [
			{ ...passed, completedDate: '2024-12-05T10:00:00Z', odometerValue: '98420' },
			failed,
			{ ...passed, completedDate: '2023-06-01T10:00:00Z', expiryDate: '2024-06-01' },
		];
		fetchVehicleData.mockResolvedValue({ data: { ...vehicle, mot: { motTests } }, failed: [] });
		const { onCollect } = await runCommand();
		const update = jest.fn(async () => {});
		await onCollect({ user: { id: 'owner' }, customId: 'mot', update });
		const mots = getMots(update.mock.lastCall[0]);
		expect(mots).toHaveLength(2);
		expect(mots[0].label).toBe('✅ 5 Dec 2024 · Passed on retest · 98,420 mi');
		expect(mots[0].description).toContain('⚠️ No MOT for 6 months before this pass');
		expect(mots[0].components[0].content).toContain('**Failed** on');
		expect(getText(update.mock.lastCall[0])).toContain('⚠️ 6 months without a valid MOT');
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
		const { collector, interaction, onCollect } = await runCommand();
		// The chart is only requested when it is needed
		expect(global.fetch).not.toHaveBeenCalled();
		const click = openMileage();
		await onCollect(click);
		expect(click.deferUpdate).toHaveBeenCalledTimes(1);
		expect(getChart(click.editReply.mock.lastCall[0])).toBe('https://chart.test/1');

		await onCollect(openMileage());
		expect(global.fetch).toHaveBeenCalledTimes(1);

		collector.emit('end');
		expect(getChart(interaction.editReply.mock.lastCall[0])).toBe('https://chart.test/1');
	});

	test.each([
		['a UK car from new', {}, 'about 9,800 mi a year'],
		['an import from its first reading', { monthOfFirstDvlaRegistration: '2020-01' }, 'about 7,200 mi a year'],
	])('should average the mileage of %s', async (_, ves, average) => {
		const mot = { ...vehicle.mot, registrationDate: '2014-11-01' };
		fetchVehicleData.mockResolvedValue({ data: { ves: { ...vehicle.ves, ...ves }, mot }, failed: [] });
		const { interaction } = await runCommand();
		expect(getText(interaction.editReply.mock.lastCall[0])).toContain(average);
	});

	test('should warn when a car is marked for export', async () => {
		const ves = { ...vehicle.ves, typeApproval: 'M1', markedForExport: true };
		fetchVehicleData.mockResolvedValue({ data: { ves }, failed: [] });
		const { interaction } = await runCommand();
		expect(getText(interaction.editReply.mock.lastCall[0])).toContain('**⚠️ Marked for export**');
	});

	test('should say when it cannot work out HGV tax', async () => {
		const ves = { taxStatus: 'Taxed', taxDueDate: '2099-01-01', typeApproval: 'N3' };
		fetchVehicleData.mockResolvedValue({ data: { ves }, failed: [] });
		const { interaction } = await runCommand();
		expect(getText(interaction.editReply.mock.lastCall[0])).toMatch(/\*\*Tax\*\* until .* · can't calculate HGV rates/);
	});

	test('should list recent readings when the chart is unavailable, then try the chart again', async () => {
		const [failed, passed] = vehicle.mot.motTests;
		const older = Array.from({ length: 10 }, (_, i) => ({
			...passed,
			completedDate: `${2022 - i}-12-01T10:00:00Z`,
			odometerValue: String(i === 0 ? 95000 : 85000 - i * 5000),
		}));
		fetchVehicleData.mockResolvedValue({ data: { mot: { motTests: [failed, passed, ...older] } }, failed: [] });
		const available = global.fetch;
		global.fetch = jest.fn(async () => ({ ok: false, status: 503 }));
		const { onCollect } = await runCommand();
		const click = openMileage();
		await onCollect(click);
		const text = getText(click.editReply.mock.lastCall[0]);
		expect(text).toContain("The mileage chart isn't available right now");
		expect(text).toContain('- 3 Dec 2024 · 98,410 mi · ❌ Failed test\n');
		expect(text).toContain('- 1 Dec 2023 · 91,200 mi · ⚠️ Mileage dropped\n');
		expect(text.match(/^- /gm)).toHaveLength(10);
		expect(text).toContain('-# 2 older readings not listed');

		global.fetch = available;
		const retry = openMileage();
		await onCollect(retry);
		expect(getChart(retry.editReply.mock.lastCall[0])).toBe('https://chart.test/1');
		expect(getText(retry.editReply.mock.lastCall[0])).not.toContain('Recent readings');
	});

	test('should not replace a page that was opened while the chart was loading', async () => {
		let respond;
		global.fetch = jest.fn(() => new Promise((resolve) => (respond = resolve)));
		const { onCollect } = await runCommand();
		const click = openMileage();
		const loading = onCollect(click);
		const update = jest.fn(async () => {});
		await onCollect({ user: { id: 'owner' }, customId: 'mot', update });
		respond({ ok: false });
		await loading;
		expect(update).toHaveBeenCalledTimes(1);
		expect(click.editReply).not.toHaveBeenCalled();
	});

	test('should render every page when the APIs send malformed data', async () => {
		const ves = {
			taxDueDate: 'x',
			motStatus: 'Valid',
			motExpiryDate: 'x',
			dateOfLastV5CIssued: 'x',
			monthOfFirstRegistration: 'x',
		};
		const motTests = [{ completedDate: 'x', odometerValue: '1', defects: [{ type: 'MAJOR' }] }, {}];
		fetchVehicleData.mockResolvedValue({ data: { ves, mot: { motTests, registrationDate: 'x' } }, failed: [] });
		const { interaction, onCollect } = await runCommand();
		expect(getText(interaction.editReply.mock.lastCall[0])).toContain('**Tax**');
		await onCollect({ user: { id: 'owner' }, customId: 'mot', update: async () => {} });
		await onCollect(openMileage());
		expect(logger.error).not.toHaveBeenCalled();
	});

	test('should have no buttons when there is only one page', async () => {
		fetchVehicleData.mockResolvedValue({ data: { ves: { make: 'FORD' } }, failed: ['mot'] });
		const { collector, interaction } = await runCommand();
		expect(getControls(interaction.editReply.mock.lastCall[0])).toStrictEqual([]);
		collector.emit('end');
		expect(getText(interaction.editReply.mock.lastCall[0])).not.toContain('Run the command again');
	});

	test('should stay within the Discord limits for a long history', async () => {
		const defects = Array.from({ length: 80 }, (_, i) => ({
			type: 'MAJOR',
			text: `${'x'.repeat(90)} (${i % 10}.1.1 (a))`,
		}));
		const motTests = Array.from({ length: 40 }, (_, i) => ({
			...vehicle.mot.motTests[0],
			completedDate: `${2024 - i}-01-01`,
			defects,
		}));
		fetchVehicleData.mockResolvedValue({ data: { ...vehicle, mot: { motTests } }, failed: [] });
		const { onCollect } = await runCommand();
		const update = jest.fn(async () => {});
		await onCollect({ user: { id: 'owner' }, customId: 'mot', update });
		const mots = getMots(update.mock.lastCall[0]);
		const text = getText(update.mock.lastCall[0]) + mots.map((item) => item.components[0].content).join('');
		expect(mots).toHaveLength(10);
		expect(text).toContain('30 older MOTs not listed');
		expect(text.length).toBeLessThan(4000);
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

describe('reg cooldown', () => {
	test('should answer privately without calling the APIs during a cooldown', async () => {
		startCooldown.mockReturnValueOnce(false);
		const { interaction } = await runCommand();
		expect(fetchVehicleData).not.toHaveBeenCalled();
		expect(interaction.deferReply).not.toHaveBeenCalled();
		expect(interaction.reply.mock.lastCall[0].flags & MessageFlags.Ephemeral).toBeTruthy();
	});

	test('should not start a cooldown for an invalid registration', async () => {
		await runCommand('nonsense!');
		expect(startCooldown).not.toHaveBeenCalled();
	});
});
