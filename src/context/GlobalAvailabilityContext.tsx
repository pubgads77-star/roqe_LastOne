import React, { createContext, useContext, useMemo, ReactNode } from 'react';
import { useGlobalAvailability } from '../hooks/useGlobalAvailability';
import { LoadingScreen } from '../components/LoadingScreen';

interface UnitAvailability {
  unitId: string;
  available: boolean;
  hasCheckIn: boolean;
  hasCheckOutOnly: boolean;
  hasTurnover: boolean;
}

interface GlobalAvailabilityContextValue {
  loaded: boolean;
  loading: boolean;
  error: string | null;
  availabilityMap: Map<string, Map<string, {
    apartmentId: string;
    totalUnits: number;
    availableUnits: number;
    units: Map<string, UnitAvailability>;
    hasCheckIn: boolean;
    hasCheckOutOnly: boolean;
    hasTurnover: boolean;
    isClosed: boolean;
  }>>;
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

const GlobalAvailabilityContext = createContext<GlobalAvailabilityContextValue | null>(null);

interface GlobalAvailabilityProviderProps {
  children: ReactNode;
}

export function GlobalAvailabilityProvider({ children }: GlobalAvailabilityProviderProps) {
  const {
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
  } = useGlobalAvailability();

  const value = useMemo(() => ({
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

  return (
    <GlobalAvailabilityContext.Provider value={value}>
      {!loaded && <LoadingScreen />}
      {children}
    </GlobalAvailabilityContext.Provider>
  );
}

export function useGlobalAvailabilityContext() {
  const context = useContext(GlobalAvailabilityContext);
  if (!context) {
    throw new Error('useGlobalAvailabilityContext must be used within GlobalAvailabilityProvider');
  }
  return context;
}