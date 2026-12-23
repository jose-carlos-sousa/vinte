import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { PwaProvider } from './lib/pwa';
import { ProgressProvider } from './lib/progress';
import { AuthProvider } from './lib/auth';
import { MockTestProvider } from './lib/mock-test';
import { QuickPage } from './pages/QuickPage';

const ExamsPage = lazy(() => import('./pages/ExamsPage').then((module) => ({ default: module.ExamsPage })));
const ExamDetailPage = lazy(() =>
  import('./pages/ExamDetailPage').then((module) => ({ default: module.ExamDetailPage })),
);
const ExamSessionPage = lazy(() =>
  import('./pages/ExamSessionPage').then((module) => ({ default: module.ExamSessionPage })),
);
const PracticePage = lazy(() =>
  import('./pages/PracticePage').then((module) => ({ default: module.PracticePage })),
);
const QuestionSearchPage = lazy(() =>
  import('./pages/QuestionSearchPage').then((module) => ({ default: module.QuestionSearchPage })),
);
const MockTestPage = lazy(() =>
  import('./pages/MockTestPage').then((module) => ({ default: module.MockTestPage })),
);
const ReviewPage = lazy(() => import('./pages/ReviewPage').then((module) => ({ default: module.ReviewPage })));
const ProgressPage = lazy(() =>
  import('./pages/ProgressPage').then((module) => ({ default: module.ProgressPage })),
);
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage').then((module) => ({ default: module.ProfilePage })),
);
const BattlePage = lazy(() => import('./pages/BattlePage').then((module) => ({ default: module.BattlePage })));
const AccountPage = lazy(() =>
  import('./pages/AccountPage').then((module) => ({ default: module.AccountPage })),
);
const NotFoundPage = lazy(() =>
  import('./pages/NotFoundPage').then((module) => ({ default: module.NotFoundPage })),
);

function ScrollToTop() {
  const location = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [location.pathname]);
  return null;
}

function PageFallback() {
  return (
    <div className="page" aria-label="A carregar página">
      <div className="skeleton-line skeleton-short" />
      <div className="skeleton-line" />
      <div className="skeleton-line skeleton-mid" />
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <PwaProvider>
        <AuthProvider>
          <ProgressProvider>
            <MockTestProvider>
            <ScrollToTop />
            <Suspense fallback={<PageFallback />}>
              <Routes>
                <Route element={<AppShell />}>
                  <Route index element={<QuickPage />} />
                  <Route path="exams" element={<ExamsPage />} />
                  <Route path="exams/:examId" element={<ExamDetailPage />} />
                  <Route path="exams/:examId/take" element={<ExamSessionPage />} />
                  <Route path="exams/:examId/q/:questionId" element={<PracticePage />} />
                  <Route path="questions" element={<QuestionSearchPage />} />
                  <Route path="teste" element={<MockTestPage />} />
                  <Route path="battles" element={<BattlePage />} />
                  <Route path="profile" element={<ProfilePage />} />
                  <Route path="account" element={<AccountPage />} />
                  <Route path="review" element={<ReviewPage />} />
                  <Route path="progress" element={<ProgressPage />} />
                  <Route path="*" element={<NotFoundPage />} />
                </Route>
              </Routes>
            </Suspense>
            </MockTestProvider>
          </ProgressProvider>
        </AuthProvider>
      </PwaProvider>
    </BrowserRouter>
  );
}
