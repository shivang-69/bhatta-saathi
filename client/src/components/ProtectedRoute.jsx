import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import BiText from './BiText';
import NoAccessPage from '../pages/NoAccessPage';

export default function ProtectedRoute({ children, allowedRoles = null, allowWhenMustChangePin = false }) {
  const { user, activeRole, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <BiText k="common.loading" className="items-center text-slate-800" />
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
