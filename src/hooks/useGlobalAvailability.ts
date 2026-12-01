import { useState, useEffect, useCallback, useMemo } from 'react';
import { collection, query, where, orderBy, getDocs } from 'firebase/firestore';
import { db } from '../lib/firebase';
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

interface UnitAvailability {
  unitId: string;
  available: boolean;
  hasCheckIn: boolean;
  hasCheckOutOnly: boolean;
  hasTurnover: boolean;
}

interface ApartmentDayAvailability {
  apartmentId: string;
  totalUnits: number;
  availableUnits: number;
  units: Map<string, UnitAvailability>;
  hasCheckIn: boolean;
  hasCheckOutOnly: boolean;
  hasTurnover: boolean;
  isClosed: boolean;
}

interface GlobalAvailabilityState {
  loaded: boolean;
  loading: boolean;
  error: string | null;
  availabilityMap: Map<string, Map<string, ApartmentDayAvailability>>;
  checkIns: Set<string>;
  checkOuts: Set<string>;
  closures: Map<string, Set<string>>;
  refetch: () => void;
  isDateAvailable: (dateStr: string, apartmentId: string) => boolean;
  getAvailableUnits: (dateStr: string, apartmentId: string) => number;
  getUnitAvailability: (dateStr: string, apartmentId: string, unitId: string) => UnitAvailability | undefined;
  hasCheckIn: (dateStr: string, apartmentId: string) => boolean;
  hasCheckOutOnly: (dateStr: string, apartmentId: string) => boolean;
  hasTurnover: (dateStr: string, apartmentId: string) => boolean;
  isClosed: (dateStr: string, apartmentId: string) => boolean;
}

