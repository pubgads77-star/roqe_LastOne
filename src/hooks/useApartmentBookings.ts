import { useState, useEffect, useCallback, useRef } from 'react';
import { collection, query, where, orderBy, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { Booking } from '../data/apartmentsData';

interface UseApartmentBookingsResult {
  bookings: Booking[];
  loading: boolean;
  error: string | null;
  refetch: () => void;
}

export function useApartmentBookings(apartmentId: string | null): UseApartmentBookingsResult {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const fetchBookings = useCallback(() => {
    if (!mountedRef.current) return () => {};
    
    setLoading(true);
    setError(null);

    // Real-time listener for bookings - if apartmentId is null, fetch all apartments
    const col = collection(db, 'bookings');
    const q = apartmentId 
      ? query(col, where('apartmentId', '==', apartmentId), where('status', 'in', ['confirmed', 'pending']), orderBy('checkInDate', 'asc'))
      : query(col, where('status', 'in', ['confirmed', 'pending']), orderBy('checkInDate', 'asc'));

const unsubscribe = onSnapshot(q, (snapshot) => {
        if (!mountedRef.current) return;
        
        const bookingsData: Booking[] = [];
        snapshot.forEach((doc) => {
          const data = doc.data();
          bookingsData.push({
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
        if (mountedRef.current) {
          setBookings(bookingsData);
          setLoading(false);
        }
    }, (err) => {
      if (!mountedRef.current) return;
      if (err.name === 'AbortError' || err.code === 'aborted' || err.message?.includes('aborted')) {
        return;
      }
      console.error('Bookings listener error:', err);
      setError('فشل في تحميل الحجوزات');
      setLoading(false);
    });

    return () => {
      const result = unsubscribe() as Promise<void> | void;
      if (result && typeof (result as Promise<void>).catch === 'function') {
        (result as Promise<void>).catch(() => {});
      }
    };
  }, [apartmentId]);

  useEffect(() => {
    console.log('🔄 [useApartmentBookings] useEffect running, apartmentId:', apartmentId);
    const cleanup = fetchBookings();
    return cleanup;
  }, [fetchBookings]);

  const refetch = useCallback(() => {
    console.log('🔄 [useApartmentBookings] refetch called');
    fetchBookings();
  }, [fetchBookings]);

  console.log('🔄 [useApartmentBookings] RETURNING, bookings.length:', bookings?.length, 'loading:', loading);
  return { bookings, loading, error, refetch };
}