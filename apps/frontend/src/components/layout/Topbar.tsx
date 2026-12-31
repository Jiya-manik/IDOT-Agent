import { Menu, Lock, Puzzle, Database, AlertCircle } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';

export function Topbar({
  title,
  onMenuClick,
  extensionInstalled,
}: {
  title: string;
  onMenuClick: () => void;
  extensionInstalled: boolean;
}) {
  const { health } = useAuth();

  return (
    <header className="h-16 bg-white border-b border-slate-200/80 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onMenuClick}
          className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
          aria-label="Open navigation"
        >
          <Menu className="h-5 w-5" />
        </button>
        <h1 className="text-lg font-bold text-slate-900 truncate">{title}</h1>
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <div className="hidden md:flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-medium text-emerald-700">
          <Lock className="h-3.5 w-3.5" />
          <span>Zero-Leak Shield</span>
        </div>

        <div
          className={`hidden sm:flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
            extensionInstalled
              ? 'bg-blue-50 border-blue-200 text-blue-700'
              : 'bg-slate-50 border-slate-200 text-slate-600'
          }`}
          title="Chrome Extension Manifest V3 bridge status"
        >
          <Puzzle className="h-3.5 w-3.5" />
          <span>{extensionInstalled ? 'Extension Linked' : 'Extension Offline'}</span>
        </div>

        <div
          className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
            health?.database === 'connected'
              ? 'bg-slate-50 border-slate-200 text-slate-700'
              : 'bg-amber-50 border-amber-200 text-amber-800'
          }`}
          title={health?.database === 'connected' ? 'MongoDB connected' : 'Database disconnected'}
        >
          {health?.database === 'connected' ? (
            <Database className="h-3.5 w-3.5 text-emerald-600" />
          ) : (
            <AlertCircle className="h-3.5 w-3.5 text-amber-600" />
          )}
          <span className="hidden sm:inline">{health?.database === 'connected' ? 'DB Online' : 'DB Offline'}</span>
        </div>
      </div>
    </header>
  );
}