export function useGlobalAvailability(): GlobalAvailabilityState {
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [availabilityMap, setAvailabilityMap] = useState<Map<string, Map<string, ApartmentDayAvailability>>>(new Map());
  const [checkIns, setCheckIns] = useState<Set<string>>(new Set());
  const [checkOuts, setCheckOuts] = useState<Set<string>>(new Set());
  const [closures, setClosures] = useState<Map<string, Set<string>>>(new Map());
  const mountedRef = { current: true };

  const apartmentUnits: Record<string, string[]> = {
    'apt-01': ['unit-1', 'unit-2'],
  };

  const fetchAndCompute = useCallback(async () => {
    if (!mountedRef.current) return;
    
    try {
      setLoading(true);
      setError(null);

      const apartments = ['apt-01'];

      const bookingsSnap = await getDocs(
        query(collection(db, 'bookings'), where('status', 'in', ['confirmed', 'pending']), orderBy('checkInDate', 'asc'))
      );

      const closuresSnap = await getDocs(
        query(collection(db, 'apartment_closures'))
      );

      const bookings: Booking[] = [];
      bookingsSnap.forEach(doc => {
        const data = doc.data();
        bookings.push({
          id: doc.id,
          bookingNumber: String(data.bookingNumber ?? doc.id),
          apartmentId: String(data.apartmentId ?? ''),
          apartmentName: String(data.apartmentName ?? ''),
          guestName: String(data.guestName ?? ''),
          guestIdNumber: String(data.guestIdNumber ?? ''),
          guestPhone: String(data.guestPhone ?? ''),
          guestEmail: String(data.guestEmail ?? ''),
          guestCount: Number(data.guestCount ?? 1),
          apartmentsCount: Number(data.apartmentsCount ?? 1),
          unitId: data.unitId ? String(data.unitId) : undefined,
          checkInDate: String(data.checkInDate ?? ''),
          checkOutDate: String(data.checkOutDate ?? ''),
          nights: Number(data.nights ?? 1),
          pricePerNight: Number(data.pricePerNight ?? 0),
          subtotal: Number(data.subtotal ?? 0),
          serviceFee: Number(data.serviceFee ?? 0),
          deposit: Number(data.deposit ?? 0),
          totalAmount: Number(data.totalAmount ?? 0),
          notes: data.notes ? String(data.notes) : undefined,
          status: String(data.status ?? 'pending'),
          paymentStatus: data.paymentStatus === 'paid' ? 'paid' : 'unpaid',
          createdAt: data.createdAt?.toDate?.()?.toISOString() || String(data.createdAt ?? new Date().toISOString()),
          updatedAt: data.updatedAt?.toDate?.()?.toISOString(),
          guestClientId: data.guestClientId ? String(data.guestClientId) : undefined,
          source: data.source ? String(data.source) : undefined,
        } as Booking);
      });

      const closures: ApartmentClosure[] = [];
      closuresSnap.forEach(doc => {
        const data = doc.data();
        closures.push({
          id: doc.id,
          apartmentId: String(data.apartmentId ?? ''),
          startDate: String(data.startDate ?? ''),
          endDate: String(data.endDate ?? ''),
          note: data.note ? String(data.note) : undefined,
          createdAt: data.createdAt?.toDate?.()?.toISOString() || String(data.createdAt ?? new Date().toISOString()),
        } as ApartmentClosure);
      });

      const newCheckIns = new Set<string>();
      const newCheckOuts = new Set<string>();
      const newClosures = new Map<string, Set<string>>();
      const tempAvailability = new Map<string, Map<string, ApartmentDayAvailability>>();

      // Track per-unit check-ins and check-outs
      const unitCheckIns = new Map<string, Set<string>>();
      const unitCheckOuts = new Map<string, Set<string>>();

      // Initialize structure
      apartments.forEach(aptId => {
        const unitIds = apartmentUnits[aptId] || ['unit-1', 'unit-2'];
        tempAvailability.set(aptId, new Map());
        unitIds.forEach(uId => {
          unitCheckIns.set(`${aptId}:${uId}`, new Set());
          unitCheckOuts.set(`${aptId}:${uId}`, new Set());
        });
      });

      // Process bookings - SMART UNIT ASSIGNMENT
      bookings.forEach(booking => {
        if (booking.status === 'cancelled' || booking.status === 'completed') return;
        const aptId = booking.apartmentId;
        if (!apartments.includes(aptId)) return;

        const checkIn = new Date(booking.checkInDate + 'T00:00:00');
        const checkOut = new Date(booking.checkOutDate + 'T00:00:00');
        const current = new Date(checkIn);

        const unitIds = apartmentUnits[aptId] || ['unit-1', 'unit-2'];
        let bookedUnitIds: string[] = [];
        
        if (booking.unitId && unitIds.includes(booking.unitId)) {
          bookedUnitIds = [booking.unitId];
        } else {
          // SMART ASSIGNMENT: distribute to least-loaded units
          const unitLoads: Record<string, number> = {};
          unitIds.forEach(uId => { unitLoads[uId] = 0; });
          
          const tempCurrent = new Date(checkIn);
          while (tempCurrent < checkOut) {
            const dateStr = toIsoDate(tempCurrent);
            const aptMap = tempAvailability.get(aptId);
            if (aptMap) {
              const dayData = aptMap.get(dateStr);
              if (dayData) {
                dayData.units.forEach((unitAvail, uId) => {
                  if (!unitAvail.available && unitAvail.hasCheckIn) {
                    unitLoads[uId]++;
                  }
                });
              }
            }
            tempCurrent.setDate(tempCurrent.getDate() + 1);
          }
          
          const sortedUnits = [...unitIds].sort((a, b) => unitLoads[a] - unitLoads[b]);
          bookedUnitIds = sortedUnits.slice(0, booking.apartmentsCount || 1);
        }

        newCheckIns.add(booking.checkInDate);
        newCheckOuts.add(booking.checkOutDate);

        // Track per-unit check-in/check-out dates
        bookedUnitIds.forEach(uId => {
          const key = `${aptId}:${uId}`;
          unitCheckIns.get(key)?.add(booking.checkInDate);
          unitCheckOuts.get(key)?.add(booking.checkOutDate);
        });

        while (current < checkOut) {
          const dateStr = toIsoDate(current);
          const aptMap = tempAvailability.get(aptId);
          if (aptMap) {
            let dayData = aptMap.get(dateStr);
            if (!dayData) {
              const unitsMap = new Map<string, UnitAvailability>();
              unitIds.forEach(uId => {
                unitsMap.set(uId, { unitId: uId, available: true, hasCheckIn: false, hasCheckOutOnly: false, hasTurnover: false });
              });
              dayData = {
                apartmentId: aptId,
                totalUnits: unitIds.length,
                availableUnits: unitIds.length,
                units: unitsMap,
                hasCheckIn: false,
                hasCheckOutOnly: false,
                hasTurnover: false,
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
            aptMap.set(dateStr, dayData);
          }
          current.setDate(current.getDate() + 1);
        }
      });

      // Process closures
      closures.forEach(c => {
        if (!c.startDate || !c.endDate) return;
        const aptId = c.apartmentId;
        if (!apartments.includes(aptId)) return;
        const dates = generateDateRangeArray(c.startDate, c.endDate);
        let aptClosureSet = newClosures.get(aptId);
        if (!aptClosureSet) {
          aptClosureSet = new Set();
          newClosures.set(aptId, aptClosureSet);
        }
        dates.forEach(dateStr => {
          aptClosureSet!.add(dateStr);
          const aptMap = tempAvailability.get(aptId);
          if (aptMap) {
            let dayData = aptMap.get(dateStr);
            const unitIds = apartmentUnits[aptId] || ['unit-1', 'unit-2'];
            if (!dayData) {
              const unitsMap = new Map<string, UnitAvailability>();
              unitIds.forEach(uId => {
                unitsMap.set(uId, { unitId: uId, available: false, hasCheckIn: false, hasCheckOutOnly: false, hasTurnover: false });
              });
              dayData = {
                apartmentId: aptId,
                totalUnits: unitIds.length,
                availableUnits: 0,
                units: unitsMap,
                hasCheckIn: false,
                hasCheckOutOnly: false,
                hasTurnover: false,
                isClosed: true
              };
            } else {
              dayData.units.forEach(unitAvail => {
                if (unitAvail.available) {
                  unitAvail.available = false;
                }
              });
              dayData.availableUnits = 0;
              dayData.hasCheckIn = false;
              dayData.hasCheckOutOnly = false,
              dayData.hasTurnover = false;
              dayData.isClosed = true;
            }
            aptMap.set(dateStr, dayData);
          }
        });
      });

      // Handle checkOut PER UNIT
      apartments.forEach(aptId => {
        const aptMap = tempAvailability.get(aptId);
        const unitIds = apartmentUnits[aptId] || ['unit-1', 'unit-2'];
        if (!aptMap) return;
        
        unitIds.forEach(uId => {
          const key = `${aptId}:${uId}`;
          const checkInDates = unitCheckIns.get(key) || new Set();
          const checkOutDates = unitCheckOuts.get(key) || new Set();
          
          checkOutDates.forEach(dateStr => {
            const hasCheckInSameDay = checkInDates.has(dateStr);
            let dayData = aptMap.get(dateStr);
            if (!dayData) {
              const unitsMap = new Map<string, UnitAvailability>();
              unitIds.forEach(uid => {
                unitsMap.set(uid, { unitId: uid, available: true, hasCheckIn: false, hasCheckOutOnly: false, hasTurnover: false });
              });
              dayData = {
                apartmentId: aptId,
                totalUnits: unitIds.length,
                availableUnits: unitIds.length,
                units: unitsMap,
                hasCheckIn: false,
                hasCheckOutOnly: false,
                hasTurnover: false,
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
            aptMap.set(dateStr, dayData);
          });
        });
      });

      if (mountedRef.current) {
        setAvailabilityMap(new Map(tempAvailability));
        setCheckIns(newCheckIns);
        setCheckOuts(newCheckOuts);
        setClosures(newClosures);
        setLoaded(true);
        setLoading(false);
      }
    } catch (err: any) {
      if (!mountedRef.current) return;
      console.error('Global availability fetch error:', err);
      setError('فشل في تحميل بيانات التوافر');
      setLoaded(true);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    fetchAndCompute();
    return () => { mountedRef.current = false; };
  }, [fetchAndCompute]);

  const refetch = useCallback(() => {
    fetchAndCompute();
  }, [fetchAndCompute]);

  const isDateAvailable = (dateStr: string, apartmentId: string): boolean => {
    const aptMap = availabilityMap.get(apartmentId);
    if (!aptMap) return true;
    const dayData = aptMap.get(dateStr);
    if (!dayData) return true;
    if (dayData.isClosed) return false;
    const hasCheckOutOnly = Array.from(dayData.units.values()).some(u => u.hasCheckOutOnly);
    return dayData.availableUnits > 0 || hasCheckOutOnly;
  };

  const getAvailableUnits = (dateStr: string, apartmentId: string): number => {
    const aptMap = availabilityMap.get(apartmentId);
    if (!aptMap) return 2;
    const dayData = aptMap.get(dateStr);
    if (!dayData) return 2;
    return dayData.availableUnits;
  };

  const getUnitAvailability = (dateStr: string, apartmentId: string, unitId: string): UnitAvailability | undefined => {
    const aptMap = availabilityMap.get(apartmentId);
    if (!aptMap) return undefined;
    const dayData = aptMap.get(dateStr);
    if (!dayData) return undefined;
    return dayData.units.get(unitId);
  };

  const hasCheckIn = (dateStr: string, apartmentId: string): boolean => {
    const aptMap = availabilityMap.get(apartmentId);
    if (!aptMap) return false;
    const dayData = aptMap.get(dateStr);
    return Array.from(dayData?.units.values() || []).some(u => u.hasCheckIn) === true;
  };

  const hasCheckOutOnly = (dateStr: string, apartmentId: string): boolean => {
    const aptMap = availabilityMap.get(apartmentId);
    if (!aptMap) return false;
    const dayData = aptMap.get(dateStr);
    return Array.from(dayData?.units.values() || []).some(u => u.hasCheckOutOnly) === true;
  };

  const hasTurnover = (dateStr: string, apartmentId: string): boolean => {
    const aptMap = availabilityMap.get(apartmentId);
    if (!aptMap) return false;
    const dayData = aptMap.get(dateStr);
    return Array.from(dayData?.units.values() || []).some(u => u.hasTurnover) === true;
  };

  const isClosed = (dateStr: string, apartmentId: string): boolean => {
    const aptMap = availabilityMap.get(apartmentId);
    if (!aptMap) return false;
    const dayData = aptMap.get(dateStr);
    return dayData?.isClosed === true;
  };

  return useMemo(() => ({
    loaded,
    loading,
    error,
    availabilityMap,
    checkIns,
    checkOuts,
    closures,
    refetch,
    isDateAvailable,
    getAvailableUnits,
    getUnitAvailability,
    hasCheckIn,
    hasCheckOutOnly,
    hasTurnover,
    isClosed
  }), [loaded, loading, error, availabilityMap, checkIns, checkOuts, closures, refetch]);
}