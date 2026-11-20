import { lazy, Suspense } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { RequireAdmin, RequireAuth, useAuth } from "@/auth.jsx";
import TopBar from "@/components/TopBar.jsx";
import BottomNav from "@/components/BottomNav.jsx";
import PlayerBar from "@/components/PlayerBar.jsx";
import { usePlayer } from "@/player.jsx";
import HomePage from "@/pages/HomePage.jsx";
import { ListSkeleton } from "@/components/PageStates.jsx";
import ErrorBoundary from "@/components/ErrorBoundary.jsx";
import SiteFooter from "@/components/SiteFooter.jsx";

// Home loads with the app; every other page is downloaded the first time someone opens it.
const LoginPage = lazy(() => import("@/pages/LoginPage.jsx"));
const SearchPage = lazy(() => import("@/pages/SearchPage.jsx"));
const ItemPage = lazy(() => import("@/pages/ItemPage.jsx"));
const ProfilePage = lazy(() => import("@/pages/ProfilePage.jsx"));
const EditProfilePage = lazy(() => import("@/pages/EditProfilePage.jsx"));
const FriendsPage = lazy(() => import("@/pages/FriendsPage.jsx"));
const GenrePage = lazy(() => import("@/pages/GenrePage.jsx"));
const PrivacyPage = lazy(() => import("@/pages/PrivacyPage.jsx"));
const MonitorPage = lazy(() => import("@/pages/MonitorPage.jsx"));
const ModerationPage = lazy(() => import("@/pages/ModerationPage.jsx"));
const NotFoundPage = lazy(() => import("@/pages/NotFoundPage.jsx"));
const TermsPage = lazy(() => import("@/pages/TermsPage.jsx"));
const NotificationsPage = lazy(() => import("@/pages/NotificationsPage.jsx"));
const ListenLaterPage = lazy(() => import("@/pages/ListenLaterPage.jsx"));
const emailPages = () => import("@/pages/EmailLinkPages.jsx");
const ForgotPasswordPage = lazy(() => emailPages().then((m) => ({ default: m.ForgotPasswordPage })));
const ResetPasswordPage = lazy(() => emailPages().then((m) => ({ default: m.ResetPasswordPage })));
const VerifyEmailPage = lazy(() => emailPages().then((m) => ({ default: m.VerifyEmailPage })));

// Pages shown on their own, without the top bar, player and tabs.
const BARE_PAGES = ["/login", "/forgot-password", "/reset-password", "/verify-email"];

function MyProfile() {
  const { user, loading } = useAuth();
  if (loading) return null;
  return <Navigate to={user ? `/u/${user.username}` : "/login"} replace />;
}

export default function App() {
  const { pathname } = useLocation();
  const bare = BARE_PAGES.includes(pathname);
  const { current } = usePlayer();

  return (
    <div className="flex min-h-screen flex-col">
      {!bare && <TopBar />}
      <main
        className={
          bare
            ? "flex-1 p-4"
            : `mx-auto w-full max-w-6xl flex-1 px-4 pt-4 sm:px-6 md:pt-6 ${current ? "pb-44 md:pb-28" : "pb-24 md:pb-12"}`
        }
      >
        <div key={pathname} className="page-in">
        <ErrorBoundary resetKey={pathname}>
        <Suspense fallback={<ListSkeleton />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/item/:itemId" element={<ItemPage />} />
          <Route path="/genre/:slug" element={<GenrePage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/u/:username" element={<ProfilePage />} />
          <Route path="/profile" element={<MyProfile />} />
          <Route
            path="/settings"
            element={
              <RequireAuth>
                <EditProfilePage />
              </RequireAuth>
            }
          />
          <Route
            path="/listen-later"
            element={
              <RequireAuth>
                <ListenLaterPage />
              </RequireAuth>
            }
          />
          <Route
            path="/notifications"
            element={
              <RequireAuth>
                <NotificationsPage />
              </RequireAuth>
            }
          />
          <Route
            path="/friends"
            element={
              <RequireAuth>
                <FriendsPage />
              </RequireAuth>
            }
          />
          <Route
            path="/monitor"
            element={
              <RequireAdmin>
                <MonitorPage />
              </RequireAdmin>
            }
          />
          <Route
            path="/moderation"
            element={
              <RequireAdmin>
                <ModerationPage />
              </RequireAdmin>
            }
          />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
        </Suspense>
        </ErrorBoundary>
        </div>
        {!bare && <SiteFooter />}
      </main>
      {!bare && <PlayerBar />}
      {!bare && <BottomNav />}
    </div>
  );
}
