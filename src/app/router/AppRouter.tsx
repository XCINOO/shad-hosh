import React, { Suspense, lazy } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from '@/app/providers/AuthProvider';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { EmptyState } from '@/components/common/EmptyState';
import { WifiOff } from 'lucide-react';
import { LoadingState } from '@/components/common/LoadingState';
import { AppShell } from '@/components/layout/AppShell';
import { ROUTES } from '@/config/app.config';

/** `lazy` with one delayed retry: a single dropped request on a weak connection should not break navigation. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
): React.LazyExoticComponent<T> {
  return lazy(() =>
    factory().catch(
      () => new Promise<{ default: T }>((resolve, reject) => {
        window.setTimeout(() => factory().then(resolve, reject), 700);
      }),
    ),
  );
}

const LoginPage = lazyWithRetry(() =>
  import('@/features/auth/LoginPage').then((m) => ({ default: m.LoginPage })),
);
const RegisterPage = lazyWithRetry(() =>
  import('@/features/auth/RegisterPage').then((m) => ({ default: m.RegisterPage })),
);
const ForgotPasswordPage = lazyWithRetry(() =>
  import('@/features/auth/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })),
);
const CompleteProfilePage = lazyWithRetry(() =>
  import('@/features/auth/CompleteProfilePage').then((m) => ({ default: m.CompleteProfilePage })),
);
const NotificationsPage = lazyWithRetry(() =>
  import('@/features/notifications/NotificationsPage').then((m) => ({ default: m.NotificationsPage })),
);
const MessengerWorkspace = lazyWithRetry(() =>
  import('@/features/chats/MessengerWorkspace').then((m) => ({
    default: m.MessengerWorkspace,
  })),
);
const ContactsPage = lazyWithRetry(() =>
  import('@/features/contacts/ContactsPage').then((m) => ({ default: m.ContactsPage })),
);
const SearchPage = lazyWithRetry(() =>
  import('@/features/contacts/SearchPage').then((m) => ({ default: m.SearchPage })),
);
const SettingsPage = lazyWithRetry(() =>
  import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);
const AdminDashboardPage = lazyWithRetry(() =>
  import('@/features/admin/AdminDashboardPage').then((m) => ({
    default: m.AdminDashboardPage,
  })),
);
const EducationPage = lazyWithRetry(() =>
  import('@/features/education/EducationPage').then((m) => ({ default: m.EducationPage })),
);
const AnalyticsPage = lazyWithRetry(() =>
  import('@/features/analytics/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })),
);

const ProtectedRoute: React.FC<{ children: React.ReactNode; allowIncompleteProfile?: boolean }> = ({
  children,
  allowIncompleteProfile = false,
}) => {
  const { isAuthenticated, isInitializing, status, sessionError, retrySessionCheck, user } = useAuth();
  if (isInitializing) return <LoadingState label="در حال بررسی نشست کاربری..." />;
  // A temporary outage is not a logout: offer a retry instead of sending the user to the login page.
  if (status === 'unavailable') {
    return (
      <EmptyState
        icon={WifiOff}
        title="سرور در دسترس نیست"
        description={sessionError || 'ارتباط با سرور برقرار نشد. دوباره تلاش کنید.'}
        action={
          <button type="button" className="sh-btn sh-btn--primary" onClick={retrySessionCheck}>
            تلاش دوباره
          </button>
        }
      />
    );
  }
  if (!isAuthenticated) return <Navigate to={ROUTES.LOGIN} replace />;
  // New accounts finish the initial profile step before entering the app.
  if (!allowIncompleteProfile && user?.profileCompleted === false) {
    return <Navigate to={ROUTES.COMPLETE_PROFILE} replace />;
  }
  return <>{children}</>;
};

const PublicOnlyRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, isInitializing } = useAuth();
  if (isInitializing) return <LoadingState />;
  if (isAuthenticated) return <Navigate to={ROUTES.CHATS} replace />;
  return <>{children}</>;
};

const RoutedContent: React.FC = () => {
  const { pathname } = useLocation();
  return (
    <ErrorBoundary resetKey={pathname}>
      <Suspense fallback={<LoadingState label="در حال بارگذاری صفحه..." />}>
        <Routes>
          <Route
            path={ROUTES.LOGIN}
            element={
              <PublicOnlyRoute>
                <LoginPage />
              </PublicOnlyRoute>
            }
          />

          <Route
            path={ROUTES.REGISTER}
            element={
              <PublicOnlyRoute>
                <RegisterPage />
              </PublicOnlyRoute>
            }
          />
          <Route
            path={ROUTES.FORGOT_PASSWORD}
            element={
              <PublicOnlyRoute>
                <ForgotPasswordPage />
              </PublicOnlyRoute>
            }
          />
          <Route
            path={ROUTES.COMPLETE_PROFILE}
            element={
              <ProtectedRoute allowIncompleteProfile>
                <CompleteProfilePage />
              </ProtectedRoute>
            }
          />

          <Route
            path={ROUTES.APP}
            element={
              <ProtectedRoute>
                <AppShell />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to={ROUTES.CHATS} replace />} />
            <Route
              path="chats"
              element={<MessengerWorkspace mode="direct" title="گفتگوهای مستقیم" />}
            />
            <Route
              path="groups"
              element={<MessengerWorkspace mode="group" title="گروه‌ها" />}
            />
            <Route
              path="channels"
              element={<MessengerWorkspace mode="channel" title="کانال‌ها" />}
            />
            <Route path="contacts" element={<ContactsPage />} />
            <Route path="search" element={<SearchPage />} />
            <Route path="notifications" element={<NotificationsPage />} />
            <Route path="profile" element={<Navigate to={`${ROUTES.SETTINGS}?tab=profile`} replace />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="admin" element={<AdminDashboardPage />} />
            <Route path="education" element={<EducationPage />} />
            <Route path="analytics" element={<AnalyticsPage />} />
            <Route path="about" element={<Navigate to={`${ROUTES.SETTINGS}?tab=about`} replace />} />
          </Route>

          <Route path="*" element={<Navigate to={ROUTES.CHATS} replace />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
};

export const AppRouter: React.FC = () => (
  <HashRouter>
    <RoutedContent />
  </HashRouter>
);
