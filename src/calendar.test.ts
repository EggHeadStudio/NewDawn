import { describe, expect, it } from 'vitest';
import { nightThreatFor, seasonForDay, weatherForDay } from './calendar';

describe('calendar and weather', () => {
  it('changes seasons every seven days and wraps after a year', () => {
    expect([1, 7, 8, 15, 22, 29].map(seasonForDay)).toEqual(['Spring', 'Spring', 'Summer', 'Autumn', 'Winter', 'Spring']);
  });
  it('produces deterministic weather and snow only in winter', () => {
    for (let day = 1; day <= 56; day++) {
      expect(weatherForDay(day, 1847)).toBe(weatherForDay(day, 1847));
      if (weatherForDay(day, 1847) === 'Snow') expect(seasonForDay(day)).toBe('Winter');
    }
  });
  it('keeps bounded night intensity deterministic across midnight and varies it over time', () => {
    const nights = Array.from({ length: 30 }, (_, index) => {
      const day = index + 1;
      const evening = nightThreatFor(day, 1320, 1847);
      expect(nightThreatFor(day + 1, 120, 1847)).toEqual(evening);
      expect(nightThreatFor(day, 1320, 1847)).toEqual(evening);
      expect(evening.maxActive).toBeLessThanOrEqual(2);
      return evening.maxActive;
    });
    expect(new Set(nights)).toEqual(new Set([1, 2]));
    expect(nightThreatFor(1, 120, 1847).night).toBe(1);
  });
});
