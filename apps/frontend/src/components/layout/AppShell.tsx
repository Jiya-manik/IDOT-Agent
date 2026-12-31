import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { extensionBridge } from '../../lib/extensionBridge';

const PAGE_TITLES: Record<string, string> = {
  '/': 'Security & Agent Overview',
  '/workspace': 'Agent Vision Workspace',
  '/history': 'Task Execution History',
  '/privacy': 'Privacy & Redaction Center',
  '/settings': 'Account & System Settings',
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [extensionInstalled, setExtensionInstalled] = useState(false);
  const location = useLocation();

  useEffect(() => {
    let active = true;
    const check = async () => {
      const res = await extensionBridge.ping();
      if (active) setExtensionInstalled(res.installed);
    };
    void check();
    const interval = window.setInterval(() => void check(), 15000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  const title = PAGE_TITLES[location.pathname] ?? 'IDOT-Agent';

  return (
    <div className="min-h-screen flex bg-slate-50">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex-1 flex flex-col min-w-0">
        <Topbar
          title={title}
          onMenuClick={() => setSidebarOpen(true)}
          extensionInstalled={extensionInstalled}
        />
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
