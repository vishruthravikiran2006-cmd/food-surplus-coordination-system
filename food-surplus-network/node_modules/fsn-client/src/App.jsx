import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import AppShell from './components/AppShell.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import { LoadingRow } from './components/States.jsx';
import { useAuth } from './context/AuthContext.jsx';

import Landing from './pages/Landing.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import Dashboard from './pages/Dashboard.jsx';
import NotFound from './pages/NotFound.jsx';

// Heavier screens (maps, charts) load on demand so the first paint stays fast.
const BrowseFood = lazy(() => import('./pages/BrowseFood.jsx'));
const FoodDetail = lazy(() => import('./pages/FoodDetail.jsx'));
const PostFood = lazy(() => import('./pages/PostFood.jsx'));
const MyListings = lazy(() => import('./pages/MyListings.jsx'));
const Reservations = lazy(() => import('./pages/Reservations.jsx'));
const VerifyCode = lazy(() => import('./pages/VerifyCode.jsx'));
const MyClaims = lazy(() => import('./pages/MyClaims.jsx'));
const NavigateScreen = lazy(() => import('./pages/Navigate.jsx'));
const TrackPickup = lazy(() => import('./pages/TrackPickup.jsx'));
const NeedsBoard = lazy(() => import('./pages/NeedsBoard.jsx'));
const NeedDetail = lazy(() => import('./pages/NeedDetail.jsx'));
const ReportNeed = lazy(() => import('./pages/ReportNeed.jsx'));
const MyNeeds = lazy(() => import('./pages/MyNeeds.jsx'));
const Statistics = lazy(() => import('./pages/Statistics.jsx'));
const Disposal = lazy(() => import('./pages/Disposal.jsx'));
const Community = lazy(() => import('./pages/Community.jsx'));
const Leaderboard = lazy(() => import('./pages/Leaderboard.jsx'));
const Admin = lazy(() => import('./pages/Admin.jsx'));
const AdminUsers = lazy(() => import('./pages/AdminUsers.jsx'));
const Notifications = lazy(() => import('./pages/Notifications.jsx'));
const Profile = lazy(() => import('./pages/Profile.jsx'));

function RequireAuth({ children, roles }) {
  const { isAuthenticated, booting, user } = useAuth();
  const location = useLocation();

  if (booting) return <LoadingRow label="Checking your session…" />;
  if (!isAuthenticated) return <Navigate to="/login" replace state={{ from: location }} />;
  if (roles && !roles.includes(user?.role)) {
    return (
      <div className="page page-narrow">
        <div className="card card-pad stack">
          <h1 className="h2">You do not have access to this page</h1>
          <p className="muted">
            Your role is <strong>{user?.role}</strong>. If you think this is a mistake, ask an administrator to update
            your role.
          </p>
          <a className="btn btn-primary" href="/app" style={{ alignSelf: 'flex-start' }}>Back to dashboard</a>
        </div>
      </div>
    );
  }
  return children;
}

function PublicOnly({ children }) {
  const { isAuthenticated, booting } = useAuth();
  if (booting) return <LoadingRow label="Loading…" />;
  if (isAuthenticated) return <Navigate to="/app" replace />;
  return children;
}

function Suspense_({ children }) {
  return <Suspense fallback={<div className="page"><LoadingRow label="Loading page…" /></div>}>{children}</Suspense>;
}

export default function App() {
  return (
    <ErrorBoundary>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<PublicOnly><Login /></PublicOnly>} />
        <Route path="/register" element={<PublicOnly><Register /></PublicOnly>} />

        {/* The trailing /* is what lets the descendant <Routes> below resolve
            /app/browse, /app/food/:id and friends. Without it only the exact
            "/app" path matches and every sub-page falls through to NotFound. */}
        <Route
          path="/app/*"
          element={
            <RequireAuth>
              <AppShell>
                <Suspense_>
                  <Routes>
                    <Route index element={<Dashboard />} />
                    <Route path="browse" element={<BrowseFood />} />
                    <Route path="food/:id" element={<FoodDetail />} />
                    <Route path="post" element={<RequireAuth roles={['provider', 'admin']}><PostFood /></RequireAuth>} />
                    <Route path="my-listings" element={<RequireAuth roles={['provider', 'admin']}><MyListings /></RequireAuth>} />
                    <Route path="reservations" element={<Reservations />} />
                    <Route path="verify" element={<RequireAuth roles={['provider', 'admin']}><VerifyCode /></RequireAuth>} />
                    <Route path="claims" element={<RequireAuth roles={['volunteer', 'ngo', 'admin']}><MyClaims /></RequireAuth>} />
                    <Route path="navigate/:id" element={<RequireAuth roles={['volunteer', 'ngo', 'admin']}><NavigateScreen /></RequireAuth>} />
                    <Route path="track/:id" element={<RequireAuth roles={['provider', 'admin']}><TrackPickup /></RequireAuth>} />
                    <Route path="needs" element={<RequireAuth roles={['volunteer', 'ngo', 'admin']}><NeedsBoard /></RequireAuth>} />
                    <Route path="needs/:id" element={<NeedDetail />} />
                    <Route path="report-need" element={<RequireAuth roles={['citizen', 'volunteer', 'ngo', 'admin']}><ReportNeed /></RequireAuth>} />
                    <Route path="my-needs" element={<MyNeeds />} />
                    <Route path="stats" element={<Statistics />} />
                    <Route path="disposal" element={<RequireAuth roles={['provider', 'volunteer', 'ngo', 'admin']}><Disposal /></RequireAuth>} />
                    <Route path="community" element={<Community />} />
                    <Route path="leaderboard" element={<Leaderboard />} />
                    <Route path="admin" element={<RequireAuth roles={['admin']}><Admin /></RequireAuth>} />
                    <Route path="admin/users" element={<RequireAuth roles={['admin']}><AdminUsers /></RequireAuth>} />
                    <Route path="notifications" element={<Notifications />} />
                    <Route path="profile" element={<Profile />} />
                    <Route path="map" element={<BrowseFood />} />
                    <Route path="*" element={<NotFound />} />
                  </Routes>
                </Suspense_>
              </AppShell>
            </RequireAuth>
          }
        />

        <Route path="*" element={<NotFound />} />
      </Routes>
    </ErrorBoundary>
  );
}
