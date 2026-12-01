import React, { useState, useEffect, Component, ErrorInfo, ReactNode } from 'react';
import { Header } from './components/Header';
import { Hero } from './components/Hero';
import { ApartmentsShowcase } from './components/ApartmentsShowcase';
import { FeaturesSection } from './components/FeaturesSection';
import { LocationSection } from './components/LocationSection';
import { ContactSection } from './components/ContactSection';
import { Footer } from './components/Footer';
import { BottomNav } from './components/BottomNav';
import { ApartmentDetailView } from './components/ApartmentDetailView';
import { BookingWizard } from './components/BookingWizard';
import { BookingConfirmation } from './components/BookingConfirmation';
import { RentalAgreementView } from './components/RentalAgreementView';
import { TermsView } from './components/TermsView';
import { AdminDashboard } from './components/AdminDashboard';
import { BookingTracker } from './components/BookingTracker';
import { NotificationBellMobile } from './components/NotificationBellMobile';
import { LuxuryScrollBar } from './components/LuxuryScrollBar';
import { INITIAL_BOOKINGS } from './data/apartmentsData';
import type { Booking } from './data/apartmentsData';
import { GlobalAvailabilityProvider } from './context/GlobalAvailabilityContext';

// Error Boundary to catch React #310 errors and log component stack
interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

class ErrorBoundary extends Component<{ children: ReactNode; fallback?: ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: ReactNode; fallback?: ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    this.setState({ error, errorInfo });
    console.error('🔴 [ErrorBoundary] Caught error:', error);
    console.error('🔴 [ErrorBoundary] Component stack:', errorInfo.componentStack);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      return (
        <div className="min-h-screen bg-[#F3E2CC] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-8 max-w-md text-center border border-red-200 shadow-lg">
            <div className="w-16 h-16 mx-auto mb-4 bg-red-100 rounded-full flex items-center justify-center">
              <svg className="w-8 h-8 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <h2 className="font-alexandria text-xl font-bold text-[#570A1B] mb-2">حدث خطأ في العرض</h2>
            <p className="text-sm text-[#3A2522]/70 mb-4">{this.state.error?.message}</p>
            <details className="text-left text-xs text-red-600 bg-red-50 p-3 rounded max-h-60 overflow-auto">
              <summary className="font-bold mb-2">تفاصيل الخطأ (للتصحيح)</summary>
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

// Named export for reuse in AdminDashboard tabs
export { ErrorBoundary };

export default function App() {
  // Initialize currentView from URL query param ?section=landmarks
  const getInitialView = (): string => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('section') === 'landmarks') return 'location';
    }
    return 'home';
  };

  const [currentView, setCurrentView] = useState<string>(getInitialView);
  const [selectedApartmentId, setSelectedApartmentId] = useState<string>('apt-01');
  const [activeBooking, setActiveBooking] = useState<Booking | null>(null);
  const [showBookingTracker, setShowBookingTracker] = useState(false);

  const [scrollProgress, setScrollProgress] = useState<number>(0);

