import { jest } from '@jest/globals';

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };
jest.unstable_mockModule('#helpers/logger.js', () => ({ default: logger }));
jest.unstable_mockModule('#helpers/config.js', () => ({
	default: { notifications: { enabled: true, webhookUrl: 'https://webhook.test' } },
}));

const { notify } = await import('#helpers/notify.js');

// notify does not return its request, so let the promise callbacks run
const settle = () => new Promise((resolve) => setImmediate(resolve));

describe('notify', () => {
	beforeEach(() => jest.clearAllMocks());

	test('should send the message with a timeout', async () => {
		global.fetch = jest.fn(async () => ({ ok: true, status: 204 }));
		notify('warning', 'VIN is down');
		await settle();
		const [url, options] = global.fetch.mock.lastCall;
		expect(url).toBe('https://webhook.test');
		expect(JSON.parse(options.body).embeds[0].fields[0]).toMatchObject({ name: 'warning', value: 'VIN is down' });
		expect(options.signal).toBeInstanceOf(AbortSignal);
		expect(logger.error).not.toHaveBeenCalled();
	});

	test('should log a notification that Discord rejects', async () => {
		global.fetch = jest.fn(async () => ({ ok: false, status: 429 }));
		notify('warning', 'VIN is down');
		await settle();
		expect(logger.error).toHaveBeenCalledWith('Notification was rejected', { status: 429 });
	});

	test('should log a failed request instead of throwing', async () => {
		global.fetch = jest.fn(async () => Promise.reject(new Error('offline')));
		notify('warning', 'VIN is down');
		await settle();
		expect(logger.error).toHaveBeenCalledWith('Error sending notification', expect.any(Object));
	});
});
