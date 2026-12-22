import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useAuthStore } from './store/authStore';
import { AppShell } from './components/AppShell';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { SettingsPage } from './pages/SettingsPage';
import { DepartmentsPage } from './pages/DepartmentsPage';
import { InstructorsPage } from './pages/InstructorsPage';
import { CoursesPage } from './pages/CoursesPage';
import { RoomsPage } from './pages/RoomsPage';
import { CalendarPage } from './pages/CalendarPage';
import { StudioPage } from './pages/StudioPage';
import { InvigilatorsPage } from './pages/InvigilatorsPage';
import { PrintStudioPage } from './pages/PrintStudioPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { TrackingPage } from './pages/TrackingPage';
import { WeeklySchedulePage } from './pages/WeeklySchedulePage';
import { PublicSchedulePage } from './pages/PublicSchedulePage';
import { PublicAvailabilityPage } from './pages/PublicAvailabilityPage';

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
    </BrowserRouter>
  );
}
