import { useState, useEffect, useCallback, useRef } from 'react';
import { collection, query, where, onSnapshot, addDoc, deleteDoc, doc, serverTimestamp } from 'firebase/firestore';
import { db } from '../lib/firebase';

function generateDateRangeArray(startDate: string, endDate: string): string[] {
  const out: string[] = [];
  const start = new Date(startDate + 'T00:00:00');
  const end = new Date(endDate + 'T00:00:00');
  const cur = new Date(start);
  while (cur <= end) {
    const y = cur.getFullYear();
    const m = String(cur.getMonth() + 1).padStart(2, '0');
    const d = String(cur.getDate()).padStart(2, '0');
    out.push(`${y}-${m}-${d}`);
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}

export interface ApartmentClosure {
  id: string;
  apartmentId: string;
  startDate: string; // YYYY-MM-DD (inclusive)
  endDate: string;   // YYYY-MM-DD (inclusive)
  note?: string;
  createdAt?: any;
}

interface UseApartmentClosuresResult {
  closures: ApartmentClosure[];
  loading: boolean;
  error: string | null;
  addClosure: (apartmentId: string, startDate: string, endDate: string, note?: string) => Promise<void>;
  removeClosure: (id: string) => Promise<void>;
}

export function rangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

export function useApartmentClosures(apartmentId?: string | null): UseApartmentClosuresResult {
  const [closures, setClosures] = useState<ApartmentClosure[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    if (!mountedRef.current) return;
    
    setLoading(true);
    setError(null);
    const col = collection(db, 'apartmentClosures');
    const q = apartmentId ? query(col, where('apartmentId', '==', apartmentId)) : query(col);
    const unsub = onSnapshot(q, (snap) => {
      if (!mountedRef.current) return;
      const data: ApartmentClosure[] = [];
      snap.forEach((d) => {
        const v = d.data() as any;
        data.push({
          id: d.id,
          apartmentId: String(v.apartmentId ?? ''),
          startDate: String(v.startDate ?? ''),
          endDate: String(v.endDate ?? ''),
          note: v.note ? String(v.note) : undefined,
          createdAt: v.createdAt?.toDate?.()?.toISOString() || String(v.createdAt ?? ''),
        });
      });
      data.sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''));
      if (mountedRef.current) {
        setClosures(data);
        setLoading(false);
      }
    }, (err) => {
      if (!mountedRef.current) return;
      if (err.name === 'AbortError' || err.code === 'aborted' || err.message?.includes('aborted')) {
        return;
      }
      console.error('apartmentClosures listener error:', err);
      setError('فشل في تحميل فترات الإغلاق');
      setLoading(false);
    });
    return () => {
      const result = unsub() as Promise<void> | void;
      if (result && typeof (result as Promise<void>).catch === 'function') {
        (result as Promise<void>).catch(() => {});
      }
    };
  }, [apartmentId]);

  const addClosure = useCallback(async (aptId: string, startDate: string, endDate: string, note?: string) => {
    if (!aptId || !startDate || !endDate) throw new Error('بيانات الإغلاق غير مكتملة');
    if (endDate < startDate) throw new Error('تاريخ النهاية يجب أن يكون بعد تاريخ البداية أو مساوياً له');
    await addDoc(collection(db, 'apartmentClosures'), {
      apartmentId: aptId,
      startDate,
      endDate,
      note: note?.trim() || '',
      createdAt: serverTimestamp(),
    });
  }, []);

  const removeClosure = useCallback(async (id: string) => {
    await deleteDoc(doc(db, 'apartmentClosures', id));
  }, []);

  console.log('🔄 [useApartmentClosures] RETURNING, closures.length:', closures?.length, 'loading:', loading);
  return { closures, loading, error, addClosure, removeClosure };
}