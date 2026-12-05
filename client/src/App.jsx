import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { DisplayModeProvider } from './context/DisplayModeContext';
import { AuthProvider } from './context/AuthContext';
import AppShell from './components/AppShell';
import ProtectedRoute from './components/ProtectedRoute';
import HomePage from './pages/HomePage';
import LoginPage from './pages/LoginPage';
import RegisterKilnPage from './pages/RegisterKilnPage';
import SettingsPage from './pages/SettingsPage';
import LabourListPage from './pages/LabourListPage';
import LabourFormPage from './pages/LabourFormPage';
import LabourDetailPage from './pages/LabourDetailPage';
import AdvancePaymentPage from './pages/AdvancePaymentPage';
import PatherBulkEntryPage from './pages/PatherBulkEntryPage';
import PatherEntriesPage from './pages/PatherEntriesPage';
import PatherReportsPage from './pages/PatherReportsPage';
import PatherMastersPage from './pages/PatherMastersPage';
import KachiBulkEntryPage from './pages/KachiBulkEntryPage';
import KachiEntriesPage from './pages/KachiEntriesPage';
import MittiEntryPage from './pages/MittiEntryPage';
import MittiEntriesPage from './pages/MittiEntriesPage';
import KachiMittiReportsPage from './pages/KachiMittiReportsPage';
import KachiMittiMastersPage from './pages/KachiMittiMastersPage';
import NikashiBulkEntryPage from './pages/NikashiBulkEntryPage';
import NikashiEntriesPage from './pages/NikashiEntriesPage';
import KharabaEntryPage from './pages/KharabaEntryPage';
import KharabaEntriesPage from './pages/KharabaEntriesPage';
import NikashiKharabaReportsPage from './pages/NikashiKharabaReportsPage';
import ChakkaMastersPage from './pages/ChakkaMastersPage';

export default function App() {
  return (
    <DisplayModeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterKilnPage />} />
            <Route
              element={
                <ProtectedRoute>
                  <AppShell />
                </ProtectedRoute>
              }
            >
              <Route path="/" element={<HomePage />} />
              <Route path="/labour" element={<LabourListPage />} />
              <Route path="/labour/new" element={<LabourFormPage />} />
              <Route path="/labour/:id" element={<LabourDetailPage />} />
              <Route path="/labour/:id/edit" element={<LabourFormPage />} />
              <Route path="/labour/:id/advance" element={<AdvancePaymentPage kind="advance" />} />
              <Route path="/labour/:id/payment" element={<AdvancePaymentPage kind="payment" />} />
              <Route path="/pather" element={<PatherEntriesPage />} />
              <Route path="/pather/bulk" element={<PatherBulkEntryPage />} />
              <Route path="/pather/reports" element={<PatherReportsPage />} />
              <Route path="/pather/masters" element={<PatherMastersPage />} />
              <Route path="/kachi" element={<KachiEntriesPage />} />
              <Route path="/kachi/bulk" element={<KachiBulkEntryPage />} />
              <Route path="/kachi/reports" element={<KachiMittiReportsPage />} />
              <Route path="/kachi/masters" element={<KachiMittiMastersPage />} />
              <Route path="/mitti" element={<MittiEntriesPage />} />
              <Route path="/mitti/new" element={<MittiEntryPage />} />
              <Route path="/nikashi" element={<NikashiEntriesPage />} />
              <Route path="/nikashi/bulk" element={<NikashiBulkEntryPage />} />
              <Route path="/nikashi/reports" element={<NikashiKharabaReportsPage />} />
              <Route path="/nikashi/masters" element={<ChakkaMastersPage />} />
              <Route path="/kharaba" element={<KharabaEntriesPage />} />
              <Route path="/kharaba/new" element={<KharabaEntryPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </DisplayModeProvider>
  );
}
