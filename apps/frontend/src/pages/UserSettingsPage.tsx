import React, { useState } from 'react';
import { Copy, CheckCircle2, RefreshCw, KeyRound, User, Server } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api, ApiError } from '../lib/api';
import { Card, CardHeader } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';

export function UserSettingsPage() {
  const { user, setUser, token, health, refreshHealth } = useAuth();
  const { pushToast } = useToast();

  const [name, setName] = useState(user?.name ?? '');
  const [organization, setOrganization] = useState(user?.organization ?? '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const { user: updated } = await api.users.updateProfile({
        name: name.trim(),
        organization: organization.trim(),
      });
      setUser(updated);
      pushToast('success', 'Profile updated');
    } catch (err) {
      pushToast('error', 'Update failed', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPassword(true);
    try {
      await api.users.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      pushToast('success', 'Password changed successfully');
    } catch (err) {
      pushToast('error', 'Password change failed', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSavingPassword(false);
    }
  };

  const copyToken = async () => {
    if (!token) return;
    await navigator.clipboard.writeText(token);
    setCopied(true);
    pushToast('info', 'Session token copied', 'Paste into the Chrome Extension popup under Connection Settings.');
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Profile */}
      <Card>
        <CardHeader title="Profile Information" subtitle="Manage your IDOT-Agent workspace account" />
        <form onSubmit={handleProfileSave} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Full Name</label>
              <input
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Organization</label>
              <input
                type="text"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                placeholder="Optional"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email Address</label>
            <input
              type="email"
              disabled
              value={user?.email ?? ''}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-500"
            />
          </div>
          <Button type="submit" loading={savingProfile}>
            <User className="h-4 w-4" />
            Save Profile
          </Button>
        </form>
      </Card>

      {/* Extension Pairing */}
      <Card>
        <CardHeader
          title="Chrome Extension Pairing (Manifest V3)"
          subtitle="Link your browser extension so captures and safe DOM actions sync with this account"
        />
        <div className="p-6 space-y-3 text-xs text-slate-600">
          <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
            <li>Open <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">chrome://extensions</code> and enable Developer Mode.</li>
            <li>Click <strong>Load unpacked</strong> and select <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">apps/extension/dist</code>.</li>
            <li>Copy your session token below and paste it into the extension popup under <strong>Connection Settings</strong>.</li>
          </ol>
          <div className="flex flex-col sm:flex-row gap-2 pt-2">
            <input
              type="password"
              readOnly
              value={token ?? ''}
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-xs"
            />
            <Button variant="secondary" size="sm" onClick={() => void copyToken()}>
              {copied ? <CheckCircle2 className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? 'Copied' : 'Copy Pairing Token'}
            </Button>
          </div>
        </div>
      </Card>

      {/* Security / Password */}
      <Card>
        <CardHeader title="Change Password" subtitle="Requires your current password and strong complexity" />
        <form onSubmit={handlePasswordSave} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Current Password</label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">New Password</label>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
          <Button type="submit" variant="outline" loading={savingPassword}>
            <KeyRound className="h-4 w-4" />
            Update Password
          </Button>
        </form>
      </Card>

      {/* System Diagnostics */}
      <Card>
        <CardHeader
          title="Backend & AI Health Diagnostics"
          subtitle="Live verification of API dependencies and environment configuration"
          action={
            <Button size="sm" variant="outline" onClick={() => void refreshHealth()}>
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
          }
        />
        <div className="p-6 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div className="rounded-xl border border-slate-200 p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-slate-500">
              <Server className="h-4 w-4" />
              <span>MongoDB Atlas</span>
            </div>
            <Badge variant={health?.database === 'connected' ? 'emerald' : 'amber'}>
              {health?.database ?? 'checking...'}
            </Badge>
          </div>
          <div className="rounded-xl border border-slate-200 p-4 space-y-1.5">
            <span className="text-slate-500 block">Gemini Vision API</span>
            <Badge variant={health?.geminiConfigured ? 'emerald' : 'amber'}>
              {health?.geminiConfigured ? `Ready (${health.geminiModel})` : 'GEMINI_API_KEY missing'}
            </Badge>
          </div>
          <div className="rounded-xl border border-slate-200 p-4 space-y-1.5">
            <span className="text-slate-500 block">API Version</span>
            <p className="font-mono font-semibold text-slate-900">v{health?.version ?? '1.0.0'}</p>
          </div>
        </div>
      </Card>
    </div>
  );
}
