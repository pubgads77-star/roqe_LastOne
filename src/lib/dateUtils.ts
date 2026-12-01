/**
 * Unified Date Utilities for Roqii Booking System
 * 
 * IMPORTANT: Two distinct date range types exist in this system:
 * 
 * 1. STAY DATES (إقامة فندقية):
 *    - Check-in date IS included
 *    - Check-out date is NOT included (guest leaves that morning)
 *    - Example: checkIn=2026-11-15, checkOut=2026-11-18
 *      Nights: 15, 16, 17 (3 nights)
 *      Next guest CAN check-in on 18th if no other conflicts
 * 
 * 2. CLOSURE DATES (إغلاق إداري):
 *    - Start date IS included
 *    - End date IS included (admin closes through end of that day)
 *    - Example: startDate=2026-11-15, endDate=2026-11-17
 *      Closed days: 15, 16, 17 (3 days)
 *      Guest CANNOT check-in on 17th because it's closed through end of day
 * 
 * 3. PRICE OVERRIDE DATES:
 *    - Same as CLOSURE DATES (inclusive start and end)
 *    - Admin specifies inclusive date ranges for special pricing
 */

export type DateRangeType = 'stay' | 'closure' | 'priceOverride';

/**
 * Generate date range array based on the type of range
 * @param startDate - Start date in YYYY-MM-DD format
 * @param endDate - End date in YYYY-MM-DD format
 * @param type - Type of range: 'stay' (excludes end), 'closure' or 'priceOverride' (includes end)
 * @returns Array of date strings in YYYY-MM-DD format
 */
export function generateDateRangeArray(
  startDate: string, 
  endDate: string, 
  type: DateRangeType = 'closure'
): string[] {
  const out: string[] = [];
  const start = new Date(startDate + 'T00:00:00');
  const end = new Date(endDate + 'T00:00:00');
  const cur = new Date(start);
  
  // For stay dates: current < end (excludes checkout day)
  // For closure/priceOverride: current <= end (includes end day)
  const condition = type === 'stay' 
    ? () => cur < end 
    : () => cur <= end;
  
  while (condition()) {
    const y = cur.getFullYear();
    const m = String(cur.getMonth() + 1).padStart(2, '0');
    const d = String(cur.getDate()).padStart(2, '0');
    out.push(`${y}-${m}-${d}`);
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}

/**
 * Generate stay dates (check-in inclusive, check-out exclusive)
 * Use for: booking nights calculation, availability checking
 */
export function generateStayDates(checkIn: string, checkOut: string): string[] {
  return generateDateRangeArray(checkIn, checkOut, 'stay');
}

/**
 * Generate closure dates (both start and end inclusive)
 * Use for: admin closures, blocked days display
 */
export function generateClosureDates(startDate: string, endDate: string): string[] {
  return generateDateRangeArray(startDate, endDate, 'closure');
}

/**
 * Generate price override dates (both start and end inclusive)
 * Use for: admin special pricing periods
 */
export function generatePriceOverrideDates(startDate: string, endDate: string): string[] {
  return generateDateRangeArray(startDate, endDate, 'priceOverride');
}

/**
 * Check if two date ranges overlap
 * @param aStart - Range A start (YYYY-MM-DD)
 * @param aEnd - Range A end (YYYY-MM-DD)
 * @param bStart - Range B start (YYYY-MM-DD)
 * @param bEnd - Range B end (YYYY-MM-DD)
 * @param aType - Type of range A
 * @param bType - Type of range B
 * @returns true if ranges overlap
 */
export function rangesOverlap(
  aStart: string, 
  aEnd: string, 
  bStart: string, 
  bEnd: string,
  aType: DateRangeType = 'closure',
  bType: DateRangeType = 'closure'
): boolean {
  const aEndExclusive = aType === 'stay' ? aEnd : addDays(aEnd, 1);
  const bEndExclusive = bType === 'stay' ? bEnd : addDays(bEnd, 1);
  return aStart < bEndExclusive && bStart < aEndExclusive;
}

/**
 * Add days to a date string
 */
export function addDays(dateStr: string, days: number): string {
  const date = new Date(dateStr + 'T00:00:00');
  date.setDate(date.getDate() + days);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Calculate number of nights between check-in and check-out
 */
export function calculateNights(checkIn: string, checkOut: string): number {
  const stayDates = generateStayDates(checkIn, checkOut);
  return stayDates.length;
}

/**
 * Get today's date in KSA timezone (UTC+3) as YYYY-MM-DD
 * Uses fixed offset calculation to avoid toLocaleString issues
 */
export function getTodayKSA(): string {
  const now = new Date();
  // KSA is UTC+3
  const ksaOffset = 3 * 60 * 60 * 1000; // 3 hours in ms
  const ksaTime = new Date(now.getTime() + ksaOffset + now.getTimezoneOffset() * 60000);
  return ksaTime.toISOString().split('T')[0];
}

/**
 * Check if a date is in the past (compared to today in KSA timezone)
 */
export function isPastDate(dateStr: string): boolean {
  const todayStr = getTodayKSA();
  return dateStr < todayStr;
}

/**
 * Parse date string to UTC milliseconds for accurate comparison
 */
export function parseDateToUTC(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/**
 * Format date for display
 */
export function formatDateForDisplay(dateStr: string): string {
  const date = new Date(dateStr + 'T00:00:00');
  return date.toLocaleDateString('ar-SA', { 
    weekday: 'long', 
    year: 'numeric', 
    month: 'long', 
    day: 'numeric' 
  });
}

/**
 * Get current year in KSA timezone
 */
export function getCurrentYearKSA(): number {
  return parseInt(getTodayKSA().split('-')[0], 10);
}

/**
 * Get current month (0-11) in KSA timezone
 */
export function getCurrentMonthKSA(): number {
  return parseInt(getTodayKSA().split('-')[1], 10) - 1;
}

/**
 * Get dynamic years array for calendar navigation (current year - 1 to current year + 10)
 */
export function getCalendarYears(): number[] {
  const currentYear = getCurrentYearKSA();
  const years: number[] = [];
  for (let y = currentYear - 1; y <= currentYear + 10; y++) {
    years.push(y);
  }
  return years;
}

/**
 * Create date in UTC from YYYY-MM-DD string (for consistent comparisons)
 */
export function createUTCDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/**
 * Check if date string is valid YYYY-MM-DD
 */
export function isValidDateString(dateStr: string): boolean {
  const regex = /^\d{4}-\d{2}-\d{2}$/;
  if (!regex.test(dateStr)) return false;
  const date = new Date(dateStr + 'T00:00:00');
  return !isNaN(date.getTime());
}