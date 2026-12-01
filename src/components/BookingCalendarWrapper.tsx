import React, { Component, ErrorInfo, ReactNode } from 'react';
import { BookingCalendar } from './BookingCalendar';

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
    console.error('🔴 [BookingCalendarWrapper] ========== ERROR CAUGHT ==========');
    console.error('🔴 [BookingCalendarWrapper] Error:', error);
    console.error('🔴 [BookingCalendarWrapper] Error message:', error.message);
    console.error('🔴 [BookingCalendarWrapper] Error stack:', error.stack);
    console.error('🔴 [BookingCalendarWrapper] Component stack:', errorInfo.componentStack);
    console.error('🔴 [BookingCalendarWrapper] =======================================');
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

export const BookingCalendarWrapper: React.FC = () => {
  console.log('🔄 [BookingCalendarWrapper] Rendering BookingCalendar');
  return (
    <BookingCalendarErrorBoundary
      fallback={
        <div className="w-full h-[calc(100vh-200px)] min-h-[600px] flex items-center justify-center">
          <div className="text-center p-4">
            <div className="text-red-600">خطأ في عرض تقويم الحجوزات</div>
            <button onClick={() => window.location.reload()} className="mt-4 bg-[#570A1B] text-white px-4 py-2 rounded-lg">
              إعادة تحميل
            </button>
          </div>
        </div>
      }
    >
      <BookingCalendar />
    </BookingCalendarErrorBoundary>
  );
};