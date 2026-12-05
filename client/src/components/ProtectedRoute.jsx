import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import BiText from './BiText';

export default function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <BiText k="common.loading" className="items-center text-slate-700" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return children;
}
