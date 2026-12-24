import { jest } from '@jest/globals';
import { COOLDOWN_MS, startCooldown } from '#helpers/cooldown.js';

test('should limit each user separately until the cooldown ends', () => {
	jest.useFakeTimers();
	expect(startCooldown('a')).toBe(true);
	expect(startCooldown('a')).toBe(false);
	expect(startCooldown('b')).toBe(true);
	jest.advanceTimersByTime(COOLDOWN_MS);
	expect(startCooldown('a')).toBe(true);
	jest.useRealTimers();
});
