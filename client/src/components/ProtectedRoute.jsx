import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import BiText from './BiText';
import NoAccessPage from '../pages/NoAccessPage';

export default function ProtectedRoute({ children, allowedRoles = null, allowWhenMustChangePin = false }) {
  const { user, activeRole, loading, connectionError, retrySession } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <BiText k="common.loading" className="items-center text-slate-800" />
      </div>
    );
  }

  if (!user && connectionError) {
    return (
      <div
        role="alert"
        className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center"
      >
        <p className="text-base font-bold text-ink">
          कोई इंटरनेट कनेक्शन नहीं, कृपया पुनः प्रयास करें
        </p>
        <p className="text-sm text-muted">No connection, try again</p>
        <button
          type="button"
          onClick={retrySession}
          className="min-h-[48px] rounded-sm14 bg-forest px-5 py-2.5 text-sm font-bold text-white hover:opacity-90"
        >
          पुनः प्रयास करें / Retry
        </button>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.mustChangePin && !allowWhenMustChangePin) {
    return <Navigate to="/change-pin" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(activeRole)) {
    return <NoAccessPage />;
  }

  return children;
}
