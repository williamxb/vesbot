import { jest } from '@jest/globals';

jest.unstable_mockModule('#helpers/config.js', () => ({ default: { apis: { mot: {} } } }));

describe('msal', () => {
	test('should import without MOT credentials and only fail when a token is requested', async () => {
		const { getAccessToken } = await import('#helpers/auth/msal.js');
		await expect(getAccessToken()).rejects.toThrow('invalid_client_credential');
	});
});
