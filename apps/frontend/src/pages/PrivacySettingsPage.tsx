import { useEffect, useState } from 'react';
import { ShieldCheck, Plus, X, Save, FileLock2 } from 'lucide-react';
import {
  AuditLogDTO,
  PII_CATEGORIES,
  PiiCategory,
  PrivacyPolicySettings,
  RedactionStyle,
} from '@idot-agent/shared';
import { api } from '../lib/api';
import { useToast } from '../contexts/ToastContext';
import { Card, CardHeader } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Toggle } from '../components/ui/Toggle';
import { Badge } from '../components/ui/Badge';
import { PageLoader } from '../components/ui/EmptyState';
import { formatRelativeTime, PII_CATEGORY_LABELS } from '../lib/utils';

export function PrivacySettingsPage() {
  const { pushToast } = useToast();
  const [settings, setSettings] = useState<PrivacyPolicySettings | null>(null);
  const [logs, setLogs] = useState<AuditLogDTO[]>([]);
  const [newDomain, setNewDomain] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [{ settings: s }, { logs: l }] = await Promise.all([
          api.privacy.getSettings(),
          api.privacy.getAuditLogs({ limit: 25 }),
        ]);
        setSettings(s);
        setLogs(l);
      } catch (err) {
        pushToast('error', 'Failed to load privacy settings', err instanceof Error ? err.message : undefined);
      } finally {
        setLoading(false);
      }
    })();
  }, [pushToast]);

  const handleSave = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      const { settings: saved } = await api.privacy.updateSettings(settings);
      setSettings(saved);
      const { logs: refreshed } = await api.privacy.getAuditLogs({ limit: 25 });
      setLogs(refreshed);
      pushToast('success', 'Privacy policy updated');
    } catch (err) {
      pushToast('error', 'Could not save settings', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const addDomain = () => {
    if (!settings) return;
    const clean = newDomain.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
    if (!clean || settings.blockedDomains.includes(clean)) return;
    setSettings({ ...settings, blockedDomains: [...settings.blockedDomains, clean] });
    setNewDomain('');
  };

  const removeDomain = (domain: string) => {
    if (!settings) return;
    setSettings({ ...settings, blockedDomains: settings.blockedDomains.filter((d) => d !== domain) });
  };

  if (loading || !settings) return <PageLoader label="Loading privacy controls..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Privacy & Redaction Policy</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Enforced identically in your browser and the server-side second-pass privacy gate.
          </p>
        </div>
        <Button onClick={() => void handleSave()} loading={saving}>
          <Save className="h-4 w-4" />
          Save Policy
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* PII Categories */}
        <Card>
          <CardHeader
            title="Detected PII Categories"
            subtitle="Choose which sensitive data types are automatically masked locally"
          />
          <div className="divide-y divide-slate-100">
            {PII_CATEGORIES.map((cat: PiiCategory) => (
              <div key={cat} className="px-6 py-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-slate-900">{PII_CATEGORY_LABELS[cat] ?? cat}</p>
                  <p className="text-[11px] font-mono text-slate-400">{cat}</p>
                </div>
                <Toggle
                  checked={settings.enabledCategories[cat] ?? true}
                  label={`Toggle ${cat}`}
                  onChange={(val) =>
                    setSettings({
                      ...settings,
                      enabledCategories: { ...settings.enabledCategories, [cat]: val },
                    })
                  }
                />
              </div>
            ))}
          </div>
        </Card>

        {/* Transmission & Redaction Controls */}
        <div className="space-y-6">
          <Card>
            <CardHeader title="Redaction & Approval Gates" subtitle="Configure visual masking and human-in-the-loop safety" />
            <div className="p-6 space-y-5">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Default Mask Style</label>
                  <select
                    value={settings.redactionStyle}
                    onChange={(e) => setSettings({ ...settings, redactionStyle: e.target.value as RedactionStyle })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
                  >
                    <option value="blackout">Solid Blackout (Recommended)</option>
                    <option value="pixelate">Coarse Pixelate</option>
                    <option value="blur">Heavy Gaussian Blur</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Mask Padding ({settings.redactionPaddingPx}px)
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={20}
                    value={settings.redactionPaddingPx}
                    onChange={(e) => setSettings({ ...settings, redactionPaddingPx: Number(e.target.value) })}
                    className="w-full accent-blue-600 mt-2"
                  />
                </div>
              </div>

              {[
                {
                  key: 'requireApprovalBeforeAi' as const,
                  title: 'Require approval before external AI transmission',
                  desc: 'Show explicit consent dialog with redacted preview & SHA-256 hash.',
                },
                {
                  key: 'requireApprovalBeforeConsequentialAction' as const,
                  title: 'Require approval before form edits & submissions',
                  desc: 'Pause execution for user sign-off on state-changing browser actions.',
                },
                {
                  key: 'allowLocalOcrOnly' as const,
                  title: 'Local OCR-Only Mode (Air-Gapped)',
                  desc: 'Disable ALL external Gemini Vision requests; keep processing strictly on-device.',
                },
                {
                  key: 'storeRedactedScreenshots' as const,
                  title: 'Persist redacted screenshots in task history',
                  desc: 'Off by default for maximum privacy. Never stores original unredacted images.',
                },
              ].map((item) => (
                <div key={item.key} className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-slate-900">{item.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{item.desc}</p>
                  </div>
                  <Toggle
                    checked={Boolean(settings[item.key])}
                    label={item.title}
                    onChange={(val) => setSettings({ ...settings, [item.key]: val })}
                  />
                </div>
              ))}
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-slate-900">Task history retention (days)</p>
                    <p className="text-xs text-slate-500 mt-0.5">Preference saved per account. Scheduled auto-purge worker not yet enabled.</p>
                  </div>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={settings.retentionDays}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        retentionDays: Math.min(365, Math.max(1, Number(e.target.value) || 1)),
                      })
                    }
                    className="w-20 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm text-right"
                    aria-label="Task history retention days"
                  />
                </div>
            </div>
          </Card>

          {/* Blocked Domains */}
          <Card>
            <CardHeader
              title="Protected Blocked Domains"
              subtitle="External AI transmission is unconditionally blocked on these websites"
              action={
                <Toggle
                  checked={settings.blockSensitiveDomains}
                  label="Block sensitive domains"
                  onChange={(val) => setSettings({ ...settings, blockSensitiveDomains: val })}
                />
              }
            />
            <div className="p-6 space-y-4">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newDomain}
                  onChange={(e) => setNewDomain(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addDomain())}
                  placeholder="e.g. banking.example.com"
                  className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <Button variant="secondary" size="sm" onClick={addDomain}>
                  <Plus className="h-4 w-4" />
                  Add
                </Button>
              </div>
              <div className="flex flex-wrap gap-2">
                {settings.blockedDomains.map((domain) => (
                  <span
                    key={domain}
                    className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 border border-slate-200 px-3 py-1 text-xs font-mono text-slate-700"
                  >
                    {domain}
                    <button onClick={() => removeDomain(domain)} className="text-slate-400 hover:text-rose-600">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Audit Trail */}
      <Card>
        <CardHeader
          title="Privacy & Security Audit Trail"
          subtitle="Immutable log of redactions, approvals, blocked transmissions, and safety interventions"
        />
        {logs.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
            <FileLock2 className="h-6 w-6 text-slate-300" />
            No privacy events logged yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
            {logs.map((log) => (
              <div key={log.id} className="px-6 py-3.5 flex items-start justify-between gap-4 text-xs">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                    <span className="font-semibold text-slate-900">{log.message}</span>
                  </div>
                  <p className="font-mono text-[10.5px] text-slate-400 pl-5">{log.eventType}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge variant={log.severity === 'critical' ? 'rose' : log.severity === 'warning' ? 'amber' : 'neutral'}>
                    {log.severity}
                  </Badge>
                  <span className="text-[11px] text-slate-400">{formatRelativeTime(log.createdAt)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
