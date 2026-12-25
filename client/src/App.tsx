import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useAuthStore } from './store/authStore';
import { AppShell } from './components/AppShell';

const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const MyDutiesPage = lazy(() => import('./pages/MyDutiesPage').then((m) => ({ default: m.MyDutiesPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const DepartmentsPage = lazy(() => import('./pages/DepartmentsPage').then((m) => ({ default: m.DepartmentsPage })));
const InstructorsPage = lazy(() => import('./pages/InstructorsPage').then((m) => ({ default: m.InstructorsPage })));
const CoursesPage = lazy(() => import('./pages/CoursesPage').then((m) => ({ default: m.CoursesPage })));
const RoomsPage = lazy(() => import('./pages/RoomsPage').then((m) => ({ default: m.RoomsPage })));
const CalendarPage = lazy(() => import('./pages/CalendarPage').then((m) => ({ default: m.CalendarPage })));
const StudioPage = lazy(() => import('./pages/StudioPage').then((m) => ({ default: m.StudioPage })));
const InvigilatorsPage = lazy(() => import('./pages/InvigilatorsPage').then((m) => ({ default: m.InvigilatorsPage })));
const PrintStudioPage = lazy(() => import('./pages/PrintStudioPage').then((m) => ({ default: m.PrintStudioPage })));
const DocumentsPage = lazy(() => import('./pages/DocumentsPage').then((m) => ({ default: m.DocumentsPage })));
const TrackingPage = lazy(() => import('./pages/TrackingPage').then((m) => ({ default: m.TrackingPage })));
const WeeklySchedulePage = lazy(() =>
  import('./pages/WeeklySchedulePage').then((m) => ({ default: m.WeeklySchedulePage }))
);
const PublicSchedulePage = lazy(() =>
  import('./pages/PublicSchedulePage').then((m) => ({ default: m.PublicSchedulePage }))
);
const PublicAvailabilityPage = lazy(() =>
  import('./pages/PublicAvailabilityPage').then((m) => ({ default: m.PublicAvailabilityPage }))
);

function PageLoader() {
  return (
    <div className="min-h-[40vh] flex items-center justify-center text-[13px] text-[var(--text-secondary)]">
      Yükleniyor...
    </div>
  );
}

function AuthGuard({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const initialized = useAuthStore((s) => s.initialized);

  if (!initialized) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-secondary)] text-[13px]">
        Yükleniyor...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/giris" replace />;
  }

  return <>{children}</>;
}

export function App() {
  const fetchMe = useAuthStore((s) => s.fetchMe);

  useEffect(() => {
    fetchMe();
  }, [fetchMe]);

  return (
    <BrowserRouter>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          {/* Public External Routes (No Sidebar / No Auth) */}
          <Route path="/giris" element={<LoginPage />} />
          <Route path="/p/:publicCode" element={<PublicSchedulePage />} />
          <Route path="/musaitlik/:token" element={<PublicAvailabilityPage />} />

          <Route
            path="/"
            element={
              <AuthGuard>
                <AppShell />
              </AuthGuard>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route path="gorevlerim" element={<MyDutiesPage />} />
            <Route path="bolumler" element={<DepartmentsPage />} />
            <Route path="hocalar" element={<InstructorsPage />} />
            <Route path="dersler" element={<CoursesPage />} />
            <Route path="derslikler" element={<RoomsPage />} />
            <Route path="takvim" element={<CalendarPage />} />
            <Route path="studyo" element={<StudioPage />} />
            <Route path="gozetmenler" element={<InvigilatorsPage />} />
            <Route path="ders-programi" element={<WeeklySchedulePage />} />
            <Route path="baski" element={<PrintStudioPage />} />
            <Route path="evraklar" element={<DocumentsPage />} />
            <Route path="takip" element={<TrackingPage />} />
            <Route path="ayarlar" element={<SettingsPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
