import { Link } from 'react-router-dom';
import { ShieldAlert, Home } from 'lucide-react';
import BiText from '../components/BiText';

export default function NoAccessPage() {
  return (
    <section
      role="alert"
      className="mx-auto mt-6 max-w-md space-y-4 rounded-2xl border-2 border-red-700 bg-red-50 p-6 text-center shadow-sm"
    >
      <ShieldAlert className="mx-auto h-12 w-12 text-red-800" />
      <div className="flex flex-col items-center gap-2">
        <h2 className="block">
          <BiText
            k="access.deniedTitle"
            className="items-center text-red-950"
            hiClassName="text-xl font-black"
            enClassName="text-[13px] font-bold text-red-900"
          />
        </h2>
        <p className="block">
          <BiText
            k="access.deniedMessage"
            className="items-center text-red-950"
            hiClassName="text-base font-bold"
            enClassName="text-[13px] font-semibold text-red-900"
          />
        </p>
      </div>
      <Link
        to="/"
        className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-green-800 px-5 py-2.5 text-white shadow"
      >
        <Home className="h-5 w-5" />
        <BiText
          k="access.goHome"
          layout="inline"
          hiClassName="text-base font-extrabold text-white"
          enClassName="text-[13px] font-semibold text-green-50"
        />
      </Link>
    </section>
  );
}
