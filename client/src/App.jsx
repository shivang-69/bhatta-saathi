import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { DisplayModeProvider } from './context/DisplayModeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import AppShell from './components/AppShell';
import ProtectedRoute from './components/ProtectedRoute';
import HomePage from './pages/HomePage';
import WorkHubPage from './pages/WorkHubPage';
import LoginPage from './pages/LoginPage';
import RegisterKilnPage from './pages/RegisterKilnPage';
import ChangePinPage from './pages/ChangePinPage';
import SettingsPage from './pages/SettingsPage';
import ExportPage from './pages/ExportPage';
import BackupPage from './pages/BackupPage';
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
import JalayeeEntryPage from './pages/JalayeeEntryPage';
import JalayeeEntriesPage from './pages/JalayeeEntriesPage';
import JalayeeReportsPage from './pages/JalayeeReportsPage';
import FuelTypeMastersPage from './pages/FuelTypeMastersPage';
import StockSummaryPage from './pages/StockSummaryPage';
import StockLedgerPage from './pages/StockLedgerPage';
import StockAdjustPage from './pages/StockAdjustPage';
import PartyListPage from './pages/PartyListPage';
import PartyDetailPage from './pages/PartyDetailPage';
import PartyPaymentPage from './pages/PartyPaymentPage';
import SaleListPage from './pages/SaleListPage';
import SaleEntryPage from './pages/SaleEntryPage';
import SaleReportsPage from './pages/SaleReportsPage';
import RawMaterialMastersPage from './pages/RawMaterialMastersPage';
import RawStockSummaryPage from './pages/RawStockSummaryPage';
import RawStockLedgerPage from './pages/RawStockLedgerPage';
import RawStockAdjustPage from './pages/RawStockAdjustPage';
import RawStockConsumePage from './pages/RawStockConsumePage';
import PurchaseListPage from './pages/PurchaseListPage';
import PurchaseEntryPage from './pages/PurchaseEntryPage';
import PurchaseDetailPage from './pages/PurchaseDetailPage';
import PurchaseReportsPage from './pages/PurchaseReportsPage';

const FINANCE_ROLES = ['owner', 'accountant'];

function RegisterRoute() {
  const { registrationMode, configLoading } = useAuth() || {};
  if (configLoading) {
    return null;
  }
  if (registrationMode !== 'open' && registrationMode !== 'invite') {
    return <Navigate to="/login" replace />;
  }
  return <RegisterKilnPage />;
}

