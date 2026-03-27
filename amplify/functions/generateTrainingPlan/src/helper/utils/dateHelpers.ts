import dayjs from 'dayjs';
import timezone from 'dayjs/plugin/timezone';
import utc from 'dayjs/plugin/utc';
import { logger } from '/opt/utils/logger';

dayjs.extend(utc);
dayjs.extend(timezone);

/**
 * Calculate weeks between two dates
 */
export function calculateWeeksBetween(startDate: Date, endDate: Date): number {
  const start = dayjs(startDate);
  const end = dayjs(endDate);
  return end.diff(start, 'week');
}

export interface WeekRange {
  startDate: string;
  endDate: string;
}

/**
 * Get season week ranges based on total weeks and optional forceDate
 */
export function getSeasonWeekRanges(totalWeeks: number, forceDate?: string | null): WeekRange[] {
  const ranges: WeekRange[] = [];
  const startFrom = forceDate
    ? dayjs.tz(forceDate, 'YYYY-MM-DD', 'Asia/Manila').add(1, 'day')
    : dayjs().tz('Asia/Manila').add(1, 'day');

  for (let i = 0; i < totalWeeks; i++) {
    const weekStart = startFrom.clone().add(i * 7, 'day');
    const weekEnd = weekStart.clone().add(6, 'day');
    ranges.push({
      startDate: weekStart.format('YYYY-MM-DD'),
      endDate: weekEnd.format('YYYY-MM-DD'),
    });
  }
  return ranges;
}
