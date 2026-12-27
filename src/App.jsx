import React, { lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { PlayerSessionProvider, usePlayerSession } from './contexts/PlayerSessionContext';
import { LeagueContext } from './contexts/league';
import PlayerAccountGate from './components/PlayerAccountGate';
import Layout from './components/Layout';
import AuthCallbackPage from './pages/AuthCallbackPage';
import { hasAuthCallbackParameters, safeAuthDestination } from './lib/auth-callback';
const LeagueProvider = lazy(() => import('./LeagueContext').then(m => ({ default: m.LeagueProvider })));
const emptyLeague = {};
function ShellProvider({ children }) {
  return <LeagueContext.Provider value={emptyLeague}>{children}</LeagueContext.Provider>;
}
const RegistrationPage = lazy(() => import('./pages/RegistrationPage'));
const SetPasswordPage = lazy(() => import('./pages/SetPasswordPage'));
const MyProfilePage = lazy(() => import('./pages/MyProfilePage'));
const loadWeekPage = () => import('./pages/MyWeekPage');
const MyWeekPage = lazy(loadWeekPage);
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
  const { user, playerId, setupRequired, isDemo } = usePlayerSession();
  const home = location.pathname === '/' && !isDemo;
  React.useEffect(() => {
    if (home && user && !setupRequired) loadWeekPage().catch(() => {});
  }, [home, user?.id, setupRequired]);
  // Handles legacy redirects to /, /my-week or /auth/confirm without dropping tokens.
  if (hasAuthCallbackParameters(location.search, location.hash) || ['/auth/callback', '/auth/confirm'].includes(location.pathname)) return <AuthCallbackPage />;
  if (user && setupRequired && !['/account/password', '/account/setup'].includes(location.pathname)) return <Navigate to={'/account/password?' + new URLSearchParams({ next: safeAuthDestination(location.pathname === '/login' ? new URLSearchParams(location.search).get('next') : location.pathname + location.search + location.hash) })} replace />;
  // Resolve old bookmarks before mounting a provider or requesting league tables.
  const redirect = { '/register': '/join', '/registration/payment': '/join', '/my-week': '/', '/admin/manage': '/admin' }[location.pathname];
  if (redirect) return <Navigate replace to={redirect + location.search + location.hash} />;
  const needsLeague = !['/login', '/privacy', '/account/password', '/account/setup'].includes(location.pathname)
    && (!['/', '/join'].includes(location.pathname) || playerId != null);
  const Provider = home || (!isDemo && !needsLeague && location.pathname !== '/join') ? ShellProvider : LeagueProvider;
  return <React.Suspense fallback={<div role="status" className="p-6 text-center">Loading your league…</div>}><Provider enabled={needsLeague}><Routes><Route element={<Layout />}>
    <Route path="join" element={<RegistrationPage />} />
    <Route index element={<PlayerAccountGate><MyWeekPage /></PlayerAccountGate>} />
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
    <Route path="*" element={<Navigate to="/" replace />} />
  </Route></Routes></Provider></React.Suspense>;
}
