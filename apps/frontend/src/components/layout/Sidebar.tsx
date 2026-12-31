import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  ScanEye,
  History,
  ShieldCheck,
  Settings,
  LogOut,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/workspace', label: 'Agent Workspace', icon: ScanEye },
  { to: '/history', label: 'Task History', icon: History },
  { to: '/privacy', label: 'Privacy Center', icon: ShieldCheck },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { user, logout, health } = useAuth();

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-30 bg-navy-950/60 backdrop-blur-sm lg:hidden"
          onClick={onClose}
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-navy-900 text-slate-100 flex flex-col border-r border-slate-800/80 transition-transform duration-200 lg:translate-x-0 lg:static ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand */}
        <div className="flex items-center justify-between px-5 h-16 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl gradient-accent flex items-center justify-center shadow-lg shadow-blue-900/40">
              <ShieldCheck className="h-5 w-5 text-white" />
            </div>
            <div>
              <span className="text-sm font-bold tracking-tight text-white">IDOT-Agent</span>
              <span className="block text-[10px] font-medium uppercase tracking-wider text-blue-300">
                Vision Privacy OS
              </span>
            </div>
          </div>
          <button onClick={onClose} className="lg:hidden text-slate-400 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-3 py-5 space-y-1">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={onClose}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                  isActive
                    ? 'bg-gradient-to-r from-blue-600/25 to-violet-600/20 text-white border border-blue-500/30 shadow-sm'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-white/5 border border-transparent'
                }`
              }
            >
              <Icon className="h-4.5 w-4.5 h-[18px] w-[18px]" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        {/* System privacy posture card */}
        <div className="mx-3 mb-3 p-3.5 rounded-xl bg-navy-800/90 border border-white/10">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <span
              className={`h-2 w-2 rounded-full ${
                health?.database === 'connected' ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            Local Redaction Active
          </div>
          <p className="text-[11px] text-slate-400 mt-1.5 leading-relaxed">
            Screenshots are OCR-scanned and masked in your browser before any AI transmission.
          </p>
          <div className="mt-2.5 flex items-center justify-between text-[10px] font-medium text-slate-400 border-t border-white/10 pt-2">
            <span>Gemini Vision</span>
            <span className={health?.geminiConfigured ? 'text-emerald-400' : 'text-amber-300'}>
              {health?.geminiConfigured ? 'Configured' : 'Key Required'}
            </span>
          </div>
        </div>

        {/* User footer */}
        <div className="p-3 border-t border-white/10 flex items-center gap-3">
          <div
            className="h-9 w-9 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
            style={{ backgroundColor: user?.avatarColor ?? '#2563eb' }}
          >
            {(user?.name ?? 'U')
              .split(' ')
              .map((p) => p[0])
              .slice(0, 2)
              .join('')
              .toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white truncate">{user?.name}</p>
            <p className="text-[11px] text-slate-400 truncate">{user?.email}</p>
          </div>
          <button
            onClick={() => void logout()}
            className="p-2 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-white/5 transition-colors"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </aside>
    </>
  );
}
