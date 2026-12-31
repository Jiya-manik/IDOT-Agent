import React, { useCallback, useEffect, useState } from 'react';
import {
  Camera,
  Upload,
  ScanText,
  Sparkles,
  FlaskConical,
  ShieldCheck,
  AlertTriangle,
  Monitor,
  Ban,
  CheckCircle2,
} from 'lucide-react';
import {
  buildRedactionPlanFromOcr,
  computeRedactionSummary,
  DEFAULT_PRIVACY_SETTINGS,
  detectCaptchaSignals,
  detectPii,
  OcrResult,
  PrivacyPolicySettings,
  RedactionRegion,
  RedactionStyle,
  RedactionSummary,
  TaskDTO,
  TaskStep,
} from '@idot-agent/shared';
import { api, ApiError } from '../lib/api';
import { runLocalOcr } from '../lib/ocr';
import { applyPixelRedaction, generateSampleTestScreenshot } from '../lib/imageRedactor';
import { extensionBridge, ExtensionCapturePayload } from '../lib/extensionBridge';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { Card, CardHeader } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { RedactionCanvas } from '../components/agent/RedactionCanvas';
import { PiiSummaryPanel } from '../components/agent/PiiSummaryPanel';
import { ApprovalModal } from '../components/agent/ApprovalModal';
import { ExecutionTimeline } from '../components/agent/ExecutionTimeline';

