import { useEffect, lazy, Suspense } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { App as CapApp } from "@capacitor/app";
import { StatusBar, Style } from "@capacitor/status-bar";
import { toast } from "sonner";
import { AppLayout } from "./components/layout/AppLayout";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { startOfflineSyncListener } from "./lib/offlineSyncQueue";
import { OfflineBanner } from "./components/OfflineBanner";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { PageSkeleton } from "./components/ui/page-skeleton";

// Lazy load page components for code-splitting
const LoginPage = lazy(() => import("./pages/LoginPage"));
const StudentPortalPage = lazy(() => import("./pages/StudentPortalPage"));
const StudentClassPage = lazy(() => import("./pages/StudentClassPage"));
const JoinClassPage = lazy(() => import("./pages/JoinClassPage"));
const InstitutesPage = lazy(() => import("./pages/InstitutesPage"));
const InstitutePage = lazy(() => import("./pages/InstitutePage"));
const ClassPage = lazy(() => import("./pages/ClassPage"));
const SettingsPage = lazy(() => import("./pages/SettingsPage"));
const FilesPage = lazy(() => import("./pages/FilesPage"));
const RemindersPage = lazy(() => import("./pages/RemindersPage"));
const NotFound = lazy(() => import("./pages/NotFound"));

const queryClient = new QueryClient();

const PageLoader = () => (
  <div className="max-w-[1320px] mx-auto px-4 sm:px-10 py-6">
    <PageSkeleton />
  </div>
);

function applyPersistedSettings() {
  const darkMode = localStorage.getItem("darkMode") === "true";
  const compactView = localStorage.getItem("compactView") === "true";

  if (darkMode) {
    document.documentElement.classList.add("dark");
  }
  if (compactView) {
    document.documentElement.classList.add("compact");
  }
}

applyPersistedSettings();

function NativeAppHandler() {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {});
    StatusBar.setBackgroundColor({ color: "#15221B" }).catch(() => {});
    StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let lastBackPress = 0;
    const listenerPromise = CapApp.addListener("backButton", ({ canGoBack }) => {
      if (location.pathname !== "/" && location.pathname !== "/login" && canGoBack) {
        navigate(-1);
        return;
      }
      if (location.pathname !== "/" && location.pathname !== "/login") {
        navigate("/", { replace: true });
        return;
      }
      const now = Date.now();
      if (now - lastBackPress < 2000) {
        CapApp.exitApp();
      } else {
        lastBackPress = now;
        toast.info("Press back again to exit");
      }
    });

    return () => {
      void listenerPromise.then((handle) => handle.remove());
    };
  }, [location.pathname, navigate]);

  return null;
}

function AppRoutes() {
  const { profile, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!profile) {
    return (
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/" element={<LoginPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/robots.txt" element={<NotFound />} />
          <Route path="/sitemap.xml" element={<NotFound />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </Suspense>
    );
  }

  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route element={<AppLayout />}>
          {profile.role === "student" ? (
            <>
              <Route path="/" element={<StudentPortalPage />} />
              <Route path="/class/:classId" element={<StudentClassPage />} />
              <Route path="/join" element={<JoinClassPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/institute/*" element={<Navigate to="/" replace />} />
              <Route path="/files" element={<Navigate to="/" replace />} />
              <Route path="/reminders" element={<Navigate to="/" replace />} />
              <Route path="/robots.txt" element={<NotFound />} />
              <Route path="/sitemap.xml" element={<NotFound />} />
              <Route path="*" element={<NotFound />} />
            </>
          ) : (
            <>
              <Route path="/" element={<InstitutesPage />} />
              <Route path="/institute/:instituteId" element={<InstitutePage />} />
              <Route path="/institute/:instituteId/class/:classId" element={<ClassPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/files" element={<FilesPage />} />
              <Route path="/reminders" element={<RemindersPage />} />
              <Route path="/class/*" element={<Navigate to="/" replace />} />
              <Route path="/join" element={<Navigate to="/" replace />} />
              <Route path="/robots.txt" element={<NotFound />} />
              <Route path="/sitemap.xml" element={<NotFound />} />
            </>
          )}
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}

const App = () => {
  useEffect(() => {
    applyPersistedSettings();
    return startOfflineSyncListener();
  }, []);

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <OfflineBanner />
          <Toaster />
          <Sonner />
          <AuthProvider>
            <BrowserRouter>
              <NativeAppHandler />
              <AppRoutes />
            </BrowserRouter>
          </AuthProvider>
        </TooltipProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
};

export default App;