export default function App() {
  return (
    <DisplayModeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterRoute />} />
            <Route
              path="/change-pin"
              element={
                <ProtectedRoute allowWhenMustChangePin>
                  <ChangePinPage />
                </ProtectedRoute>
              }
            />
            <Route
              element={
                <ProtectedRoute>
                  <AppShell />
                </ProtectedRoute>
              }
            >
              <Route path="/" element={<HomePage />} />
              <Route path="/work" element={<WorkHubPage />} />

              <Route path="/labour" element={<LabourListPage />} />
              <Route
                path="/labour/new"
                element={
                  <ProtectedRoute allowedRoles={FINANCE_ROLES}>
                    <LabourFormPage />
                  </ProtectedRoute>
                }
              />
              <Route path="/labour/:id" element={<LabourDetailPage />} />
              <Route
                path="/labour/:id/edit"
                element={
                  <ProtectedRoute allowedRoles={FINANCE_ROLES}>
                    <LabourFormPage />
                  </ProtectedRoute>
                }
              />
              <Route path="/labour/:id/advance" element={<AdvancePaymentPage kind="advance" />} />
              <Route path="/labour/:id/payment" element={<AdvancePaymentPage kind="payment" />} />

              <Route path="/pather" element={<PatherEntriesPage />} />
              <Route path="/pather/bulk" element={<PatherBulkEntryPage />} />
              <Route
                path="/pather/reports"
                element={
                  <ProtectedRoute allowedRoles={FINANCE_ROLES}>
                    <PatherReportsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/pather/masters"
                element={
                  <ProtectedRoute allowedRoles={FINANCE_ROLES}>
                    <PatherMastersPage />
                  </ProtectedRoute>
                }
              />

              <Route path="/kachi" element={<KachiEntriesPage />} />
              <Route path="/kachi/bulk" element={<KachiBulkEntryPage />} />
              <Route
                path="/kachi/reports"
                element={
                  <ProtectedRoute allowedRoles={FINANCE_ROLES}>
                    <KachiMittiReportsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/kachi/masters"
                element={
                  <ProtectedRoute allowedRoles={FINANCE_ROLES}>
                    <KachiMittiMastersPage />
                  </ProtectedRoute>
                }
              />

              <Route path="/mitti" element={<MittiEntriesPage />} />
              <Route path="/mitti/new" element={<MittiEntryPage />} />

              <Route path="/nikashi" element={<NikashiEntriesPage />} />
              <Route path="/nikashi/bulk" element={<NikashiBulkEntryPage />} />
              <Route
                path="/nikashi/reports"
                element={
                  <ProtectedRoute allowedRoles={FINANCE_ROLES}>
                    <NikashiKharabaReportsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/nikashi/masters"
                element={
                  <ProtectedRoute allowedRoles={FINANCE_ROLES}>
                    <ChakkaMastersPage />
                  </ProtectedRoute>
                }
              />

              <Route path="/kharaba" element={<KharabaEntriesPage />} />
              <Route path="/kharaba/new" element={<KharabaEntryPage />} />
              <Route path="/jalayee" element={<JalayeeEntriesPage />} />
              <Route path="/jalayee/new" element={<JalayeeEntryPage />} />
              <Route
                path="/jalayee/reports"
                element={
                  <ProtectedRoute allowedRoles={FINANCE_ROLES}>
                    <JalayeeReportsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/jalayee/masters"
                element={
                  <ProtectedRoute allowedRoles={FINANCE_ROLES}>
                    <FuelTypeMastersPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/stock"
                element={
                  <ProtectedRoute allowedRoles={FINANCE_ROLES}>
                    <StockSummaryPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/stock/ledger"
                element={
                  <ProtectedRoute allowedRoles={FINANCE_ROLES}>
                    <StockLedgerPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/stock/adjust"
                element={
                  <ProtectedRoute allowedRoles={FINANCE_ROLES}>
                    <StockAdjustPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/parties"
                element={
                  <ProtectedRoute allowedRoles={FINANCE_ROLES}>
                    <PartyListPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/parties/:id"
                element={
                  <ProtectedRoute allowedRoles={FINANCE_ROLES}>
                    <PartyDetailPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/parties/:id/payment"
                element={
                  <ProtectedRoute allowedRoles={FINANCE_ROLES}>
                    <PartyPaymentPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/sales"
                element={
                  <ProtectedRoute allowedRoles={FINANCE_ROLES}>
                    <SaleListPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/sales/new"
                element={
                  <ProtectedRoute allowedRoles={FINANCE_ROLES}>
                    <SaleEntryPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/sales/reports"
                element={
                  <ProtectedRoute allowedRoles={FINANCE_ROLES}>
                    <SaleReportsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/raw-materials/masters"
                element={
                  <ProtectedRoute allowedRoles={FINANCE_ROLES}>
                    <RawMaterialMastersPage />
                  </ProtectedRoute>
                }
              />
              <Route path="/raw-stock" element={<RawStockSummaryPage />} />
              <Route path="/raw-stock/consume" element={<RawStockConsumePage />} />
              <Route
                path="/raw-stock/ledger"
                element={
                  <ProtectedRoute allowedRoles={FINANCE_ROLES}>
                    <RawStockLedgerPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/raw-stock/adjust"
                element={
                  <ProtectedRoute allowedRoles={FINANCE_ROLES}>
                    <RawStockAdjustPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/purchases"
                element={
                  <ProtectedRoute allowedRoles={FINANCE_ROLES}>
                    <PurchaseListPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/purchases/new"
                element={
                  <ProtectedRoute allowedRoles={FINANCE_ROLES}>
                    <PurchaseEntryPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/purchases/reports"
                element={
                  <ProtectedRoute allowedRoles={FINANCE_ROLES}>
                    <PurchaseReportsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/purchases/:id"
                element={
                  <ProtectedRoute allowedRoles={FINANCE_ROLES}>
                    <PurchaseDetailPage />
                  </ProtectedRoute>
                }
              />
              <Route path="/settings" element={<SettingsPage />} />
              <Route
                path="/exports"
                element={
                  <ProtectedRoute allowedRoles={FINANCE_ROLES}>
                    <ExportPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/backup"
                element={
                  <ProtectedRoute allowedRoles={['owner']}>
                    <BackupPage />
                  </ProtectedRoute>
                }
              />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </DisplayModeProvider>
  );
}
