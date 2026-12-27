import React, { lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { PlayerSessionProvider, usePlayerSession } from './contexts/PlayerSessionContext';
import { LeagueProvider } from './LeagueContext';
import Layout from './components/Layout';
import AuthCallbackPage from './pages/AuthCallbackPage';
import { hasAuthCallbackParameters, safeAuthDestination } from './lib/auth-callback';
const RegistrationPage = lazy(() => import('./pages/RegistrationPage'));
const SetPasswordPage = lazy(() => import('./pages/SetPasswordPage'));
const MyProfilePage = lazy(() => import('./pages/MyProfilePage'));
const loadWeekPage = () => import('./pages/MyWeekPage');
const MyWeekPage = lazy(loadWeekPage);
// Fetch the landing page while the session is being verified.
if (typeof window !== 'undefined' && window.location.pathname === '/') {
  loadWeekPage().catch(() => {}); // React.lazy handles failures on render.
}
const MySchedulePage = lazy(() => import('./pages/MySchedulePage'));
const WeeklyResultsPage = lazy(() => import('./pages/WeeklyResultsPage'));
const LiveRoundPage = lazy(() => import('./pages/LiveRoundPage'));
const MyResultsPage = lazy(() => import('./pages/MyResultsPage'));
const MyMoneyPage = lazy(() => import('./pages/MyMoneyPage'));
const SignInPage = lazy(() => import('./pages/SignInPage'));
const LeagueOverviewPage = lazy(() => import('./pages/LeagueOverviewPage'));
const CommissionerPage = lazy(() => import('./pages/CommissionerPage'));
const LeaderboardPage = lazy(() => import('./pages/LeaderboardPage'));
const PlayersPage = lazy(() => import('./pages/PlayersPage'));
const GiantSkinsPage = lazy(() => import('./pages/GiantSkinsPage'));
const RulesPage = lazy(() => import('./pages/RulesPage'));
const PrivacyPage = lazy(() => import('./pages/PrivacyPage'));

export default function App() {
  return <BrowserRouter><PlayerSessionProvider><AuthRoutes /></PlayerSessionProvider></BrowserRouter>;
}

function AuthRoutes() {
  const location = useLocation();
  const { user, playerId, setupRequired } = usePlayerSession();
  // Handles legacy redirects to /, /my-week or /auth/confirm without dropping tokens.
  if (hasAuthCallbackParameters(location.search, location.hash) || ['/auth/callback', '/auth/confirm'].includes(location.pathname)) return <AuthCallbackPage />;
  if (user && setupRequired && !['/account/password', '/account/setup'].includes(location.pathname)) return <Navigate to={'/account/password?' + new URLSearchParams({ next: safeAuthDestination(location.pathname === '/login' ? new URLSearchParams(location.search).get('next') : location.pathname + location.search + location.hash) })} replace />;
  const needsLeague = !['/login', '/privacy', '/account/password', '/account/setup'].includes(location.pathname)
    && (!['/', '/join'].includes(location.pathname) || playerId != null);
  return <LeagueProvider enabled={needsLeague}><Routes><Route element={<Layout />}>
    <Route path="register" element={<Navigate to="/join" replace />} />
    <Route path="registration/payment" element={<Navigate to="/join" replace />} />
    <Route path="join" element={<RegistrationPage />} />
    <Route index element={<MyWeekPage />} />
    <Route path="my-week" element={<Navigate to={`/${location.search}${location.hash}`} replace />} />
    <Route path="schedule" element={<MySchedulePage />} />
    <Route path="results" element={<WeeklyResultsPage />} />
    <Route path="results/history" element={<MyResultsPage />} />
    <Route path="round/:weekId" element={<LiveRoundPage />} />
    <Route path="money" element={<MyMoneyPage />} />
    <Route path="profile" element={<MyProfilePage />} />
    <Route path="account/password" element={<SetPasswordPage />} />
    <Route path="account/setup" element={<SetPasswordPage />} />
    <Route path="login" element={<SignInPage />} />
    <Route path="league" element={<LeagueOverviewPage />} />
    <Route path="leaderboard" element={<LeaderboardPage />} />
    <Route path="players" element={<PlayersPage />} />
    <Route path="players/:playerId" element={<PlayersPage />} />
    <Route path="skins" element={<GiantSkinsPage />} />
    <Route path="rules" element={<RulesPage />} />
    <Route path="privacy" element={<PrivacyPage />} />
    <Route path="admin" element={<CommissionerPage />} />
    <Route path="admin/manage" element={<Navigate to="/admin" replace />} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Route></Routes></LeagueProvider>;
}
