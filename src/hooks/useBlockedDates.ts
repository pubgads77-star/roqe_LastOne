import { useMemo, useCallback } from 'react';
import type { Booking } from '../data/apartmentsData';
import type { ApartmentClosure } from './useApartmentClosures';

function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function generateDateRangeArray(startDate: string, endDate: string): string[] {
  const out: string[] = [];
  const start = new Date(startDate + 'T00:00:00');
  const end = new Date(endDate + 'T00:00:00');
  const cur = new Date(start);
  while (cur <= end) {
    out.push(toIsoDate(cur));
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}

export type BlockReason = 'booking' | 'closed';

export interface BlockedDateInfo {
  date: string;
  reason: BlockReason;
  bookingId?: string;
  bookingNumber?: string;
  guestName?: string;
  status?: 'confirmed' | 'pending';
  closureId?: string;
  note?: string;
  apartmentsBooked: number;
  apartmentsTotal: number;
  apartmentsAvailable: number;
  unitDetails?: Map<string, {
    unitId: string;
    available: boolean;
    hasCheckIn: boolean;
    hasCheckOutOnly: boolean;
    hasTurnover: boolean;
  }>;
}

interface UnitAvailability {
  unitId: string;
  available: boolean;
  hasCheckIn: boolean;
  hasCheckOutOnly: boolean;
  hasTurnover: boolean; // check-out + check-in same day same unit
}

interface ApartmentDayAvailability {
  totalUnits: number;
  availableUnits: number;
  units: Map<string, UnitAvailability>;
  isClosed: boolean;
  blockedInfo?: BlockedDateInfo;
}

interface UseBlockedDatesResult {
  blockedDates: Set<string>;
  blockedDateDetails: Map<string, BlockedDateInfo>;
  availableUnitsMap: Map<string, number>;
  totalUnits: number;
  isDateBlocked: (dateStr: string) => boolean;
  isDateFullyBooked: (dateStr: string) => boolean;
  getAvailableUnits: (dateStr: string) => number;
  getBlockedInfo: (dateStr: string) => BlockedDateInfo | undefined;
  getUnitAvailability: (dateStr: string, unitId: string) => UnitAvailability | undefined;
  hasCheckIn: (dateStr: string) => boolean;
  hasCheckOutOnly: (dateStr: string) => boolean;
  isClosed: (dateStr: string) => boolean;
  isDateRangeFullyBooked: (startDate: string, endDate: string, requestedUnits: number) => { 
    fullyBooked: boolean; 
    blockedDate?: string; 
    blockedInfo?: BlockedDateInfo;
    maxAvailableUnits?: number;
  };
  isDateRangeBlocked: (startDate: string, endDate: string) => { blocked: boolean; blockedDate?: string; blockedInfo?: BlockedDateInfo };
  getRangeAvailability: (startDate: string, endDate: string) => {
    minAvailableUnits: number;
    maxAvailableUnits: number;
    dates: Array<{ date: string; available: number; total: number }>;
  };
}

export function useBlockedDates(
  bookings: Booking[] = [], 
  closures: ApartmentClosure[] = [],
  totalUnits: number = 2
): UseBlockedDatesResult {
  const unitIds = ['unit-1', 'unit-2'];

  const { availabilityMap, blockedDateDetails } = useMemo(() => {
    const safeBookings = Array.isArray(bookings) ? bookings : [];
    const safeClosures = Array.isArray(closures) ? closures : [];
    const safeTotalUnits = typeof totalUnits === 'number' && totalUnits > 0 ? totalUnits : 2;

    const tempAvailability = new Map<string, ApartmentDayAvailability>();
    const details = new Map<string, BlockedDateInfo>();

    // Track per-unit check-ins and check-outs
    const unitCheckIns = new Map<string, Set<string>>();
    const unitCheckOuts = new Map<string, Set<string>>();

    unitIds.forEach(uId => {
      unitCheckIns.set(uId, new Set());
      unitCheckOuts.set(uId, new Set());
    });

    // 1) Process bookings - SMART UNIT ASSIGNMENT
    safeBookings.forEach((booking) => {
      if (booking.status === 'cancelled' || booking.status === 'completed') return;

      const checkIn = new Date(booking.checkInDate + 'T00:00:00');
      const checkOut = new Date(booking.checkOutDate + 'T00:00:00');
      const current = new Date(checkIn);

      const isImported = (booking as any).source === 'booking.com';
      const unitsBooked = isImported ? safeTotalUnits : (booking.apartmentsCount || 1);

      // SMART UNIT ASSIGNMENT: If unitId exists, use it. Otherwise distribute to least-loaded units.
      let bookedUnitIds: string[] = [];
      if (booking.unitId && unitIds.includes(booking.unitId)) {
        bookedUnitIds = [booking.unitId];
      } else {
        // Count current load per unit for this booking's date range
        const unitLoads: Record<string, number> = {};
        unitIds.forEach(uId => { unitLoads[uId] = 0; });
        
        // Check existing assignments in this date range
        const tempCurrent = new Date(checkIn);
        while (tempCurrent < checkOut) {
          const dateStr = toIsoDate(tempCurrent);
          const dayData = tempAvailability.get(dateStr);
          if (dayData) {
            dayData.units.forEach((unitAvail, uId) => {
              if (!unitAvail.available && unitAvail.hasCheckIn) {
                unitLoads[uId]++;
              }
            });
          }
          tempCurrent.setDate(tempCurrent.getDate() + 1);
        }
        
        // Sort units by load (ascending) and pick least loaded
        const sortedUnits = [...unitIds].sort((a, b) => unitLoads[a] - unitLoads[b]);
        bookedUnitIds = sortedUnits.slice(0, unitsBooked);
      }

      // Track per-unit check-in/check-out dates
      bookedUnitIds.forEach(uId => {
        unitCheckIns.get(uId)?.add(booking.checkInDate);
        unitCheckOuts.get(uId)?.add(booking.checkOutDate);
      });

      while (current < checkOut) {
        const dateStr = toIsoDate(current);
        let dayData = tempAvailability.get(dateStr);
        if (!dayData) {
          const unitsMap = new Map<string, UnitAvailability>();
unitIds.forEach(uId => {
      unitsMap.set(uId, { unitId: uId, available: true, hasCheckIn: false, hasCheckOutOnly: false, hasTurnover: false });
    });
          dayData = {
            totalUnits: unitIds.length,
            availableUnits: unitIds.length,
            units: unitsMap,
            isClosed: false
          };
        }
        
        bookedUnitIds.forEach(uId => {
          const unitAvail = dayData!.units.get(uId);
          if (unitAvail && unitAvail.available) {
            unitAvail.available = false;
            unitAvail.hasCheckIn = true;
            dayData!.availableUnits = Math.max(0, dayData!.availableUnits - 1);
          }
        });
        tempAvailability.set(dateStr, dayData);
        current.setDate(current.getDate() + 1);
      }
    });

    // 2) Process closures - mark all units as unavailable
    safeClosures.forEach((c) => {
      if (!c.startDate || !c.endDate) return;
      const dates = generateDateRangeArray(c.startDate, c.endDate);
      dates.forEach((dateStr) => {
        let dayData = tempAvailability.get(dateStr);
        if (!dayData) {
          const unitsMap = new Map<string, UnitAvailability>();
          unitIds.forEach(uId => {
            unitsMap.set(uId, { unitId: uId, available: false, hasCheckIn: false, hasCheckOutOnly: false, hasTurnover: false });
          });
          dayData = {
            totalUnits: unitIds.length,
            availableUnits: 0,
            units: unitsMap,
            isClosed: true
          };
        } else {
          dayData.units.forEach(unitAvail => {
            if (unitAvail.available) {
              unitAvail.available = false;
            }
          });
          dayData.availableUnits = 0;
          dayData.isClosed = true;
        }
        tempAvailability.set(dateStr, dayData);
        
        details.set(dateStr, {
          date: dateStr,
          reason: 'closed',
          closureId: c.id,
          note: c.note,
          apartmentsBooked: safeTotalUnits,
          apartmentsTotal: safeTotalUnits,
          apartmentsAvailable: 0
        });
      });
    });

    // 3) Handle checkOut PER UNIT
    // For each unit: 
    // - If checkOut on date but NO checkIn on same date -> available (hasCheckOutOnly)
    // - If checkOut AND checkIn on same date -> turnover (hasTurnover, unit occupied for night)
    unitIds.forEach(uId => {
      const checkInDates = unitCheckIns.get(uId) || new Set();
      const checkOutDates = unitCheckOuts.get(uId) || new Set();
      
      checkOutDates.forEach(dateStr => {
        const hasCheckInSameDay = checkInDates.has(dateStr);
        let dayData = tempAvailability.get(dateStr);
        if (!dayData) {
          const unitsMap = new Map<string, UnitAvailability>();
          unitIds.forEach(uid => {
            unitsMap.set(uid, { unitId: uid, available: true, hasCheckIn: false, hasCheckOutOnly: false, hasTurnover: false });
          });
          dayData = {
            totalUnits: unitIds.length,
            availableUnits: unitIds.length,
            units: unitsMap,
            isClosed: false
          };
        }
        
        const unitAvail = dayData.units.get(uId);
        if (unitAvail) {
          if (hasCheckInSameDay) {
            // Turnover: check-out morning + check-in afternoon = unit occupied for night
            unitAvail.hasTurnover = true;
            unitAvail.hasCheckIn = true;
            unitAvail.available = false;
            unitAvail.hasCheckOutOnly = false;
          } else {
            // Pure check-out: unit becomes available for new check-in
            if (!unitAvail.available) {
              unitAvail.available = true;
              dayData.availableUnits += 1;
            }
            unitAvail.hasCheckOutOnly = true;
            unitAvail.hasCheckIn = false;
            unitAvail.hasTurnover = false;
          }
        }
        tempAvailability.set(dateStr, dayData);
      });
    });

    // Build details map with per-unit info
    tempAvailability.forEach((dayData, dateStr) => {
      const unitDetails = new Map<string, {
        unitId: string;
        available: boolean;
        hasCheckIn: boolean;
        hasCheckOutOnly: boolean;
        hasTurnover: boolean;
      }>();
      dayData.units.forEach((unitAvail, uId) => {
        unitDetails.set(uId, {
          unitId: uId,
          available: unitAvail.available,
          hasCheckIn: unitAvail.hasCheckIn,
          hasCheckOutOnly: unitAvail.hasCheckOutOnly,
          hasTurnover: unitAvail.hasTurnover
        });
      });

      const hasCheckIn = Array.from(dayData.units.values()).some(u => u.hasCheckIn);
      const hasCheckOutOnly = Array.from(dayData.units.values()).some(u => u.hasCheckOutOnly);
      const hasTurnover = Array.from(dayData.units.values()).some(u => u.hasTurnover);
      const isClosed = dayData.isClosed;

      let reason: BlockReason = 'booking';
      let bookingId: string | undefined;
      let bookingNumber: string | undefined;
      let guestName: string | undefined;
      let status: 'confirmed' | 'pending' | undefined;
      let closureId: string | undefined;
      let note: string | undefined;

      if (isClosed) {
        reason = 'closed';
        const closureDetail = details.get(dateStr);
        closureId = closureDetail?.closureId;
        note = closureDetail?.note;
      } else if (hasCheckIn) {
        reason = 'booking';
        safeBookings.forEach(b => {
          if (b.status === 'cancelled' || b.status === 'completed') return;
          const ci = new Date(b.checkInDate + 'T00:00:00');
          const co = new Date(b.checkOutDate + 'T00:00:00');
          const checkDate = new Date(dateStr + 'T00:00:00');
          if (checkDate >= ci && checkDate < co) {
            bookingId = b.id;
            bookingNumber = b.bookingNumber;
            guestName = b.guestName;
            status = b.status;
          }
        });
      }

      details.set(dateStr, {
        date: dateStr,
        reason,
        bookingId,
        bookingNumber,
        guestName,
        status,
        closureId,
        note,
        apartmentsBooked: dayData.totalUnits - dayData.availableUnits,
        apartmentsTotal: dayData.totalUnits,
        apartmentsAvailable: dayData.availableUnits,
        unitDetails
      });
    });

    return { availabilityMap: tempAvailability, blockedDateDetails: details };
  }, [bookings, closures, totalUnits]);

  const availableUnitsMap = new Map<string, number>();
  availabilityMap.forEach((dayData, dateStr) => {
    availableUnitsMap.set(dateStr, dayData.availableUnits);
  });

  const blockedDates = new Set(availableUnitsMap.keys());

  const isDateBlocked = useCallback((dateStr: string): boolean => {
    const dayData = availabilityMap.get(dateStr);
    if (!dayData) return false;
    if (dayData.isClosed) return true;
    const hasCheckOutOnly = Array.from(dayData.units.values()).some(u => u.hasCheckOutOnly);
    return dayData.availableUnits === 0 && !hasCheckOutOnly;
  }, [availabilityMap]);

  const isDateFullyBooked = useCallback((dateStr: string): boolean => {
    const dayData = availabilityMap.get(dateStr);
    if (!dayData) return false;
    return dayData.availableUnits === 0;
  }, [availabilityMap]);

  const getAvailableUnits = useCallback((dateStr: string): number => {
    const dayData = availabilityMap.get(dateStr);
    if (!dayData) return totalUnits;
    return dayData.availableUnits;
  }, [availabilityMap, totalUnits]);

  const getBlockedInfo = useCallback((dateStr: string): BlockedDateInfo | undefined => {
    return blockedDateDetails.get(dateStr);
  }, [blockedDateDetails]);

  const getUnitAvailability = useCallback((dateStr: string, unitId: string): UnitAvailability | undefined => {
    const dayData = availabilityMap.get(dateStr);
    if (!dayData) return undefined;
    return dayData.units.get(unitId);
  }, [availabilityMap]);

  const hasCheckIn = useCallback((dateStr: string): boolean => {
    const dayData = availabilityMap.get(dateStr);
    if (!dayData) return false;
    return Array.from(dayData.units.values()).some(u => u.hasCheckIn);
  }, [availabilityMap]);

  const hasCheckOutOnly = useCallback((dateStr: string): boolean => {
    const dayData = availabilityMap.get(dateStr);
    if (!dayData) return false;
    return Array.from(dayData.units.values()).some(u => u.hasCheckOutOnly);
  }, [availabilityMap]);

  const isClosed = useCallback((dateStr: string): boolean => {
    const dayData = availabilityMap.get(dateStr);
    return dayData?.isClosed === true;
  }, [availabilityMap]);

  const isDateRangeFullyBooked = useCallback((startDate: string, endDate: string, requestedUnits: number): { 
    fullyBooked: boolean; 
    blockedDate?: string; 
    blockedInfo?: BlockedDateInfo;
    maxAvailableUnits?: number;
  } => {
    const start = new Date(startDate);
    const end = new Date(endDate);
    const current = new Date(start);
    let maxAvailableUnits = totalUnits;

    while (current < end) {
      const dateStr = toIsoDate(current);
      const available = getAvailableUnits(dateStr);
      maxAvailableUnits = Math.min(maxAvailableUnits, available);
      
      if (available < requestedUnits) {
        return { 
          fullyBooked: true, 
          blockedDate: dateStr, 
          blockedInfo: getBlockedInfo(dateStr),
          maxAvailableUnits: available
        };
      }
      current.setDate(current.getDate() + 1);
    }

    return { 
      fullyBooked: false, 
      maxAvailableUnits 
    };
  }, [totalUnits, getAvailableUnits, getBlockedInfo]);

  const isDateRangeBlocked = useCallback((startDate: string, endDate: string): { blocked: boolean; blockedDate?: string; blockedInfo?: BlockedDateInfo } => {
    const start = new Date(startDate);
    const end = new Date(endDate);
    const current = new Date(start);
    while (current < end) {
      const dateStr = toIsoDate(current);
      const available = getAvailableUnits(dateStr);
      if (available <= 0) {
        return { blocked: true, blockedDate: dateStr, blockedInfo: getBlockedInfo(dateStr) };
      }
      current.setDate(current.getDate() + 1);
    }
    return { blocked: false };
  }, [getAvailableUnits, getBlockedInfo]);

  const getRangeAvailability = useCallback((startDate: string, endDate: string) => {
    const start = new Date(startDate);
    const end = new Date(endDate);
    const current = new Date(start);
    const dates: Array<{ date: string; available: number; total: number }> = [];
    let minAvailableUnits = totalUnits;

    while (current < end) {
      const dateStr = toIsoDate(current);
      const available = getAvailableUnits(dateStr);
      minAvailableUnits = Math.min(minAvailableUnits, available);
      
      dates.push({
        date: dateStr,
        available,
        total: totalUnits
      });
      
      current.setDate(current.getDate() + 1);
    }

    return {
      minAvailableUnits,
      maxAvailableUnits: totalUnits,
      dates
    };
  }, [totalUnits, getAvailableUnits]);

  return { 
    blockedDates, 
    blockedDateDetails, 
    availableUnitsMap,
    totalUnits,
    isDateBlocked, 
    isDateFullyBooked,
    getAvailableUnits, 
    getBlockedInfo,
    getUnitAvailability,
    hasCheckIn,
    hasCheckOutOnly,
    isClosed,
    isDateRangeFullyBooked,
    isDateRangeBlocked,
    getRangeAvailability
  };
}