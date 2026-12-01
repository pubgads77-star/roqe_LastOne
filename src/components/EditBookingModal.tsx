import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  X, 
  CheckCircle, 
  AlertCircle, 
  Calendar as CalendarIcon,
  User, 
  Phone, 
  ShieldCheck,
  Users,
  Loader2,
  Save,
  AlertTriangle,
  Building2,
  DollarSign
} from 'lucide-react';
import { Booking } from '../data/apartmentsData';
import { LoadingScreen } from './LoadingScreen';
import { db, doc, updateDoc, serverTimestamp } from '../lib/firebase';

interface EditBookingModalProps {
  booking: Booking | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: () => void;
  allBookings: Booking[];
}

export const EditBookingModal: React.FC<EditBookingModalProps> = ({
  booking,
  isOpen,
  onClose,
  onSave,
  allBookings
}) => {
  const [showLoading, setShowLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>('');
  const [success, setSuccess] = useState<string>('');

  const [guestName, setGuestName] = useState('');
  const [guestIdNumber, setGuestIdNumber] = useState('');
  const [phoneCountryCode, setPhoneCountryCode] = useState('966');
  const [phoneLocal, setPhoneLocal] = useState('');
  const [guestCount, setGuestCount] = useState(1);
  const [checkInDate, setCheckInDate] = useState('');
  const [checkOutDate, setCheckOutDate] = useState('');
  const [totalPrice, setTotalPrice] = useState<number | ''>('');
  const [priceManuallyEdited, setPriceManuallyEdited] = useState(false);

  const originalBookingRef = useRef<Booking | null>(null);

// Normalize unitId to standard format (apt-01-unit-01 / apt-01-unit-02)
  // Handles legacy formats like 'unit-1', 'unit-2', 'apt-01-unit-1', '1', '2', etc.
  const normalizeUnitId = (unitId: string | undefined): string | null => {
    if (!unitId) return null;
    const lower = unitId.toLowerCase().trim();
    // Direct matches for standard format
    if (lower === 'apt-01-unit-01' || lower === 'apt-01-unit-02') return lower;
    // Unit 1 variants - exact patterns only
    if (lower === 'unit-1' || lower === 'unit1' || lower === 'unit 1' || lower === 'u1' || lower === '1' || lower === 'apt-01-unit-1' || lower === 'apt-01-unit01') {
      return 'apt-01-unit-01';
    }
    // Unit 2 variants - exact patterns only
    if (lower === 'unit-2' || lower === 'unit2' || lower === 'unit 2' || lower === 'u2' || lower === '2' || lower === 'apt-01-unit-2' || lower === 'apt-01-unit02') {
      return 'apt-01-unit-02';
    }
    // If it contains 'unit' and ends with '1' (not '10', '11', etc.) -> unit 1
    if (lower.includes('unit') && (lower.endsWith('1') || lower.endsWith('-1') || lower.endsWith(' 1'))) return 'apt-01-unit-01';
    // If it contains 'unit' and ends with '2' -> unit 2
    if (lower.includes('unit') && (lower.endsWith('2') || lower.endsWith('-2') || lower.endsWith(' 2'))) return 'apt-01-unit-02';
    return null; // Unknown format - don't guess
  };

  // Helper to get the two unit IDs for apt-01
  const APARTMENT_UNIT_IDS = ['apt-01-unit-01', 'apt-01-unit-02'] as const;
  const getUnitLabel = (unitId: string) => unitId === 'apt-01-unit-01' ? 'رُقِيّ 1' : unitId === 'apt-01-unit-02' ? 'رُقِيّ 2' : 'الشقة';

  // Get identifiers for this booking
  const rawBookingUnitId = booking?.unitId;
  const bookingUnitId = normalizeUnitId(rawBookingUnitId);
  const bookingApartmentId = booking?.apartmentId;

  // Filter bookings for the same apartment (excluding cancelled/completed)
  // If both bookings have unitId, they must match (after normalization); if either lacks unitId, include for safety
  const relevantBookings = useMemo(() => {
    if (!booking) return [];
    return allBookings.filter(b => 
      b.id !== booking.id &&
      b.status !== 'cancelled' &&
      b.status !== 'completed' &&
      b.apartmentId === bookingApartmentId &&
      (!bookingUnitId || !normalizeUnitId(b.unitId) || normalizeUnitId(b.unitId) === bookingUnitId)
    );
  }, [allBookings, booking, bookingUnitId, bookingApartmentId]);

  // Find the next booking after the current check-out date
  const nextBooking = useMemo(() => {
    if (!booking) return null;
    const currentCheckOut = new Date(checkOutDate || booking.checkOutDate);
    const futureBookings = relevantBookings
      .filter(b => new Date(b.checkInDate) >= currentCheckOut)
      .sort((a, b) => new Date(a.checkInDate).getTime() - new Date(b.checkInDate).getTime());
    return futureBookings[0] || null;
  }, [relevantBookings, booking, checkOutDate]);

  // Handle opening - show loading for 3 seconds then show modal
  useEffect(() => {
    if (isOpen && booking) {
      setShowLoading(true);
      setShowModal(false);
      setError('');
      setSuccess('');
      setSaving(false);
      
      // Store original booking for validation
      originalBookingRef.current = { ...booking };
      
      // Initialize form fields
      setGuestName(booking.guestName);
      setGuestIdNumber(booking.guestIdNumber);
      
      const normalizedPhone = booking.guestPhone.replace(/^\+/, '');
      const countryCode = normalizedPhone.substring(0, 3);
      const localNumber = normalizedPhone.substring(3);
      setPhoneCountryCode(countryCode || '966');
      setPhoneLocal(localNumber);
      
      setGuestCount(booking.guestCount);
      setCheckInDate(booking.checkInDate);
      setCheckOutDate(booking.checkOutDate);
      setTotalPrice(booking.totalAmount);
      setPriceManuallyEdited(false);
      
      const timer = setTimeout(() => {
        setShowLoading(false);
        setShowModal(true);
      }, 3000);
      
      return () => clearTimeout(timer);
    } else {
      setShowLoading(false);
      setShowModal(false);
    }
  }, [isOpen, booking]);

// Date validation
  const validateDates = (): string | null => {
    if (!originalBookingRef.current) return null;
    if (!checkInDate || !checkOutDate) return null;
    
    const original = originalBookingRef.current;
    const today = new Date().toISOString().split('T')[0];
    
    // Check-out must be after check-in (at least 1 night)
    if (checkOutDate <= checkInDate) {
      return 'تاريخ المغادرة يجب أن يكون بعد تاريخ الوصول بيوم على الأقل';
    }

// Determine which unit(s) this booking uses
    const isTwoApartmentBooking = (original.apartmentsCount || 1) === 2;
    const rawBookingUnitId = original.unitId;
    let bookingUnitId = normalizeUnitId(rawBookingUnitId); // e.g., 'apt-01-unit-01' or 'apt-01-unit-02' for single unit bookings
    
    // Get ALL bookings for the same apartment (apt-01), excluding cancelled/completed and self
    const allApartmentBookings = allBookings.filter(b => 
      b.id !== original.id &&
      b.status !== 'cancelled' &&
      b.status !== 'completed' &&
      b.apartmentId === original.apartmentId
    );

    // NOTE: We do NOT infer unitId from overlapping bookings because two different units
    // can have bookings on the same dates. If unitId is unknown, we use fallback mode
    // which checks both units and only errors if BOTH are unavailable.
    
    // For each unit this booking uses, get conflicting bookings
    const unitsToCheck = isTwoApartmentBooking 
      ? APARTMENT_UNIT_IDS 
      : (bookingUnitId ? [bookingUnitId] : []);
    
    // Track if we're in fallback mode (couldn't determine unit for single-apartment booking)
    const isFallbackMode = !isTwoApartmentBooking && !bookingUnitId;
    
    // If no unitId for single booking (legacy), check each unit separately
    // but only flag conflicts with bookings in the SAME unit (matching normalized unitId) 
    // or other legacy bookings (no unitId) ONLY when current booking also has no unitId.
    // Ignore bookings with DIFFERENT unitId.
    const unitsBookings = unitsToCheck.length > 0 
      ? unitsToCheck.map(unitId => ({
          unitId,
          bookings: allApartmentBookings.filter(b => {
            const bUnitId = normalizeUnitId(b.unitId);
            // Match if same normalized unit, or both have no unitId (legacy)
            return bUnitId === unitId || (!bUnitId && !bookingUnitId);
          })
        }))
      : APARTMENT_UNIT_IDS.map(unitId => ({
          unitId,
          bookings: allApartmentBookings.filter(b => {
            const bUnitId = normalizeUnitId(b.unitId);
            // In fallback mode: ONLY include bookings EXPLICITLY assigned to this unit
            // Ignore legacy bookings (no unitId) to prevent cross-unit false conflicts
            return bUnitId === unitId;
          })
        }));

    // Check each unit for conflicts
    // In fallback mode (unknown unit), collect conflicts from all units and only error if ALL units have conflicts
    const conflicts: { unitId: string; unitLabel: string; message: string }[] = [];
    
    for (const { unitId, bookings: unitBookings } of unitsBookings) {
      const unitLabel = getUnitLabel(unitId);
      
      // Check if the PROPOSED DATE RANGE [checkInDate, checkOutDate) overlaps with any booking in this unit
      // Overlap condition: newCheckIn < existingCheckOut AND existingCheckIn < newCheckOut
      // Using STRICT inequality allows back-to-back: checkOut == nextCheckIn (guest leaves 13:00, new guest arrives 16:00)
      const overlapBooking = unitBookings.find(b => 
        checkInDate < b.checkOutDate && b.checkInDate < checkOutDate
      );
      
      if (overlapBooking) {
        // Determine if it's check-in or check-out conflict for better error message
        const isCheckInConflict = checkInDate >= overlapBooking.checkInDate && checkInDate < overlapBooking.checkOutDate;
        const isCheckOutConflict = checkOutDate > overlapBooking.checkInDate && checkOutDate <= overlapBooking.checkOutDate;
        
        let message: string;
        if (isCheckInConflict && isCheckOutConflict) {
          message = `فترة الإقامة المقترحة (${checkInDate} → ${checkOutDate}) تتعارض مع حجز موجود في ${unitLabel}: ${overlapBooking.bookingNumber} (${overlapBooking.guestName}: ${overlapBooking.checkInDate} → ${overlapBooking.checkOutDate}).`;
        } else if (isCheckInConflict) {
          message = `تاريخ الوصول (${checkInDate}) محجوز بالفعل في ${unitLabel} للحجز ${overlapBooking.bookingNumber} (${overlapBooking.guestName}: ${overlapBooking.checkInDate} → ${overlapBooking.checkOutDate}). يجب اختيار تاريخ فارغ أو يوم مغادرة حجز آخر.`;
        } else if (isCheckOutConflict) {
          message = `تاريخ المغادرة (${checkOutDate}) يتعارض مع حجز قادم في ${unitLabel}: ${overlapBooking.bookingNumber} (${overlapBooking.guestName}: ${overlapBooking.checkInDate} → ${overlapBooking.checkOutDate}). الحد الأقصى للمغادرة: ${overlapBooking.checkInDate} (تاريخ وصول الحجز التالي).`;
        } else {
          message = `فترة الإقامة المقترحة تتعارض مع حجز في ${unitLabel}: ${overlapBooking.bookingNumber} (${overlapBooking.guestName}: ${overlapBooking.checkInDate} → ${overlapBooking.checkOutDate}).`;
        }
        
        if (!isFallbackMode) return message;
        conflicts.push({ unitId, unitLabel, message });
        continue; // Check next unit in fallback mode
      }
      
      // No conflict in this unit - in fallback mode, this means the booking could go here
      if (isFallbackMode) {
        // At least one unit is available, so no error
        return null;
      }
    }
    
    // In fallback mode: if we got here, all checked units have conflicts
    if (isFallbackMode && conflicts.length > 0) {
      // Return the first conflict (or combine them)
      return conflicts[0].message;
    }
    
    return null;
  };

  const handleSave = async () => {
    if (!booking || !originalBookingRef.current) return;
    
    const validationError = validateDates();
    if (validationError) {
      setError(validationError);
      return;
    }
    
    // Validate total price
    if (totalPrice === '' || (typeof totalPrice === 'number' && totalPrice < 1)) {
      setError('يرجى إدخال إجمالي صحيح');
      return;
    }
    
    setSaving(true);
    setError('');
    setSuccess('');
    
    try {
      const normalizedPhoneLocal = phoneLocal.replace(/\D/g, '').replace(/^0+/, '');
      const fullGuestPhone = normalizedPhoneLocal ? `+${phoneCountryCode}${normalizedPhoneLocal}` : '';
      
      const original = originalBookingRef.current;
      const newNights = Math.round(
        (new Date(checkOutDate).getTime() - new Date(checkInDate).getTime()) / (1000 * 60 * 60 * 24)
      );
      const finalTotalAmount = typeof totalPrice === 'number' ? totalPrice : (newNights * original.pricePerNight * (original.apartmentsCount || 1));
      
      await updateDoc(doc(db, 'bookings', booking.id), {
        guestName: guestName.trim(),
        guestIdNumber: guestIdNumber.trim(),
        guestPhone: fullGuestPhone,
        guestCount,
        checkInDate,
        checkOutDate,
        nights: newNights,
        totalAmount: finalTotalAmount,
        subtotal: finalTotalAmount,
        updatedAt: serverTimestamp()
      });
      
      setSuccess('تم حفظ التعديلات بنجاح ✓');
      setTimeout(() => {
        onSave();
        onClose();
      }, 1500);
    } catch (err: any) {
      console.error('Error saving booking:', err);
      setError('حدث خطأ أثناء الحفظ، يرجى المحاولة مرة أخرى');
    } finally {
      setSaving(false);
    }
  };

  const COUNTRY_DIALS = [
    { code: 'SA', nameAr: 'السعودية', dial: '966', flag: '🇸🇦' },
    { code: 'EG', nameAr: 'مصر', dial: '20', flag: '🇪🇬' },
    { code: 'AE', nameAr: 'الإمارات', dial: '971', flag: '🇦🇪' },
    { code: 'KW', nameAr: 'الكويت', dial: '965', flag: '🇰🇼' },
    { code: 'BH', nameAr: 'البحرين', dial: '973', flag: '🇧🇭' },
    { code: 'QA', nameAr: 'قطر', dial: '974', flag: '🇶🇦' },
    { code: 'OM', nameAr: 'عُمان', dial: '968', flag: '🇴🇲' },
    { code: 'JO', nameAr: 'الأردن', dial: '962', flag: '🇯🇴' },
    { code: 'LB', nameAr: 'لبنان', dial: '961', flag: '🇱🇧' },
    { code: 'SY', nameAr: 'سوريا', dial: '963', flag: '🇸🇾' },
    { code: 'IQ', nameAr: 'العراق', dial: '964', flag: '🇮🇶' },
    { code: 'YE', nameAr: 'اليمن', dial: '967', flag: '🇾🇪' },
    { code: 'PS', nameAr: 'فلسطين', dial: '970', flag: '🇵🇸' },
    { code: 'SD', nameAr: 'السودان', dial: '249', flag: '🇸🇩' },
    { code: 'LY', nameAr: 'ليبيا', dial: '218', flag: '🇱🇾' },
    { code: 'TN', nameAr: 'تونس', dial: '216', flag: '🇹🇳' },
    { code: 'DZ', nameAr: 'الجزائر', dial: '213', flag: '🇩🇿' },
    { code: 'MA', nameAr: 'المغرب', dial: '212', flag: '🇲🇦' },
    { code: 'TR', nameAr: 'تركيا', dial: '90', flag: '🇹🇷' },
    { code: 'US', nameAr: 'الولايات المتحدة', dial: '1', flag: '🇺🇸' },
    { code: 'GB', nameAr: 'المملكة المتحدة', dial: '44', flag: '🇬🇧' },
  ];

  // Real-time validation state
  const [realtimeError, setRealtimeError] = useState<string>('');

  // Real-time validation on date changes
  useEffect(() => {
    if (checkInDate && checkOutDate) {
      const error = validateDates();
      setRealtimeError(error || '');
    } else {
      setRealtimeError('');
    }
  }, [checkInDate, checkOutDate, relevantBookings, nextBooking]);

  // Calculate nights for display
  const displayNights = checkInDate && checkOutDate 
    ? Math.round((new Date(checkOutDate).getTime() - new Date(checkInDate).getTime()) / (1000 * 60 * 60 * 24))
    : booking?.nights || 0;

  // Auto-calculate total price when dates change (if not manually edited)
  useEffect(() => {
    if (!priceManuallyEdited && booking && checkInDate && checkOutDate) {
      const nights = displayNights;
      const aptCount = booking.apartmentsCount || 1;
      const pricePerNight = booking.pricePerNight || 0;
      setTotalPrice(nights * pricePerNight * aptCount);
    }
  }, [displayNights, booking, priceManuallyEdited]);

  // Show loading screen
  if (showLoading) {
    return (
      <LoadingScreen 
        duration={3000} 
        onLoaded={() => {}}
      />
    );
  }

  // Don't render anything if not open
  if (!showModal) return null;

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center p-4">
      {/* Backdrop overlay */}
      <div className="absolute inset-0 bg-black/20 backdrop-blur-sm" onClick={onClose} />
      
      <div className="relative w-full max-w-[calc(100vw-1rem)] sm:max-w-96 lg:max-w-lg max-h-[85vh] bg-[#FFF9F1] border-2 border-[#C6A16B] rounded-3xl shadow-[0_25px_60px_rgba(30,2,8,0.4)] flex flex-col overflow-hidden animate-in fade-in-10 zoom-in-95 duration-300">
        {/* Header */}
        <div className="relative p-4 border-b border-[#C6A16B]/30 bg-gradient-to-r from-[#570A1B] via-[#731326] to-[#570A1B] flex-shrink-0">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_rgba(198,161,107,0.08)_0%,_transparent_70%)] pointer-events-none" />
          
          <div className="relative flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-white/10 backdrop-blur-sm text-[#C6A16B] flex items-center justify-center border border-[#C6A16B]/30 shadow-lg">
                <CalendarIcon className="w-4.5 h-4.5" strokeWidth={2} />
              </div>
              <h3 className="font-alexandria font-bold text-lg text-white drop-shadow-sm">تعديل بيانات الحجز</h3>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 backdrop-blur-sm border border-white/20 text-white hover:text-[#C6A16B] transition-all duration-200"
              aria-label="إغلاق"
            >
              <X className="w-4.5 h-4.5 strokeWidth={2.5}" />
            </button>
          </div>
        </div>

        {/* Modal Content */}
        <div className="flex-1 min-h-0 overflow-y-auto bg-[#FFF9F1] p-4 space-y-3">
          {/* Booking Reference */}
          <div className="bg-white/80 border border-[#C6A16B]/30 rounded-2xl p-3 text-center">
            <div className="font-alexandria font-bold text-[11px] text-[#570A1B] mb-0.5">رقم الحجز</div>
            <div className="font-mono font-extrabold text-base text-[#C6A16B]">{booking?.bookingNumber}</div>
          </div>

          {/* Error/Success Messages */}
          {error && (
            <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-[11px] font-medium flex items-start gap-1.5 text-right animate-shake">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <div>{error}</div>
            </div>
          )}
          
          {success && (
            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] font-medium flex items-center gap-1.5 text-right">
              <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
              <div>{success}</div>
            </div>
          )}

          {/* Form Fields */}
          <div className="space-y-3">
            {/* Full Name */}
            <div>
              <label className="block text-[10px] font-alexandria font-bold text-[#570A1B] mb-1 flex items-center gap-1">
                <User className="w-3 h-3 text-[#C6A16B]" />
                <span>الاسم الكامل</span>
              </label>
              <input
                type="text"
                required
                value={guestName}
                onChange={e => setGuestName(e.target.value)}
                placeholder="مثال: محمد بن عبدالله القحطاني"
                className="w-full bg-white text-[#241411] border border-[#C6A16B] rounded-xl py-2 px-3 text-[12px] font-medium focus:outline-none focus:ring-2 focus:ring-[#570A1B]"
              />
            </div>

            {/* National ID */}
            <div>
              <label className="block text-[10px] font-alexandria font-bold text-[#570A1B] mb-1 flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-[#C6A16B]" />
                <span>رقم الهوية الوطنية</span>
              </label>
              <input
                type="text"
                required
                value={guestIdNumber}
                onChange={e => setGuestIdNumber(e.target.value)}
                placeholder="10XXXXXXXX"
                className="w-full bg-white text-[#241411] border border-[#C6A16B] rounded-xl py-2 px-3 text-[12px] font-mono font-medium focus:outline-none focus:ring-2 focus:ring-[#570A1B]"
                dir="ltr"
              />
            </div>

            {/* Phone */}
            <div className="space-y-1.5">
              <label className="block text-[10px] font-alexandria font-bold text-[#570A1B] flex items-center gap-1">
                <Phone className="w-3 h-3 text-[#C6A16B]" />
                <span>رقم الجوال (مع مفتاح الدولة)</span>
              </label>
              <div className="grid grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-2">
                <div className="relative">
                  <select
                    value={phoneCountryCode}
                    onChange={e => setPhoneCountryCode(e.target.value)}
                    className="w-full h-[40px] bg-white text-[#241411] border border-[#C6A16B] rounded-xl py-2 pr-2 pl-8 text-[11px] font-medium focus:outline-none focus:ring-2 focus:ring-[#570A1B] appearance-none"
                    aria-label="مفتاح الدولة"
                  >
                    {COUNTRY_DIALS.map((c) => (
                      <option key={`${c.code}-${c.dial}`} value={c.dial}>
                        {c.flag} {c.nameAr} (+{c.dial})
                      </option>
                    ))}
                  </select>
                  <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[#C6A16B] text-[10px]">▼</span>
                </div>

                <div className="relative">
                  <input
                    type="tel"
                    inputMode="numeric"
                    required
                    value={phoneLocal}
                    onChange={e => setPhoneLocal(e.target.value.replace(/[^\d\s-]/g, ''))}
                    placeholder={phoneCountryCode === '966' ? '5XXXXXXXX' : 'رقم الجوال بدون 0'}
                    className="w-full h-[40px] bg-white text-[#241411] border border-[#C6A16B] rounded-xl py-2 px-3 text-[12px] font-mono font-medium focus:outline-none focus:ring-2 focus:ring-[#570A1B]"
                    dir="ltr"
                  />
                </div>
              </div>
            </div>

            {/* Guest Count */}
            <div>
              <label className="block text-[10px] font-alexandria font-bold text-[#570A1B] mb-1 flex items-center gap-1">
                <Users className="w-3 h-3 text-[#C6A16B]" />
                <span>عدد النزلاء</span>
              </label>
              <div className="flex items-center gap-2 bg-white border border-[#C6A16B] rounded-xl p-1.5">
                <button
                  type="button"
                  onClick={() => setGuestCount(prev => Math.max(1, prev - 1))}
                  disabled={guestCount <= 1}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[#570A1B] hover:bg-[#F3E2CC] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  aria-label="تقليل عدد النزلاء"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M20 12H4"/></svg>
                </button>
                <span className="font-alexandria font-extrabold text-lg text-[#570A1B] w-12 text-center">{guestCount}</span>
                <button
                  type="button"
                  onClick={() => setGuestCount(prev => Math.min(10, prev + 1))}
                  disabled={guestCount >= 10}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[#570A1B] hover:bg-[#F3E2CC] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  aria-label="زيادة عدد النزلاء"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4"/></svg>
                </button>
              </div>
            </div>

            {/* Apartments Count (Read-only) */}
            <div>
              <label className="block text-[10px] font-alexandria font-bold text-[#570A1B] mb-1 flex items-center gap-1">
                <Building2 className="w-3 h-3 text-[#C6A16B]" />
                <span>عدد الشقق</span>
              </label>
              <div className="w-full bg-[#F3E2CC]/50 border border-[#C6A16B]/40 rounded-xl py-2 px-3 text-[12px] font-alexandria font-bold text-[#570A1B] flex items-center justify-center">
                {booking?.apartmentsCount === 2 ? 'شقتان (رقي 1 + رقي 2)' : 'شقة واحدة'}
              </div>
            </div>

            {/* Total Price */}
            <div>
              <label className="block text-[10px] font-alexandria font-bold text-[#570A1B] mb-1 flex items-center gap-1">
                <DollarSign className="w-3 h-3 text-[#C6A16B]" />
                <span>الإجمالي (ر.س)</span>
                {!priceManuallyEdited && (
                  <span className="text-[9px] text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded">تلقائي</span>
                )}
                {priceManuallyEdited && (
                  <span className="text-[9px] text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded">يدوي</span>
                )}
              </label>
              <div className="relative">
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={totalPrice}
                  onChange={e => {
                    const val = e.target.value === '' ? '' : Number(e.target.value);
                    setTotalPrice(val);
                    setPriceManuallyEdited(true);
                  }}
                  placeholder={booking ? (booking.nights * booking.pricePerNight * (booking.apartmentsCount || 1)).toLocaleString('ar-SA') : ''}
                  className="w-full bg-white text-[#241411] border border-[#C6A16B] rounded-xl py-2 px-3 text-[12px] font-mono font-bold focus:outline-none focus:ring-2 focus:ring-[#570A1B] pl-8"
                  dir="ltr"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[#C6A16B] font-mono text-[11px]">ر.س</span>
              </div>
              {!priceManuallyEdited && booking && (
                <p className="text-[10px] text-[#3A2522]/60 mt-1 text-right">
                  {displayNights} ليالٍ × {booking.pricePerNight.toLocaleString('ar-SA')} ر.س × {booking.apartmentsCount || 1} شقة = <span className="font-bold text-[#570A1B]">{(displayNights * booking.pricePerNight * (booking.apartmentsCount || 1)).toLocaleString('ar-SA')}</span> ر.س
                </p>
              )}
            </div>

            {/* Dates Section */}
            <div className="bg-gradient-to-br from-[#570A1B]/5 to-[#C6A16B]/5 border border-[#C6A16B]/30 rounded-2xl p-3 space-y-3">
              <div className="flex items-center gap-1.5 text-[#570A1B]">
                <AlertTriangle className="w-4 h-4 text-[#C6A16B]" />
                <span className="font-alexandria font-bold text-[10px]">فترة الإقامة - يمكن تعديل الوصول والمغادرة بحرية ما لم يتعارض مع حجوزات أخرى</span>
              </div>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Check-in - NOW EDITABLE */}
                <div>
                  <label className="block text-[10px] font-alexandria font-bold text-[#570A1B] mb-1 flex items-center gap-1">
                    <CalendarIcon className="w-3 h-3 text-[#C6A16B]" />
                    <span>تاريخ الوصول <span className="text-emerald-600">(قابل للتعديل)</span></span>
                  </label>
                  <input
                    type="date"
                    value={checkInDate}
                    onChange={e => setCheckInDate(e.target.value)}
                    min={new Date().toISOString().split('T')[0]}
                    className="w-full bg-white text-[#241411] border border-[#C6A16B] rounded-xl py-2 px-3 text-[12px] font-mono font-bold focus:outline-none focus:ring-2 focus:ring-[#570A1B]"
                  />
                  {originalBookingRef.current && checkInDate !== originalBookingRef.current.checkInDate && (
                    <div className="mt-1 p-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-[10px] font-medium flex items-center gap-1">
                      <CheckCircle className="w-3 h-3 text-emerald-600 shrink-0" />
                      <span>تم تغيير تاريخ الوصول - سيتم التحقق من عدم التعارض مع حجوزات أخرى</span>
                    </div>
                  )}
                </div>

                {/* Check-out - Editable with smart validation */}
                <div>
                  <label className="block text-[10px] font-alexandria font-bold text-[#570A1B] mb-1 flex items-center gap-1">
                    <CalendarIcon className="w-3 h-3 text-[#C6A16B]" />
                    <span>تاريخ المغادرة <span className="text-amber-600">(قابل للتمديد)</span></span>
                  </label>
                  <input
                    type="date"
                    value={checkOutDate}
                    onChange={e => setCheckOutDate(e.target.value)}
                    min={checkInDate}
                    className="w-full bg-white text-[#241411] border border-[#C6A16B] rounded-xl py-2 px-3 text-[12px] font-mono font-bold focus:outline-none focus:ring-2 focus:ring-[#570A1B]"
                  />
                  {nextBooking && (
                    <div className="mt-1 p-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[10px] font-medium flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />
                      <span>الحد الأقصى للمغادرة: <span className="font-mono">{nextBooking.checkInDate}</span> (يوم وصول: {nextBooking.guestName})</span>
                    </div>
                  )}
                  {originalBookingRef.current && checkOutDate !== originalBookingRef.current.checkOutDate && !nextBooking && (
                    <div className="mt-1 p-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-[10px] font-medium flex items-center gap-1">
                      <CheckCircle className="w-3 h-3 text-emerald-600 shrink-0" />
                      <span>تم تمديد المغادرة - لا توجد حجوزات قادمة تمنع التمديد</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Nights Display */}
              <div className="bg-white/80 border border-[#C6A16B]/30 rounded-xl p-2 text-center">
                <span className="font-alexandria font-bold text-sm text-[#570A1B]">
                  مدة الإقامة: 
                  <span className="text-[#C6A16B] font-mono">{displayNights} ليالٍ</span>
                </span>
              </div>

              {/* Real-time validation error */}
              {realtimeError && (
                <div className="p-2 rounded-lg bg-red-50 border border-red-200 text-red-800 text-[10px] font-medium flex items-start gap-1.5 text-right animate-shake">
                  <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
                  <div>{realtimeError}</div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 p-4 border-t border-[#C6A16B]/30 bg-gradient-to-r from-[#FFF9F1] to-[#F3E2CC]/60 flex-shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-white hover:bg-[#F3E2CC] text-[#570A1B] border border-[#C6A16B]/40 font-alexandria font-semibold text-[11px] flex items-center gap-1.5 transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <X className="w-3.5 h-3.5" />
            <span>إلغاء</span>
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#570A1B] via-[#6d1024] to-[#84394A] hover:brightness-105 disabled:opacity-70 text-[#FFF9F1] font-alexandria font-extrabold text-[11px] flex items-center justify-center gap-2 transition-all shadow-xl shadow-[#570A1B]/20 border border-[#C6A16B]/70 disabled:cursor-not-allowed"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>جاري الحفظ...</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4 text-[#C6A16B]" />
                <span>حفظ التعديلات</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};