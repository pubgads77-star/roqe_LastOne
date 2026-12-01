import React, { useEffect, useMemo, useRef, useState, Component, ErrorInfo, ReactNode } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Loader2,
  Edit3,
  X,
  ArrowRightLeft,
  Calendar,
  Building2,
  User,
  AlertCircle,
} from 'lucide-react';
import { db, collection, query, where, orderBy, onSnapshot, doc, updateDoc, writeBatch, serverTimestamp } from '../lib/firebase';
import { useApartmentBookings, useApartmentClosures, useBlockedDates } from '../hooks';
import { APARTMENTS } from '../data/apartmentsData';
import { getTodayKSA, getCurrentYearKSA, getCurrentMonthKSA, getCalendarYears } from '../lib/dateUtils';

const ARABIC_MONTHS = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'
] as const;

const ARABIC_WEEKDAYS = [
  'الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'
] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toIsoDate(year: number, monthIndex: number, day: number): string {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

function parseIsoToUtcMs(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function diffDays(startIso: string, endIso: string): number {
  return Math.round((parseIsoToUtcMs(endIso) - parseIsoToUtcMs(startIso)) / 86400000);
}

function addDaysIso(iso: string, days: number): string {
  const ms = parseIsoToUtcMs(iso) + days * 86400000;
  const d = new Date(ms);
  return toIsoDate(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function getDaysInMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

interface Unit {
  id: string;
  name: string;
}

interface CalendarBooking {
  id: string;
  unitId: string;
  guestName: string;
  checkIn: string;
  checkOut: string;
  status: 'confirmed' | 'pending' | 'completed' | 'cancelled';
  bookingNumber: string;
}

const STATUS_COLORS = {
  confirmed: { bar: 'bg-[#1B6B46] text-[#FFF9F1] border border-[#145235]', badge: 'bg-[#FFF9F1]/95 text-[#1B6B46]' },
  pending: { bar: 'bg-[#FEF3C7] text-[#3A2522] border border-[#D9B85B] shadow-2xs', badge: 'bg-[#3A2522] text-[#FEF3C7]' },
  completed: { bar: 'bg-[#1E4068] text-[#FFF9F1] border border-[#16304F] shadow-xs', badge: 'bg-[#FFF9F1]/95 text-[#1E4068]' },
  cancelled: { bar: 'bg-[#9CA3AF] text-[#FFF9F1] border border-[#6B7280]', badge: 'bg-[#FFF9F1]/95 text-[#9CA3AF]' },
};

const ALL_UNITS: Unit[] = [
  { id: 'apt-01-unit-01', name: 'رقي 1' },
  { id: 'apt-01-unit-02', name: 'رقي 2' },
];

// Error Boundary for debugging React #310
interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

class BookingCalendarErrorBoundary extends Component<{ children: ReactNode; fallback?: ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: ReactNode; fallback?: ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    this.setState({ error, errorInfo });
    console.error('🔴 [BookingCalendarErrorBoundary] Caught error:', error);
    console.error('🔴 [BookingCalendarErrorBoundary] Component stack:', errorInfo.componentStack);
    console.error('🔴 [BookingCalendarErrorBoundary] Error message:', error.message);
    console.error('🔴 [BookingCalendarErrorBoundary] Error stack:', error.stack);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      return (
        <div className="min-h-screen bg-[#F3E2CC] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-8 max-w-md text-center border border-red-200 shadow-lg">
            <h2 className="font-alexandria text-xl font-bold text-[#570A1B] mb-2">خطأ في التقويم</h2>
            <p className="text-sm text-[#3A2522]/70 mb-4">{this.state.error?.message}</p>
            <details className="text-left text-xs text-red-600 bg-red-50 p-3 rounded max-h-60 overflow-auto">
              <summary className="font-bold mb-2">تفاصيل الخطأ</summary>
              <pre>{this.state.error?.stack}</pre>
              <hr className="my-2" />
              <pre>{this.state.errorInfo?.componentStack}</pre>
            </details>
            <button
              onClick={() => this.setState({ hasError: false, error: null, errorInfo: null })}
              className="mt-4 bg-[#570A1B] text-white px-6 py-2 rounded-lg font-alexandria font-bold hover:bg-[#84394A]"
            >
              محاولة مرة أخرى
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export const BookingCalendar: React.FC = () => {
  const renderCount = React.useRef(0);
  renderCount.current++;
  console.log(`🔄 [BookingCalendar] RENDER #${renderCount.current}`);

  const [selectedYear, setSelectedYear] = useState<number>(() => getCurrentYearKSA());
  const [selectedMonth, setSelectedMonth] = useState<number>(() => getCurrentMonthKSA());
  const [openDropdown, setOpenDropdown] = useState<'year' | 'month' | null>(null);
  const [isGroupExpanded, setIsGroupExpanded] = useState<boolean>(true);
  const [showEditBookingsModal, setShowEditBookingsModal] = useState(false);
  const [editBookingsLoading, setEditBookingsLoading] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const selectorContainerRef = useRef<HTMLDivElement | null>(null);
  const dayHeaderRefs = useRef<Record<number, HTMLDivElement | null>>({});

  // Real-time bookings for all apartments
  const { bookings: allBookings, loading: bookingsLoading } = useApartmentBookings(null);
  const { closures: allClosures, loading: closuresLoading } = useApartmentClosures(null);

  const daysInMonth = useMemo(() => {
    console.log('🔄 [BookingCalendar] useMemo: daysInMonth');
    try {
      const result = getDaysInMonth(selectedYear, selectedMonth);
      console.log('✅ [BookingCalendar] useMemo: daysInMonth done');
      return result;
    } catch (e) {
      console.error('🔴 [BookingCalendar] daysInMonth useMemo error:', e);
      throw e;
    }
  }, [selectedYear, selectedMonth]);
  const todayStr = getTodayKSA();

  // Dynamic years array for calendar navigation
  const availableYears = useMemo(() => {
    console.log('🔄 [BookingCalendar] useMemo: availableYears');
    try {
      const result = getCalendarYears();
      console.log('✅ [BookingCalendar] useMemo: availableYears done');
      return result;
    } catch (e) {
      console.error('🔴 [BookingCalendar] availableYears useMemo error:', e);
      throw e;
    }
  }, []);

  const monthDays = useMemo(() => {
    console.log('🔄 [BookingCalendar] useMemo: monthDays');
    try {
      const days = Array.from({ length: daysInMonth }, (_, idx) => {
        const dayNumber = idx + 1;
        const iso = toIsoDate(selectedYear, selectedMonth, dayNumber);
        const utcDay = new Date(Date.UTC(selectedYear, selectedMonth, dayNumber)).getUTCDay();
        const weekday = ARABIC_WEEKDAYS[utcDay];
        const isWeekend = utcDay === 5 || utcDay === 6;
        const isToday = iso === todayStr;
        const dayObj = { dayNumber, iso, weekday, isWeekend, isToday };
        return dayObj;
      });
      console.log('✅ [BookingCalendar] useMemo: monthDays done');
      return days;
    } catch (e) {
      console.error('🔴 [BookingCalendar] monthDays useMemo error:', e);
      throw e;
    }
  }, [selectedYear, selectedMonth, daysInMonth]);

  const monthStartIso = toIsoDate(selectedYear, selectedMonth, 1);
  const monthEndExclusiveIso = addDaysIso(monthStartIso, daysInMonth);

  const tableWidth = useMemo(() => {
    console.log('🔄 [BookingCalendar] useMemo: tableWidth');
    try {
      const result = `calc(var(--unit-w) + var(--col-w) * ${daysInMonth})`;
      console.log('✅ [BookingCalendar] useMemo: tableWidth done');
      return result;
    } catch (e) {
      console.error('🔴 [BookingCalendar] tableWidth useMemo error:', e);
      throw e;
    }
  }, [daysInMonth]);

  useEffect(() => {
    if (!openDropdown) return;
    const handleOutsideClick = (event: MouseEvent | TouchEvent) => {
      if (selectorContainerRef.current && !selectorContainerRef.current.contains(event.target as Node)) {
        setOpenDropdown(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenDropdown(null);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openDropdown]);

  useEffect(() => {
    const targetDay = selectedYear === 2026 && selectedMonth === 10 ? 15 : 1;
    const timer = window.setTimeout(() => {
      const el = dayHeaderRefs.current[targetDay];
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', inline: targetDay === 15 ? 'center' : 'start', block: 'nearest' });
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [selectedYear, selectedMonth]);

  const handleJumpToday = () => {
    setSelectedYear(getCurrentYearKSA());
    setSelectedMonth(getCurrentMonthKSA());
    window.setTimeout(() => {
      const el = dayHeaderRefs.current[new Date().getDate()];
      if (el) el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }, 80);
  };

  const handlePrevMonth = () => {
    if (selectedMonth === 0) {
      if (selectedYear > availableYears[0]) {
        setSelectedYear(y => y - 1);
        setSelectedMonth(11);
      }
    } else {
      setSelectedMonth(m => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (selectedMonth === 11) {
      if (selectedYear < availableYears[availableYears.length - 1]) {
        setSelectedYear(y => y + 1);
        setSelectedMonth(0);
      }
    } else {
      setSelectedMonth(m => m + 1);
    }
  };

  const isAtMinBound = selectedYear === availableYears[0] && selectedMonth === 0;
  const isAtMaxBound = selectedYear === availableYears[availableYears.length - 1] && selectedMonth === 11;

  // Transform Firestore bookings to calendar rows (رقي 1 / رقي 2). Effect limited to calendar display.
  const calendarBookings: CalendarBooking[] = useMemo(() => {
    const result: CalendarBooking[] = [];
    if (!Array.isArray(allBookings)) return result;
    const relevant = allBookings.filter((b) => b && b.apartmentId === 'apt-01' && b.status !== 'cancelled');
    const overlaps = (aStart: string, aEnd: string, bStart: string, bEnd: string) => aStart < bEnd && bStart < aEnd;
    const placed: { unitId: string; checkIn: string; checkOut: string }[] = [];

    relevant.forEach((b) => {
      const count = Number(b.apartmentsCount ?? 1);
      if (count >= 2) {
        (['apt-01-unit-01', 'apt-01-unit-02'] as const).forEach((unitId) => {
          result.push({
            id: `${String(b.id)}-${unitId}`,
            unitId,
            guestName: String(b.guestName ?? ''),
            checkIn: String(b.checkInDate ?? ''),
            checkOut: String(b.checkOutDate ?? ''),
            status: (b.status as any) ?? 'pending',
            bookingNumber: String(b.bookingNumber ?? b.id),
          });
          placed.push({ unitId, checkIn: String(b.checkInDate ?? ''), checkOut: String(b.checkOutDate ?? '') });
        });
      } else if (b.unitId === 'apt-01-unit-01' || b.unitId === 'apt-01-unit-02') {
        const unitId = b.unitId as string;
        result.push({
          id: `${String(b.id)}-${unitId}`,
          unitId,
          guestName: String(b.guestName ?? ''),
          checkIn: String(b.checkInDate ?? ''),
          checkOut: String(b.checkOutDate ?? ''),
          status: (b.status as any) ?? 'pending',
          bookingNumber: String(b.bookingNumber ?? b.id),
        });
        placed.push({ unitId, checkIn: String(b.checkInDate ?? ''), checkOut: String(b.checkOutDate ?? '') });
      }
    });

    relevant.forEach((b) => {
      const count = Number(b.apartmentsCount ?? 1);
      if (count !== 1) return;
      if (b.unitId === 'apt-01-unit-01' || b.unitId === 'apt-01-unit-02') return;
      const ci = String(b.checkInDate ?? '');
      const co = String(b.checkOutDate ?? '');
      const free1 = !placed.some((p) => p.unitId === 'apt-01-unit-01' && overlaps(p.checkIn, p.checkOut, ci, co));
      const free2 = !placed.some((p) => p.unitId === 'apt-01-unit-02' && overlaps(p.checkIn, p.checkOut, ci, co));
      const chosen = free1 ? 'apt-01-unit-01' : free2 ? 'apt-01-unit-02' : 'apt-01-unit-01';
      result.push({
        id: `${String(b.id)}-${chosen}`,
        unitId: chosen,
        guestName: String(b.guestName ?? ''),
        checkIn: ci,
        checkOut: co,
        status: (b.status as any) ?? 'pending',
        bookingNumber: String(b.bookingNumber ?? b.id),
      });
      placed.push({ unitId: chosen, checkIn: ci, checkOut: co });
    });

    return result;
  }, [allBookings]);

  const movableBookings = useMemo(() => {
    if (!Array.isArray(allBookings)) return [];
    return allBookings
      .filter((b) => b && b.apartmentId === 'apt-01' && (Number(b.apartmentsCount ?? 1) === 1) && b.status !== 'cancelled')
      .sort((a, b) => String(a.checkInDate).localeCompare(String(b.checkInDate)));
  }, [allBookings]);

  if (bookingsLoading || closuresLoading) {
    return (
      <div dir="rtl" className="min-h-screen bg-[#F3E2CC] text-[#3A2522] flex items-center justify-center">
        <div className="text-center space-y-4">
          <Loader2 className="w-12 h-12 border-4 border-[#C6A16B] border-t-[#570A1B] rounded-full animate-spin mx-auto" />
          <p className="font-alexandria text-lg text-[#570A1B]">جاري تحميل التقويم...</p>
        </div>
      </div>
    );
  }

const isUnitOccupied = (unitId: string, checkIn: string, checkOut: string, excludeBookingId?: string): boolean => {
    if (!Array.isArray(allBookings)) return false;
    console.log('🔍 [isUnitOccupied] Checking:', { unitId, checkIn, checkOut, excludeBookingId, allBookingsCount: allBookings.length });
    const result = allBookings.some((b) => {
      if (!b || b.id === excludeBookingId) return false;
      if (b.status === 'cancelled') return false;
      if (b.apartmentId !== 'apt-01') return false;
      const overlap = String(b.checkInDate) < checkOut && checkIn < String(b.checkOutDate);
      console.log('  📋 Booking:', { id: b.id, guestName: b.guestName, unitId: b.unitId, apartmentsCount: b.apartmentsCount, checkInDate: b.checkInDate, checkOutDate: b.checkOutDate, overlap });
      if (!overlap) return false;
      const count = Number(b.apartmentsCount ?? 1);
      if (count >= 2) return true;
      const bUnit = b.unitId === 'apt-01-unit-02' ? 'apt-01-unit-02' : 'apt-01-unit-01';
      const match = bUnit === unitId;
      console.log('  ✅ Conflict found:', { bUnit, unitId, match });
      return match;
    });
    console.log('🔍 [isUnitOccupied] Result:', result);
    return result;
  };

const moveBookingToUnit = async (booking: any, targetUnitId: string) => {
    setEditError(null);
    
    console.log('🚚 [moveBookingToUnit] Attempting move:', { 
      bookingId: booking.id, 
      guestName: booking.guestName, 
      currentUnitId: booking.unitId, 
      targetUnitId,
      bookingCheckIn: booking.checkInDate,
      bookingCheckOut: booking.checkOutDate,
      apartmentsCount: booking.apartmentsCount
    });
    
    // Check if target unit is occupied during the booking period
    const conflictBooking = allBookings.find(b => {
      if (!b || b.id === booking.id) return false;
      if (b.status === 'cancelled') return false;
      if (b.apartmentId !== 'apt-01') return false;
      const overlap = String(b.checkInDate) < booking.checkOutDate && booking.checkInDate < String(b.checkOutDate);
      console.log('  🔍 Checking conflict with:', { 
        otherId: b.id, 
        otherGuest: b.guestName, 
        otherUnitId: b.unitId, 
        otherApartmentsCount: b.apartmentsCount,
        otherCheckIn: b.checkInDate, 
        otherCheckOut: b.checkOutDate,
        overlap 
      });
      if (!overlap) return false;
      
      // If the other booking uses 2 units, it blocks both
      const otherCount = Number(b.apartmentsCount ?? 1);
      if (otherCount >= 2) {
        console.log('  ⚠️ Other booking uses 2+ units, blocks both');
        return true;
      }
      
      // Check if the other booking is in the target unit
      const bUnit = b.unitId === 'apt-01-unit-02' ? 'apt-01-unit-02' : 'apt-01-unit-01';
      const match = bUnit === targetUnitId;
      console.log('  🎯 Unit match:', { bUnit, targetUnitId, match });
      return match;
    });
    
    if (conflictBooking) {
      const targetLabel = targetUnitId === 'apt-01-unit-01' ? 'رقي 1' : 'رقي 2';
      const conflictUnit = conflictBooking.unitId === 'apt-01-unit-02' ? 'رقي 2' : 'رقي 1';
      const errorMsg = `تعذر تحويل الحجز: الشقة المستهدفة غير متاحة طوال فترة الحجز، أو يوجد تعارض مع حجز آخر. يرجى اختيار شقة أخرى. (التفاصيل: ${targetLabel} محجوزة بـ ${conflictBooking.guestName} - حجز ${conflictBooking.bookingNumber} في ${conflictUnit})`;
      console.log('  ❌ CONFLICT DETECTED:', { conflictBooking: conflictBooking.id, conflictGuest: conflictBooking.guestName, errorMsg });
      setEditError(errorMsg);
      return;
    }
    
    // Also check if this booking uses 2 units - can't move 2-unit bookings
    if ((booking.apartmentsCount || 1) >= 2) {
      console.log('  ⚠️ Booking uses 2+ units, cannot move');
      setEditError('تعذر تحويل الحجز: هذا الحجز يحتوي على شقتين ولا يمكن نقله بين الوحدات.');
      return;
    }
    
    setEditBookingsLoading(true);
    try {
      // Use writeBatch for atomic operation
      const batch = writeBatch(db);
      const bookingRef = doc(db, 'bookings', booking.id);
      batch.update(bookingRef, {
        unitId: targetUnitId,
        updatedAt: serverTimestamp()
      });
      
      await batch.commit();
      
      // Success message
      const targetLabel = targetUnitId === 'apt-01-unit-01' ? 'رقي 1' : 'رقي 2';
      console.log('  ✅ Move successful to', targetLabel);
      setEditError(null);
      // Show success toast
      alert(`تم تحويل الحجز بنجاح إلى ${targetLabel} ✓`);
    } catch (err: any) {
      console.error('Move booking error:', err);
      setEditError('فشل تحويل الحجز، يرجى المحاولة مرة أخرى.');
    } finally {
      setEditBookingsLoading(false);
    }
  };

  return (
    <BookingCalendarErrorBoundary
      fallback={<div className="min-h-screen bg-[#F3E2CC] flex items-center justify-center p-4"><div className="text-center p-4"><div className="text-red-600">خطأ في عرض التقويم</div><button onClick={() => window.location.reload()} className="mt-4 bg-[#570A1B] text-white px-4 py-2 rounded-lg">إعادة تحميل</button></div></div>}
    >
      <div dir="rtl" className="min-h-screen bg-[#F3E2CC] text-[#3A2522] flex flex-col overflow-x-clip">
        <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-6 pt-4 pb-6 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3 px-0.5">
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#570A1B]">
                تقويم الحجوزات
              </h1>
              <div className="w-9 h-[2px] bg-[#C6A16B] rounded-full mt-1" />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => { setEditError(null); setShowEditBookingsModal(true); }}
                className="min-h-[36px] px-3 sm:px-3.5 rounded-lg border border-[#570A1B]/30 bg-[#570A1B] text-[#FFF9F1] hover:bg-[#6b0d22] active:scale-[0.98] transition-all text-[11px] sm:text-xs font-bold font-alexandria whitespace-nowrap shadow-sm flex items-center gap-1.5"
              >
                <Edit3 className="w-3.5 h-3.5 text-[#C6A16B]" />
                <span>تعديل الحجوزات</span>
              </button>
              <button
                type="button"
                onClick={handleJumpToday}
                className="min-h-[36px] px-3.5 rounded-lg border border-[#C6A16B]/55 bg-[#FFF9F1] hover:bg-[#F7EBDA] active:scale-[0.98] transition-all text-xs font-semibold text-[#570A1B] whitespace-nowrap shrink-0"
              >
                اليوم
              </button>
            </div>
          </div>

          <section
            ref={selectorContainerRef}
            aria-label="اختيار السنة والشهر"
            className="bg-[#FFF9F1] rounded-xl border border-[#C6A16B]/40 shadow-xs p-2 sm:p-2.5 relative z-25"
          >
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handlePrevMonth}
                disabled={isAtMinBound}
                aria-label="الشهر السابق"
                className="h-10 w-9 rounded-lg border border-[#C6A16B]/45 bg-[#F3E2CC]/50 text-[#570A1B] flex items-center justify-center shrink-0 hover:bg-[#F3E2CC] disabled:opacity-35 disabled:pointer-events-none transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              <div className="relative flex-1 min-w-0">
                <button
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={openDropdown === 'month'}
                  onClick={() => setOpenDropdown(prev => prev === 'month' ? null : 'month')}
                  className={`w-full h-10 px-2.5 rounded-lg border flex items-center justify-between gap-1.5 text-right transition-all ${
                    openDropdown === 'month'
                      ? 'bg-[#570A1B] text-[#FFF9F1] border-[#570A1B]'
                      : 'bg-[#F3E2CC]/45 text-[#3A2522] border-[#C6A16B]/45 hover:bg-[#F3E2CC]/75'
                  }`}
                >
                  <span className="font-display text-xs font-bold truncate">
                    {ARABIC_MONTHS[selectedMonth]}
                  </span>
                  <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${openDropdown === 'month' ? 'rotate-180 text-[#C6A16B]' : 'text-[#570A1B]'}`} />
                </button>

                {openDropdown === 'month' && (
                  <div role="listbox" aria-label="قائمة الشهور" className="absolute top-full mt-1.5 right-0 left-0 z-40 bg-[#FFF9F1] rounded-xl border border-[#C6A16B]/65 shadow-xl overflow-hidden">
                    <div className="max-h-[250px] overflow-y-auto luxury-scroll divide-y divide-[#C6A16B]/15">
                      {ARABIC_MONTHS.map((monthName, idx) => {
                        const isSelected = selectedMonth === idx;
                        const exactDays = getDaysInMonth(selectedYear, idx);
                        const dayCountClass = isSelected ? 'text-[#F3E2CC]/85' : 'text-[#6E504B]';
                        const monthNumClass = isSelected ? 'text-[#C6A16B]' : 'text-[#6E504B]';
                        const btnClass = isSelected ? 'bg-[#570A1B] text-[#FFF9F1]' : 'text-[#3A2522] hover:bg-[#F3E2CC]/65';
                        return (
                          <button key={monthName} type="button" role="option" aria-selected={isSelected} onClick={() => { setSelectedMonth(idx); setOpenDropdown(null); }} className={`w-full min-h-[40px] px-3 py-1.5 flex items-center justify-between gap-2 text-right transition-colors ${btnClass}`}>
                            <div className="flex items-center gap-2 min-w-0">
                              <span className={`text-[10px] tabular-nums w-4 shrink-0 ${monthNumClass}`}>{pad2(idx + 1)}</span>
                              <span className="text-xs font-semibold truncate">{monthName}</span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <span className={`text-[10px] tabular-nums ${dayCountClass}`}>{exactDays} يوم</span>
                              {isSelected && <Check className="w-3 h-3 text-[#C6A16B]" />}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="relative w-[96px] sm:w-[116px] shrink-0">
                <button type="button" aria-haspopup="listbox" aria-expanded={openDropdown === 'year'} onClick={() => setOpenDropdown(prev => prev === 'year' ? null : 'year')} className={`w-full h-10 px-2.5 rounded-lg border flex items-center justify-between gap-1 text-right transition-all ${openDropdown === 'year' ? 'bg-[#570A1B] text-[#FFF9F1] border-[#570A1B]' : 'bg-[#F3E2CC]/45 text-[#3A2522] border-[#C6A16B]/45 hover:bg-[#F3E2CC]/75'}`}>
                  <span className="font-display text-xs font-bold tabular-nums">{selectedYear}</span>
                  <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${openDropdown === 'year' ? 'rotate-180 text-[#C6A16B]' : 'text-[#570A1B]'}`} />
                </button>
                {openDropdown === 'year' && (
                  <div role="listbox" aria-label="قائمة السنوات" className="absolute top-full mt-1.5 right-0 left-0 z-40 bg-[#FFF9F1] rounded-xl border border-[#C6A16B]/65 shadow-xl overflow-hidden divide-y divide-[#C6A16B]/15">
                    {availableYears.map(year => {
                      const isSelected = selectedYear === year;
                      return <button key={year} type="button" role="option" aria-selected={isSelected} onClick={() => { setSelectedYear(year); setOpenDropdown(null); }} className={`w-full min-h-[40px] px-3 py-1.5 flex items-center justify-between gap-1 text-right transition-colors ${isSelected ? 'bg-[#570A1B] text-[#FFF9F1]' : 'text-[#3A2522] hover:bg-[#F3E2CC]/65'}`}><span className="font-display text-xs font-bold tabular-nums">{year}</span>{isSelected && <Check className="w-3 h-3 text-[#C6A16B]" />}</button>;
                    })}
                  </div>
                )}
              </div>

              <button type="button" onClick={handleNextMonth} disabled={isAtMaxBound} aria-label="الشهر التالي" className="h-10 w-9 rounded-lg border border-[#C6A16B]/45 bg-[#F3E2CC]/50 text-[#570A1B] flex items-center justify-center shrink-0 hover:bg-[#F3E2CC] disabled:opacity-35 disabled:pointer-events-none transition-colors">
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>
          </section>

          <section aria-label="جدول حجوزات رقي للشقق الفندقية" className="bg-[#FFF9F1] rounded-xl border border-[#C6A16B]/45 shadow-xs overflow-hidden flex flex-col">
            <div className="overflow-x-auto luxury-scroll relative [--col-w:48px] sm:[--col-w:58px] md:[--col-w:66px] [--unit-w:84px] sm:[--unit-w:122px]">
              <div style={{ width: tableWidth }} className="flex flex-col">
                <div className="flex items-stretch border-b border-[#C6A16B]/35 bg-[#F7EBDA]">
                  <div style={{ width: 'var(--unit-w)' }} className="sticky right-0 z-20 shrink-0 bg-[#570A1B] text-[#FFF9F1] border-l border-[#C6A16B]/50 flex items-center justify-center px-1.5 py-2">
                    <span className="font-display text-[11px] sm:text-xs font-semibold">الوحدة</span>
                  </div>
                  <div className="flex">
{monthDays.map(day => (
                      <div key={day.iso} ref={el => { dayHeaderRefs.current[day.dayNumber] = el; }} style={{ width: 'var(--col-w)' }} className={`shrink-0 border-l-2 border-[#C6A16B]/40 py-1.5 px-0.5 flex flex-col items-center justify-center gap-0.5 text-center ${day.isToday ? 'bg-[#570A1B]/10' : day.isWeekend ? 'bg-[#F3E2CC]/55' : 'bg-[#F7EBDA]'}`}>
                        <span className={`text-[9px] sm:text-[10px] leading-tight truncate max-w-full ${day.isToday ? 'text-[#570A1B] font-bold' : 'text-[#6E504B] font-medium'}`}>{day.weekday}</span>
                        <span className={`tabular-nums text-[11px] sm:text-xs font-bold leading-none px-2 py-0.5 rounded-md ${day.isToday ? 'bg-[#570A1B] text-[#FFF9F1]' : 'text-[#3A2522]'}`}>{day.dayNumber}</span>
                        <span className="text-[8px] sm:text-[9px] text-[#6E504B]/80 leading-none">{ARABIC_MONTHS[selectedMonth]}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex items-stretch border-b border-[#C6A16B]/30 bg-[#F3E2CC]/65">
                  <button type="button" onClick={() => setIsGroupExpanded(prev => !prev)} style={{ width: 'var(--unit-w)' }} className="sticky right-0 z-20 shrink-0 bg-[#F3E2CC] border-l border-[#C6A16B]/40 px-2 py-2 flex items-center justify-between gap-1 text-right hover:bg-[#edd7ba] transition-colors">
                    <span className="font-display text-[10px] sm:text-xs font-bold text-[#570A1B] leading-tight truncate">رقي للشقق الفندقية</span>
                    {isGroupExpanded ? <ChevronUp className="w-3.5 h-3.5 text-[#570A1B] shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 text-[#570A1B] shrink-0" />}
                  </button>
                  <div className="flex-1 flex items-center px-2.5 text-[10px] text-[#6E504B] tabular-nums"><span>{ARABIC_MONTHS[selectedMonth]} {selectedYear} · {daysInMonth} يوماً</span></div>
                </div>

                {isGroupExpanded && ALL_UNITS.map((unit, unitIndex) => {
                  const unitBookingsForMonth = calendarBookings.filter(
                    b => b.unitId === unit.id && b.checkOut >= monthStartIso && b.checkIn < monthEndExclusiveIso
                  );

return (
                    <div key={unit.id} className={`flex items-stretch ${unitIndex < ALL_UNITS.length - 1 ? 'border-b-2 border-[#C6A16B]/50' : ''}`}>
                      <div style={{ width: 'var(--unit-w)' }} className="sticky right-0 z-20 shrink-0 bg-[#FFF9F1] border-l-2 border-[#C6A16B]/50 px-2.5 py-2 flex items-center justify-start min-h-[52px]">
                        <span className="text-xs sm:text-sm font-bold text-[#3A2522] truncate">{unit.name}</span>
                      </div>
                      <div style={{ width: `calc(var(--col-w) * ${daysInMonth})` }} className="relative flex items-stretch min-h-[52px]">
                        {monthDays.map(day => (
                          <div key={day.iso} style={{ width: 'var(--col-w)' }} className={`shrink-0 border-l-2 border-[#C6A16B]/40 ${day.isToday ? 'bg-[#570A1B]/[0.06]' : day.isWeekend ? 'bg-[#F3E2CC]/30' : 'bg-[#FFF9F1]'}`} />
                        ))}
                        <div className="absolute inset-0 pointer-events-none">
{unitBookingsForMonth.map(booking => {
                            const bStatus = String(booking.status ?? 'confirmed');
                            const bCheckIn = String(booking.checkIn ?? '');
                            const bCheckOut = String(booking.checkOut ?? '');
                            const bId = String(booking.id ?? '');
                            const bGuestName = String(booking.guestName ?? '');

                            const isCheckoutOnly = bCheckOut === monthStartIso;
                            const rawStart = diffDays(monthStartIso, bCheckIn);
                            const rawEnd = diffDays(monthStartIso, bCheckOut) - 1; // checkOut is exclusive (guest leaves 13:00, next arrives 16:00)
                            const clampedStart = Math.max(0, rawStart);
                            const clampedEnd = Math.min(daysInMonth - 1, rawEnd);

                            let spanDays: number;
                            if (isCheckoutOnly) {
                              spanDays = 0;
                            } else {
                              spanDays = clampedEnd - clampedStart + 1;
                              if (spanDays <= 0) return null;
                            }

                            const continuesFromPrev = rawStart < 0 || isCheckoutOnly;
                            const continuesToNext = bCheckOut >= monthEndExclusiveIso;
                            const colors = STATUS_COLORS[bStatus as keyof typeof STATUS_COLORS] || STATUS_COLORS.confirmed;
                            const barStyle = colors.bar;
                            const badgeStyle = colors.badge;
                            const radiusClass = `${continuesFromPrev ? 'rounded-r-xs' : 'rounded-r-lg'} ${continuesToNext ? 'rounded-l-xs' : 'rounded-l-lg'}`;

                            const startOffset = continuesFromPrev ? 0 : 0.5;
                            const endOffset = continuesToNext ? 0 : 0.5;
                            const effectiveSpan = isCheckoutOnly ? 0.5 : Math.max(1, spanDays - startOffset + endOffset);
                            const rightPos = isCheckoutOnly ? 0 : clampedStart + startOffset; // half-cell offset for 16:00 check-in
                            
                            return (
                              <div key={bId} style={{ right: `calc(${rightPos} * var(--col-w) + 2px)`, width: `calc(${effectiveSpan} * var(--col-w) - 4px)` }} className={`absolute top-1.5 bottom-1.5 px-2 flex items-center justify-between gap-1 ${barStyle} ${radiusClass}`}>
<span className="text-[10px] sm:text-[11px] font-semibold truncate">{bGuestName}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="px-3 py-2 bg-[#F7EBDA] border-t border-[#C6A16B]/25 flex flex-wrap items-center gap-4 text-[10px] sm:text-[11px] text-[#3A2522]">
              <div className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-[#1B6B46] border border-[#145235] inline-block" /><span>مؤكد</span></div>
              <div className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-[#FEF3C7] border border-[#D9B85B] inline-block" /><span>بانتظار التأكيد</span></div>
              <div className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-[#1E4068] border border-[#16304F] inline-block" /><span>مكتمل</span></div>
              <div className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-[#9CA3AF] border border-[#6B7280] inline-block" /><span>ملغي</span></div>
            </div>
          </section>
        </main>

        {showEditBookingsModal && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#3A2522]/60 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="تعديل الحجوزات">
            <div className="w-full sm:max-w-lg bg-[#FFF9F1] rounded-t-[28px] sm:rounded-[28px] border-t-2 sm:border-2 border-[#C6A16B] shadow-2xl max-h-[92dvh] sm:max-h-[88vh] flex flex-col overflow-hidden">
              <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-[#C6A16B]/30 bg-gradient-to-b from-[#FFF9F1] to-[#F7EBDA]/70 sticky top-0 z-10">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#570A1B] to-[#3a0511] text-[#C6A16B] flex items-center justify-center border border-[#C6A16B]/60 shadow-md shrink-0">
                      <ArrowRightLeft className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-alexandria font-bold text-lg sm:text-xl text-[#570A1B] leading-tight">تعديل الحجوزات</h2>
                      <p className="text-[11px] sm:text-xs text-[#3A2522]/70 mt-0.5">
                        حجوزات وحدة واحدة فقط · {movableBookings.length} حجز
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => { setShowEditBookingsModal(false); setEditError(null); }}
                    className="p-2 rounded-full hover:bg-[#F3E2CC] text-[#570A1B] transition-colors shrink-0"
                    aria-label="إغلاق"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <p className="text-[11px] sm:text-xs text-[#3A2522]/75 mt-3 leading-relaxed bg-[#FFF9F1]/80 border border-[#C6A16B]/20 rounded-xl px-3 py-2">
                  انقل الحجز بين <span className="font-bold text-[#570A1B]">رقي 1</span> و <span className="font-bold text-[#570A1B]">رقي 2</span> ليظهر في المكان الصحيح داخل تقويم الحجوزات.
                </p>
                {editError && (
                  <div className="mt-3 flex items-start gap-2 text-[11px] sm:text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{editError}</span>
                  </div>
                )}
              </div>

              <div className="flex-1 overflow-y-auto luxury-scroll p-3 sm:p-4 space-y-3">
                {movableBookings.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-10 px-4 text-center">
                    <div className="w-16 h-16 rounded-2xl bg-[#F3E2CC] border border-[#C6A16B]/30 flex items-center justify-center mb-4">
                      <Building2 className="w-8 h-8 text-[#C6A16B]" />
                    </div>
                    <p className="font-alexandria font-bold text-base text-[#570A1B] mb-1">لا توجد حجوزات قابلة للنقل</p>
                    <p className="text-sm text-[#3A2522]/65 leading-relaxed max-w-xs">تظهر هنا الحجوزات الفردية (عدد الوحدات = 1) فقط.</p>
                  </div>
                ) : (
                  movableBookings.map((booking) => {
                    const currentUnitId = booking.unitId === 'apt-01-unit-02' ? 'apt-01-unit-02' : 'apt-01-unit-01';
                    const targetUnitId = currentUnitId === 'apt-01-unit-01' ? 'apt-01-unit-02' : 'apt-01-unit-01';
                    const currentLabel = currentUnitId === 'apt-01-unit-01' ? 'رقي 1' : 'رقي 2';
                    const targetLabel = targetUnitId === 'apt-01-unit-01' ? 'رقي 1' : 'رقي 2';
                    const conflict = isUnitOccupied(targetUnitId, String(booking.checkInDate), String(booking.checkOutDate), booking.id);
                    const statusLabel = booking.status === 'confirmed' ? 'مؤكد' : booking.status === 'pending' ? 'بانتظار التأكيد' : booking.status === 'completed' ? 'مكتمل' : 'ملغي';
                    const statusClass = booking.status === 'confirmed' ? 'bg-emerald-100 text-emerald-800 border-emerald-200' : booking.status === 'pending' ? 'bg-amber-100 text-amber-800 border-amber-200' : booking.status === 'completed' ? 'bg-blue-100 text-blue-800 border-blue-200' : 'bg-gray-100 text-gray-700 border-gray-200';
                    return (
                      <div key={booking.id} className="bg-white/80 border border-[#C6A16B]/35 rounded-2xl p-3.5 sm:p-4 shadow-sm">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap mb-1.5">
                              <span className="font-alexandria font-bold text-[15px] sm:text-base text-[#570A1B] truncate">{String(booking.guestName || '—')}</span>
                              <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${statusClass}`}>{statusLabel}</span>
                            </div>
                            <div className="space-y-1 text-[11px] sm:text-xs text-[#3A2522]/75">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <Calendar className="w-3.5 h-3.5 text-[#C6A16B]" />
                                <span className="font-medium tabular-nums">{booking.checkInDate} → {booking.checkOutDate}</span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <User className="w-3.5 h-3.5 text-[#C6A16B]" />
                                <span>{Number(booking.guestCount ?? 0)} ضيف</span>
                                <span className="text-[#C6A16B]/60">•</span>
                                <span className="truncate">{String(booking.apartmentName || 'رُقِيّ')}</span>
                              </div>
                            </div>
                          </div>
                          <div className="shrink-0 text-left">
                            <span className="block text-[10px] text-[#3A2522]/55 mb-1">الوحدة الحالية</span>
                            <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#570A1B] text-[#FFF9F1] text-xs font-bold border border-[#C6A16B]/40">{currentLabel}</span>
                          </div>
                        </div>

                        <div className="mt-3 pt-3 border-t border-[#C6A16B]/20 flex flex-col sm:flex-row sm:items-center gap-2.5">
                          <div className="flex items-center gap-2 text-[11px] text-[#3A2522]/70 flex-1">
                            <span className="font-semibold text-[#570A1B]">{currentLabel}</span>
                            <ArrowRightLeft className="w-3.5 h-3.5 text-[#C6A16B]" />
                            <span className="font-semibold text-[#C6A16B]">{targetLabel}</span>
                            {conflict && <span className="text-red-600 font-medium mr-auto">الوحدة الأخرى محجوزة بهذه الفترة</span>}
                          </div>
                          <button
                            type="button"
                            onClick={() => moveBookingToUnit(booking, targetUnitId)}
                            disabled={editBookingsLoading || conflict}
                            className={`w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-xl font-alexandria font-bold text-sm transition-all flex items-center justify-center gap-2 shadow-sm ${
                              conflict
                                ? 'bg-gray-100 text-gray-400 border border-gray-200 cursor-not-allowed'
                                : 'bg-gradient-to-l from-[#570A1B] to-[#6b0d22] hover:from-[#6b0d22] hover:to-[#570A1B] text-[#FFF9F1] border border-[#C6A16B]/30 active:scale-[0.99]'
                            } disabled:opacity-60`}
                          >
                            {editBookingsLoading ? (
                              <>
                                <Loader2 className="w-4 h-4 animate-spin" />
                                <span>جاري النقل...</span>
                              </>
                            ) : (
                              <>
                                <ArrowRightLeft className="w-4 h-4 text-[#C6A16B]" />
                                <span>نقل إلى {targetLabel}</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="p-3 sm:p-4 border-t border-[#C6A16B]/25 bg-[#F7EBDA]/50">
                <button
                  type="button"
                  onClick={() => { setShowEditBookingsModal(false); setEditError(null); }}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-white text-[#570A1B] border border-[#C6A16B]/40 hover:bg-[#FFF9F1] font-alexandria font-bold text-sm transition-colors"
                >
                  إغلاق
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </BookingCalendarErrorBoundary>
  );
};