  // Track scroll progress for subtle luxury progress indicator
  useEffect(() => {
    const handleScroll = () => {
      const totalScroll = document.documentElement.scrollHeight - window.innerHeight;
      if (totalScroll > 0) {
        setScrollProgress((window.scrollY / totalScroll) * 100);
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Scroll to top on view changes (except when deep-linking to landmarks)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const isDeepLink = params.get('section') === 'landmarks';
    if (!isDeepLink) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [currentView, selectedApartmentId]);

  // Scroll to landmarks section after render when deep-linked
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('section') === 'landmarks' && currentView === 'location') {
      setTimeout(() => {
        document.getElementById('landmarks-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);
    }
  }, [currentView]);

  // Listen for booking completion from BookingWizard
  useEffect(() => {
    const handleBookingCompleted = (event: CustomEvent<Booking>) => {
      setActiveBooking(event.detail);
      setCurrentView('booking-confirmation');
    };
    window.addEventListener('booking-completed', handleBookingCompleted as EventListener);
    return () => window.removeEventListener('booking-completed', handleBookingCompleted as EventListener);
  }, []);

  const handleNavigate = (view: string, aptId?: string) => {
    if (aptId) {
      setSelectedApartmentId(aptId);
    }
    setCurrentView(view);
  };

  const handleOpenBooking = (aptId?: string) => {
    if (aptId) {
      setSelectedApartmentId(aptId);
    }
    setCurrentView('booking-wizard');
  };

  const handleSelectApartment = (aptId: string) => {
    setSelectedApartmentId(aptId);
    setCurrentView('apartment-detail');
  };

  const handleBookingComplete = (newBooking: Booking) => {
    // This is now handled by the custom event in BookingWizard
    // Kept for compatibility but not used
  };

  const handleUpdateBookingStatus = (bookingId: string, status: Booking['status']) => {
    // Handled by AdminDashboard directly via Firestore
  };

  const handleViewContract = (booking: Booking) => {
    setActiveBooking(booking);
    setCurrentView('contract-view');
  };

  return (
    <GlobalAvailabilityProvider>
      <div className="min-h-screen bg-[#F3E2CC] text-[#3A2522] flex flex-col font-sans selection:bg-[#570A1B] selection:text-[#FFF9F1]">
        
        {/* Luxury Gold Scroll Progress Indicator */}
        <div 
          className="no-print fixed top-0 right-0 h-[2.5px] bg-gradient-to-l from-[#C6A16B] via-[#ebd2a9] to-[#C6A16B] z-50 transition-all duration-150 ease-out shadow-[0_0_8px_rgba(198,161,107,0.8)] pointer-events-none"
          style={{ width: `${scrollProgress}%` }}
        />

        {/* Top Header - hidden during full A4 print */}
        <div className="no-print">
          <Header
            currentView={currentView}
            onNavigate={handleNavigate}
            onOpenBooking={handleOpenBooking}
          />
        </div>

      {/* Main Content Router */}
      <main className="flex-1">
        {/* HOME VIEW: Strictly Hero + Features Section */}
        {currentView === 'home' && (
          <>
            <Hero
              onOpenBooking={handleOpenBooking}
              onExploreApartments={() => handleNavigate('apartments')}
              onSelectApartment={handleSelectApartment}
            />
            {/* White VIP Features & Amenities section - Home page ends strictly at 8th card */}
            <FeaturesSection onNavigate={handleNavigate} />
          </>
        )}

        {/* APARTMENTS SHOWCASE STANDALONE VIEW */}
        {currentView === 'apartments' && (
          <div className="py-6 sm:py-8">
            <ApartmentsShowcase
              selectedApartmentId={selectedApartmentId}
              onSelectApartment={(id) => setSelectedApartmentId(id)}
              onBookApartment={handleOpenBooking}
            />
          </div>
        )}

        {/* APARTMENT DETAIL VIEW */}
        {currentView === 'apartment-detail' && (
          <ApartmentDetailView
            apartmentId={selectedApartmentId}
            onBack={() => setCurrentView('home')}
            onBook={handleOpenBooking}
            onSwitchApartment={(newAptId) => setSelectedApartmentId(newAptId)}
          />
        )}

        {/* BOOKING WIZARD VIEW */}
        {currentView === 'booking-wizard' && (
          <BookingWizard
            initialApartmentId={selectedApartmentId}
            onBookingComplete={handleBookingComplete}
            onCancel={() => setCurrentView('home')}
          />
        )}

        {/* BOOKING CONFIRMATION VIEW */}
        {currentView === 'booking-confirmation' && activeBooking && (
          <BookingConfirmation
            booking={activeBooking}
            onReturnHome={() => setCurrentView('home')}
          />
        )}

        {/* PRINTABLE A4 ELECTRONIC RENTAL AGREEMENT */}
        {currentView === 'contract-view' && activeBooking && (
          <RentalAgreementView
            booking={activeBooking}
            onBack={() => setCurrentView('home')}
          />
        )}

        {/* LOCATION VIEW */}
        {currentView === 'location' && (
          <div className="py-8">
            <LocationSection />
          </div>
        )}

        {/* CONTACT VIEW */}
        {currentView === 'contact' && (
          <div className="py-8">
            <ContactSection />
          </div>
        )}

        {/* TERMS & CONDITIONS VIEW */}
        {currentView === 'terms' && (
          <TermsView onBack={() => setCurrentView('home')} />
        )}

        {/* ADMIN DASHBOARD */}
        {currentView === 'admin' && (
          <ErrorBoundary
            fallback={<div className="min-h-screen bg-[#F3E2CC] flex items-center justify-center p-4" />}
          >
            <AdminDashboard
              onBackToSite={() => setCurrentView('home')}
            />
          </ErrorBoundary>
        )}
      </main>

      {/* Footer - only rendered on other views, not on home page */}
      {currentView !== 'home' && (
        <Footer
          onNavigate={handleNavigate}
          onOpenBooking={handleOpenBooking}
        />
      )}

{/* Luxury Floating Bottom Nav */}
      <BottomNav
        currentView={currentView}
        onNavigate={handleNavigate}
        onOpenBooking={() => handleOpenBooking()}
      />

      {/* Floating Notification Bell - Mobile Only (replaces tracking button position) */}
      <NotificationBellMobile 
        currentView={currentView}
        onNavigate={handleNavigate}
      />

      {/* Booking Tracker Modal */}
      <BookingTracker
        isOpen={showBookingTracker}
        onClose={() => setShowBookingTracker(false)}
      />

      {/* Luxury Bespoke Floating Scroll Navigator (replaces ugly browser scrollbar on left) */}
      <LuxuryScrollBar currentView={currentView} />

    </div>
  </GlobalAvailabilityProvider>
);
}
