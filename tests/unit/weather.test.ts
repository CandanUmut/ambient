import { describe as group, expect, it } from 'vitest';
import { defaultUnit, describe, formatTemp } from '../../src/weather/weather';

group('weather helpers', () => {
  it('describes WMO codes', () => {
    expect(describe(0)).toEqual({ label: 'Clear', kind: 'clear' });
    expect(describe(3).kind).toBe('cloudy');
    expect(describe(45).label).toBe('Fog');
    expect(describe(63).kind).toBe('rain');
    expect(describe(80).label).toBe('Light rain');
    expect(describe(73).kind).toBe('snow');
    expect(describe(95).kind).toBe('storm');
  });

  it('formats temperatures in the chosen unit', () => {
    expect(formatTemp(21.4, 'c')).toBe('21°');
    expect(formatTemp(-0.4, 'c')).toBe('0°');
    expect(formatTemp(-7.6, 'c')).toBe('−8°'); // a real minus sign
    expect(formatTemp(20, 'f')).toBe('68°');
  });

  it('picks Fahrenheit only where it is used', () => {
    expect(defaultUnit('en-US')).toBe('f');
    expect(defaultUnit('en-GB')).toBe('c');
    expect(defaultUnit('tr-TR')).toBe('c');
    expect(defaultUnit('de')).toBe('c');
  });
});
