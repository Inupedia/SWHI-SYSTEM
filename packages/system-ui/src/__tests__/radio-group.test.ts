import { describe, expect, it } from 'vitest';
import { nextRadioIndex } from '../ui/radio-group';

describe('nextRadioIndex', () => {
  it('moves through the options and wraps', () => {
    expect(nextRadioIndex(0, 2, 'ArrowDown')).toBe(1);
    expect(nextRadioIndex(1, 2, 'ArrowRight')).toBe(0);
    expect(nextRadioIndex(0, 2, 'ArrowUp')).toBe(1);
    expect(nextRadioIndex(1, 3, 'ArrowLeft')).toBe(0);
  });

  it('jumps to the ends and ignores other keys', () => {
    expect(nextRadioIndex(1, 4, 'Home')).toBe(0);
    expect(nextRadioIndex(0, 4, 'End')).toBe(3);
    expect(nextRadioIndex(0, 2, 'Enter')).toBeNull();
    expect(nextRadioIndex(0, 0, 'ArrowDown')).toBeNull();
  });
});
