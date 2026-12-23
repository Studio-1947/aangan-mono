import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { ChartStyleProvider } from '@/context/ChartStyleContext';
import { AdminDataProvider } from '@/context/AdminDataContext';
import Shell from '@/components/layout/Shell';
import AdminLogin from '@/pages/AdminLogin';
import Home from '@/pages/Home';
import People from '@/pages/People';
import ListingsBookings from '@/pages/ListingsBookings';
import BookingAnalytics from '@/pages/BookingAnalytics';
import HostProfile from '@/pages/HostProfile';
import Payments from '@/pages/Payments';
import Content from '@/pages/Content';
import System from '@/pages/System';
import KycReview from '@/pages/KycReview';
import Moderation from '@/pages/Moderation';
import Feedback from '@/pages/Feedback';
import Deliveries from '@/pages/Deliveries';
import PushNotifications from '@/pages/PushNotifications';

/** Every signed-in screen sits in the menu shell; anyone else goes to the sign-in page. */
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <div className="p-16 text-center text-ink-soft">Loading...</div>;
  }

  if (!user || user.role !== 'admin') {
    return <Navigate to="/login" replace />;
  }

  return <Shell>{children}</Shell>;
}

/** Old links with ?view=bookings land on Booking requests; the rest is the Listings page. */
function ListingsRoute() {
  const { search } = useLocation();
  if (new URLSearchParams(search).get('view') === 'bookings') return <Navigate to={`/bookings/requests${search}`} replace />;
  return <ListingsBookings fixedView="listings" />;
}

const ROUTES: { path: string; element: React.ReactNode }[] = [
  { path: '/', element: <Home /> },
  { path: '/travellers', element: <People mode="travellers" /> },
  { path: '/hosts', element: <People mode="hosts" /> },
  { path: '/people', element: <Navigate to="/travellers" replace /> },
  { path: '/hosts/:providerId', element: <HostProfile /> },
  { path: '/listings', element: <ListingsRoute /> },
  { path: '/bookings/requests', element: <ListingsBookings fixedView="bookings" /> },
  { path: '/bookings/analytics', element: <BookingAnalytics /> },
  { path: '/insights', element: <Navigate to={{ pathname: '/', hash: '#map' }} replace /> },
  { path: '/kyc', element: <KycReview /> },
  { path: '/payments', element: <Payments /> },
  { path: '/notifications', element: <PushNotifications /> },
  { path: '/feedback', element: <Feedback /> },
  { path: '/moderation', element: <Moderation /> },
  { path: '/deliveries', element: <Deliveries /> },
  { path: '/content', element: <Content /> },
  { path: '/system', element: <System /> },
];

export default function App() {
  return (
    <ThemeProvider>
      <ChartStyleProvider>
      <AuthProvider>
        <AdminDataProvider>
          <BrowserRouter basename={import.meta.env.BASE_URL}>
            <Routes>
              <Route path="/login" element={<AdminLogin />} />
              {ROUTES.map(({ path, element }) => (
                <Route key={path} path={path} element={<ProtectedRoute>{element}</ProtectedRoute>} />
              ))}
              {/* Fallback to the home screen */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AdminDataProvider>
      </AuthProvider>
      </ChartStyleProvider>
    </ThemeProvider>
  );
}