export function AgentWorkspacePage() {
  const { health } = useAuth();
  const { pushToast } = useToast();

  const [policy, setPolicy] = useState<PrivacyPolicySettings>(DEFAULT_PRIVACY_SETTINGS);
  const [extensionInstalled, setExtensionInstalled] = useState(false);

  const [originalImage, setOriginalImage] = useState<string | null>(null);
  const [redactedImage, setRedactedImage] = useState<string | null>(null);
  const [redactionStyle, setRedactionStyle] = useState<RedactionStyle>('blackout');
  const [targetUrl, setTargetUrl] = useState('');
  const [pageTitle, setPageTitle] = useState('');
  const [domContext, setDomContext] = useState<ExtensionCapturePayload['context']>();
  const [activeTabId, setActiveTabId] = useState<number | undefined>();

  const [ocrResult, setOcrResult] = useState<OcrResult | null>(null);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrStatus, setOcrStatus] = useState('');
  const [ocrRunning, setOcrRunning] = useState(false);

  const [regions, setRegions] = useState<RedactionRegion[]>([]);
  const [redactedText, setRedactedText] = useState('');
  const [summary, setSummary] = useState<RedactionSummary | null>(null);
  const [captchaDetected, setCaptchaDetected] = useState(false);

  const [goal, setGoal] = useState('');
  const [task, setTask] = useState<TaskDTO | null>(null);
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [busyStep, setBusyStep] = useState<number | null>(null);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [{ settings }, ext] = await Promise.all([
          api.privacy.getSettings(),
          extensionBridge.ping(),
        ]);
        setPolicy(settings);
        setRedactionStyle(settings.redactionStyle);
        setExtensionInstalled(ext.installed);
      } catch {
        // default policy remains active
      }
    })();
  }, []);

  const recomputeCanvas = useCallback(
    async (
      sourceImg: string,
      nextRegions: RedactionRegion[],
      style: RedactionStyle,
      text: string,
    ) => {
      const { redactedDataUrl, imageHashSha256 } = await applyPixelRedaction(sourceImg, nextRegions, style);
      const nextSummary = computeRedactionSummary(
        nextRegions,
        text,
        policy.enabledCategories,
        style,
        imageHashSha256,
      );
      setRedactedImage(redactedDataUrl);
      setSummary(nextSummary);
    },
    [policy.enabledCategories],
  );

  const resetCaptureState = (dataUrl: string, meta?: { url?: string; title?: string; context?: ExtensionCapturePayload['context']; tabId?: number }) => {
    setOriginalImage(dataUrl);
    setRedactedImage(null);
    setOcrResult(null);
    setRegions([]);
    setRedactedText('');
    setSummary(null);
    setTask(null);
    setWorkspaceError(null);
    setTargetUrl(meta?.url ?? '');
    setPageTitle(meta?.title ?? '');
    setDomContext(meta?.context);
    setActiveTabId(meta?.tabId);
    setCaptchaDetected(Boolean(meta?.context?.captchaDetected));
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      pushToast('error', 'Unsupported file', 'Please select a PNG, JPEG, or WebP screenshot.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      resetCaptureState(String(reader.result), { title: file.name });
      pushToast('info', 'Screenshot loaded locally', 'Click "Run Local OCR & PII Scan" next.');
    };
    reader.readAsDataURL(file);
  };

  const handleScreenCapture = async () => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const video = document.createElement('video');
      video.srcObject = stream;
      await video.play();
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext('2d')!.drawImage(video, 0, 0);
      stream.getTracks().forEach((t) => t.stop());
      const dataUrl = canvas.toDataURL('image/png');
      resetCaptureState(dataUrl, { title: 'Captured Browser Screen' });
      pushToast('success', 'Screen captured locally', 'Raw image stays strictly in browser memory.');
    } catch (err) {
      pushToast('error', 'Screen capture cancelled', err instanceof Error ? err.message : undefined);
    }
  };

  const handleImportFromExtension = async () => {
    try {
      const capture = await extensionBridge.getLastCapture();
      if (!capture?.dataUrl) {
        pushToast('info', 'No capture found', 'Open the IDOT-Agent extension popup and click "Capture Tab for Redaction".');
        return;
      }
      resetCaptureState(capture.dataUrl, {
        url: capture.tab?.url,
        title: capture.tab?.title,
        context: capture.context,
        tabId: capture.tab?.id,
      });
      pushToast('success', 'Imported from Chrome Extension', capture.tab?.title);
    } catch (err) {
      pushToast('error', 'Extension unavailable', err instanceof Error ? err.message : undefined);
    }
  };

  const handleLoadSample = () => {
    const sample = generateSampleTestScreenshot();
    resetCaptureState(sample, {
      url: 'https://portal.example-saas.org/account/overview',
      title: 'Synthetic PII Test Page (Safe Demo)',
    });
    if (!goal) {
      setGoal('Review this redacted support ticket and explain how to export the summary.');
    }
    pushToast('info', 'Synthetic test screenshot loaded', 'Contains fictional PII for safe local OCR testing.');
  };

  const handleRunOcr = async () => {
    if (!originalImage) return;
    setOcrRunning(true);
    setOcrProgress(0);
    setWorkspaceError(null);
    setOcrStatus('Initializing local Tesseract.js engine...');

    try {
      const result = await runLocalOcr(originalImage, (progress, status) => {
        setOcrProgress(progress);
        setOcrStatus(status);
      });
      setOcrResult(result);

      const plan = buildRedactionPlanFromOcr(result, {
        enabledCategories: policy.enabledCategories,
        paddingPx: policy.redactionPaddingPx,
        style: redactionStyle,
      });

      const foundCaptcha = Boolean(domContext?.captchaDetected || detectCaptchaSignals(plan.reconstructedText));
      setCaptchaDetected(foundCaptcha);
      setRegions(plan.regions);
      setRedactedText(plan.redactedText);

      await recomputeCanvas(originalImage, plan.regions, redactionStyle, plan.redactedText);

      pushToast(
        'success',
        'Local OCR & PII scan complete',
        `Found ${plan.regions.length} sensitive region(s) in ${(result.durationMs / 1000).toFixed(1)}s.`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Local OCR failed.';
      setWorkspaceError(msg);
      pushToast('error', 'OCR failed', msg);
    } finally {
      setOcrRunning(false);
    }
  };

  const handleToggleRegion = async (id: string) => {
    if (!originalImage) return;
    const next = regions.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r));
    setRegions(next);
    await recomputeCanvas(originalImage, next, redactionStyle, redactedText);
  };

  const handleStyleChange = async (nextStyle: RedactionStyle) => {
    setRedactionStyle(nextStyle);
    if (originalImage && summary) {
      await recomputeCanvas(originalImage, regions, nextStyle, redactedText);
    }
  };

  const handleAddManualRegion = async (bbox: { x: number; y: number; width: number; height: number }) => {
    if (!originalImage) return;
    const newRegion: RedactionRegion = {
      id: `manual_${Date.now()}`,
      category: 'credential',
      severity: 'high',
      maskedPreview: 'MANUAL MASK',
      bbox,
      enabled: true,
      reason: 'Manually selected by user',
      source: 'manual',
    };
    const next = [...regions, newRegion];
    setRegions(next);
    await recomputeCanvas(originalImage, next, redactionStyle, redactedText);
    pushToast('info', 'Manual redaction region added');
  };

  const handleClearManualRegions = async () => {
    if (!originalImage) return;
    const next = regions.filter((r) => r.source !== 'manual');
    setRegions(next);
    await recomputeCanvas(originalImage, next, redactionStyle, redactedText);
  };

  const handlePrepareAnalysis = async () => {
    setWorkspaceError(null);
    if (!originalImage || !summary || !redactedImage) {
      setWorkspaceError('Capture or upload a screenshot and run local OCR & redaction first.');
      return;
    }
    if (goal.trim().length < 3) {
      setWorkspaceError('Describe what you want IDOT-Agent to do on this page.');
      return;
    }
    if (!summary.isSafeForTransmission) {
      setWorkspaceError('All detected PII regions must remain masked before external AI transmission.');
      return;
    }
    const goalPii = detectPii(goal, policy.enabledCategories);
    if (goalPii.matches.length > 0) {
      setWorkspaceError(
        `Your goal prompt contains unredacted PII (${Object.keys(goalPii.categoryCounts).join(', ')}). Remove sensitive values from your prompt first.`,
      );
      return;
    }
    if (captchaDetected) {
      setWorkspaceError('A CAPTCHA was detected on this screenshot. IDOT-Agent never processes or bypasses CAPTCHAs.');
      return;
    }
    if (policy.allowLocalOcrOnly) {
      setWorkspaceError('Local OCR-Only mode is enabled in Privacy Center. External AI calls are disabled.');
      return;
    }

    try {
      const { task: created, privacyGate } = await api.tasks.create({
        goal: goal.trim(),
        targetUrl: targetUrl.trim() || undefined,
        pageTitle: pageTitle.trim() || undefined,
        redactedText,
        redactedImageDataUrl: redactedImage,
        redactionSummary: summary,
        captchaDetected,
        domContext,
      });
      setTask(created);

      if (!privacyGate.allowed) {
        setWorkspaceError(privacyGate.blockReason ?? 'Blocked by server privacy gate.');
        pushToast('error', 'Privacy Gate Blocked', privacyGate.blockReason);
        return;
      }

      setApprovalOpen(true);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not prepare task.';
      setWorkspaceError(msg);
      pushToast('error', 'Task creation failed', msg);
    }
  };

  const handleApproveAndAnalyze = async () => {
    if (!task || !summary || !redactedImage) return;
    setAnalyzing(true);
    setWorkspaceError(null);

    try {
      const { task: updated } = await api.agent.analyze({
        taskId: task.id,
        aiTransmissionApproved: true,
        redactedText,
        redactedImageDataUrl: redactedImage,
        redactionSummary: summary,
        domContext,
      });
      setTask(updated);
      setApprovalOpen(false);
      pushToast('success', 'AI vision plan ready', `Generated ${updated.steps.length} safety-checked step(s).`);
    } catch (err) {
      setApprovalOpen(false);
      const msg = err instanceof ApiError ? err.message : 'AI analysis failed.';
      setWorkspaceError(msg);
      pushToast('error', err instanceof ApiError && err.code === 'GEMINI_NOT_CONFIGURED' ? 'Gemini API Key Missing' : 'Analysis failed', msg);
      // Reload task state from backend
      const refreshed = await api.tasks.getById(task.id).catch(() => null);
      if (refreshed) setTask(refreshed.task);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCancelTask = async () => {
    if (!task) return;
    try {
      const { task: cancelled } = await api.tasks.cancel(task.id);
      setTask(cancelled);
      pushToast('info', 'Task cancelled');
    } catch (err) {
      pushToast('error', 'Could not cancel task', err instanceof Error ? err.message : undefined);
    }
  };

  const handleApproveStep = async (stepNumber: number, approved: boolean) => {
    if (!task) return;
    setBusyStep(stepNumber);
    try {
      const { task: updated } = await api.tasks.approveStep(task.id, stepNumber, approved);
      setTask(updated);
      pushToast('success', approved ? `Step ${stepNumber} approved` : `Step ${stepNumber} skipped`);
    } catch (err) {
      pushToast('error', 'Step update failed', err instanceof Error ? err.message : undefined);
    } finally {
      setBusyStep(null);
    }
  };

  const handleExecuteStep = async (step: TaskStep) => {
    if (!task) return;
    setBusyStep(step.stepNumber);
    const start = performance.now();

    try {
      if (extensionInstalled && !['finish', 'wait'].includes(step.action.type)) {
        const result = await extensionBridge.executeAction(
          step.action as unknown as Record<string, unknown>,
          activeTabId,
        );
        const { task: updated } = await api.tasks.verifyStep(task.id, {
          stepNumber: step.stepNumber,
          status: result.blocked ? 'blocked' : result.success ? 'completed' : 'failed',
          verificationNotes: result.message,
          error: !result.success && !result.blocked ? result.message : undefined,
          durationMs: result.durationMs,
        });
        setTask(updated);
        pushToast(result.success ? 'success' : 'error', `Step ${step.stepNumber}`, result.message);
      } else {
        const { task: updated } = await api.tasks.verifyStep(task.id, {
          stepNumber: step.stepNumber,
          status: 'completed',
          verificationNotes: extensionInstalled
            ? `Action "${step.action.type}" completed.`
            : 'Manually verified in dashboard (Chrome Extension not connected for live DOM click).',
          durationMs: Math.round(performance.now() - start),
        });
        setTask(updated);
        pushToast('success', `Step ${step.stepNumber} verified`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Execution error';
      await api.tasks
        .verifyStep(task.id, {
          stepNumber: step.stepNumber,
          status: 'failed',
          error: msg,
          durationMs: Math.round(performance.now() - start),
        })
        .then(({ task: updated }) => setTask(updated))
        .catch(() => {});
      pushToast('error', `Step ${step.stepNumber} failed`, msg);
    } finally {
      setBusyStep(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Capture Source Bar */}
      <Card className="p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">1. Capture or Load Browser Screenshot</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              All images stay 100% local in your browser until redacted and explicitly approved.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" size="sm" onClick={handleScreenCapture}>
              <Monitor className="h-4 w-4" />
              Share Screen
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleImportFromExtension}
              disabled={!extensionInstalled}
              title={extensionInstalled ? 'Import last capture from Chrome Extension' : 'Load MV3 extension to enable'}
            >
              <Camera className="h-4 w-4" />
              From Extension
            </Button>
            <label className="cursor-pointer">
              <span className="inline-flex items-center justify-center font-semibold px-3 py-1.5 text-xs gap-1.5 rounded-lg bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 transition-all">
                <Upload className="h-4 w-4" />
                Upload Image
              </span>
              <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleFileUpload} />
            </label>
            <Button variant="outline" size="sm" onClick={handleLoadSample}>
              <FlaskConical className="h-4 w-4 text-violet-600" />
              Load Test PII Sample
            </Button>
          </div>
        </div>
      </Card>

      {workspaceError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 flex items-start gap-2.5 text-xs text-rose-800">
          <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
          <p className="font-medium">{workspaceError}</p>
        </div>
      )}

      {captchaDetected && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 flex items-start gap-2.5 text-xs text-red-900">
          <Ban className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
          <p>
            <strong>CAPTCHA Protection Triggered:</strong> IDOT-Agent detected a human-verification challenge and refuses to send or bypass it.
          </p>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Screenshot & Redaction Canvas */}
        <Card className="xl:col-span-7">
          <CardHeader
            title="2. Local OCR & Visual Redaction Canvas"
            subtitle={
              ocrResult
                ? `OCR completed in ${(ocrResult.durationMs / 1000).toFixed(1)}s • ${ocrResult.words.length} words • ${Math.round(ocrResult.confidence)}% confidence`
                : 'Inspect local screenshot and mask bounding boxes before AI analysis'
            }
            action={
              <div className="flex items-center gap-2">
                <select
                  value={redactionStyle}
                  onChange={(e) => void handleStyleChange(e.target.value as RedactionStyle)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
                  aria-label="Redaction style"
                >
                  <option value="blackout">Blackout</option>
                  <option value="pixelate">Pixelate</option>
                  <option value="blur">Heavy Blur</option>
                </select>
                <Button size="sm" onClick={() => void handleRunOcr()} disabled={!originalImage} loading={ocrRunning}>
                  <ScanText className="h-4 w-4" />
                  Run Local OCR
                </Button>
              </div>
            }
          />
          <div className="p-5 space-y-4">
            {ocrRunning && (
              <div className="rounded-xl bg-blue-50 border border-blue-200 p-3 space-y-2">
                <div className="flex justify-between text-xs font-medium text-blue-900">
                  <span>{ocrStatus}</span>
                  <span>{ocrProgress}%</span>
                </div>
                <div className="h-2 rounded-full bg-blue-100 overflow-hidden">
                  <div
                    className="h-full gradient-accent transition-all duration-200"
                    style={{ width: `${ocrProgress}%` }}
                  />
                </div>
              </div>
            )}

            {originalImage ? (
              <RedactionCanvas
                originalDataUrl={originalImage}
                redactedDataUrl={redactedImage}
                regions={regions}
                style={redactionStyle}
                onAddManualRegion={(bbox) => void handleAddManualRegion(bbox)}
                onClearManualRegions={() => void handleClearManualRegions()}
              />
            ) : (
              <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/60 py-20 px-6 text-center space-y-3">
                <div className="h-14 w-14 mx-auto rounded-2xl bg-gradient-to-br from-blue-50 to-violet-50 border border-blue-100 flex items-center justify-center text-blue-600">
                  <ShieldCheck className="h-7 w-7" />
                </div>
                <h3 className="text-base font-semibold text-slate-900">Ready for Private Vision Analysis</h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Share a browser tab, import from the Chrome Extension, upload an image, or click <strong>Load Test PII Sample</strong> to run local Tesseract OCR and bounding-box redaction.
                </p>
                <div className="pt-2">
                  <Button size="sm" variant="outline" onClick={handleLoadSample}>
                    <FlaskConical className="h-4 w-4 text-violet-600" />
                    Try Synthetic PII Sample
                  </Button>
                </div>
              </div>
            )}

            {redactedText && (
              <details className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                <summary className="cursor-pointer font-semibold text-slate-700">
                  Inspect Redacted OCR Text Payload ({redactedText.length} chars)
                </summary>
                <pre className="mt-2.5 whitespace-pre-wrap font-mono text-[11px] text-slate-600 bg-white border border-slate-200 rounded-lg p-3 max-h-48 overflow-y-auto">
                  {redactedText}
                </pre>
              </details>
            )}
          </div>
        </Card>

        {/* Right: PII Summary, Goal, Approval Trigger */}
        <div className="xl:col-span-5 space-y-6">
          <Card>
            <CardHeader
              title="Detected PII & Privacy Gate"
              subtitle="Toggle regions or draw manual boxes on the canvas"
              action={
                summary && (
                  <Badge variant={summary.isSafeForTransmission ? 'emerald' : 'rose'}>
                    {summary.totalRedacted} masked
                  </Badge>
                )
              }
            />
            <div className="p-5">
              <PiiSummaryPanel
                regions={regions}
                summary={summary}
                onToggleRegion={(id) => void handleToggleRegion(id)}
              />
            </div>
          </Card>

          <Card>
            <CardHeader
              title="3. Agent Goal & AI Reasoning"
              subtitle="Request visual understanding or permitted browser actions"
            />
            <div className="p-5 space-y-4">
              <div>
                <label htmlFor="goal" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Task Instruction (do not include raw secrets)
                </label>
                <textarea
                  id="goal"
                  rows={3}
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  placeholder="Example: Summarize this page and highlight the Export Summary button."
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                />
              </div>

              <div>
                <label htmlFor="targetUrl" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Page URL <span className="text-slate-400 font-normal">(optional, checked against blocked domains)</span>
                </label>
                <input
                  id="targetUrl"
                  type="url"
                  value={targetUrl}
                  onChange={(e) => setTargetUrl(e.target.value)}
                  placeholder="https://example.com/dashboard"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {health && !health.geminiConfigured && (
                <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-800">
                  <strong>Note:</strong> <code className="font-mono">GEMINI_API_KEY</code> is not configured on the backend. Clicking analyze will still test the full privacy gate and return an honest 503 configuration message.
                </div>
              )}

              <div className="flex items-center gap-2">
                <Button
                  className="flex-1"
                  onClick={() => void handlePrepareAnalysis()}
                  disabled={!summary || !redactedImage || !summary.isSafeForTransmission}
                >
                  <Sparkles className="h-4 w-4" />
                  Review & Send to AI
                </Button>
                {task && ['planning', 'awaiting_approval', 'awaiting_action_approval', 'executing'].includes(task.status) && (
                  <Button variant="outline" onClick={() => void handleCancelTask()}>
                    Cancel
                  </Button>
                )}
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Execution & Verification Timeline */}
      <Card>
        <CardHeader
          title="4. Agent Decision Explanation & Execution Timeline"
          subtitle="Every proposed action is safety-checked, explained, and verified step-by-step"
          action={
            task && (
              <Badge variant={task.status === 'completed' ? 'emerald' : task.status === 'blocked' ? 'rose' : 'blue'}>
                {task.status.replace(/_/g, ' ')}
              </Badge>
            )
          }
        />
        <div className="p-5 space-y-4">
          {task?.aiSummary && (
            <div className="rounded-xl bg-blue-50/70 border border-blue-200 p-4 text-xs text-slate-800 space-y-1.5">
              <div className="flex items-center gap-2 font-semibold text-blue-900">
                <CheckCircle2 className="h-4 w-4 text-blue-600" />
                <span>AI Visual Summary ({task.aiModel ?? 'Gemini Vision'})</span>
                {task.aiConfidence !== undefined && (
                  <Badge variant="blue">{Math.round(task.aiConfidence * 100)}% confidence</Badge>
                )}
              </div>
              <p className="leading-relaxed">{task.aiSummary}</p>
              {task.explanation && <p className="text-slate-600 leading-relaxed">{task.explanation}</p>}
            </div>
          )}

          <ExecutionTimeline
            steps={task?.steps ?? []}
            extensionInstalled={extensionInstalled}
            busyStep={busyStep}
            onApproveStep={(num, ok) => void handleApproveStep(num, ok)}
            onExecuteStep={(step) => void handleExecuteStep(step)}
          />
        </div>
      </Card>

      <ApprovalModal
        open={approvalOpen}
        onClose={() => setApprovalOpen(false)}
        onApprove={() => void handleApproveAndAnalyze()}
        loading={analyzing}
        goal={goal}
        targetUrl={targetUrl}
        summary={summary}
        redactedDataUrl={redactedImage}
        geminiModel={health?.geminiModel ?? 'gemini-2.0-flash'}
      />
    </div>
  );
}
