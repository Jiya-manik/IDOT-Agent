import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from './app.js';
import { getJwtSecret } from './config/env.js';
import { connectDatabase } from './config/db.js';
import { User } from './models/User.js';
import { PrivacySettings } from './models/PrivacySettings.js';
import { Task } from './models/Task.js';

let mongoServer: MongoMemoryServer;
const app = createApp();

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-chars-12345';
  delete process.env.GEMINI_API_KEY;

  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterEach(async () => {
  vi.restoreAllMocks();
  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) {
    await collections[key].deleteMany({});
  }
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

async function registerUser(email = 'alice@example.com') {
  const res = await request(app).post('/api/auth/register').send({
    name: 'Alice Security',
    email,
    password: 'StrongPassword1',
    organization: 'IDOT Labs',
  });
  expect(res.status).toBe(201);
  return { token: res.body.data.token as string, user: res.body.data.user };
}

const cleanSummary = {
  totalDetected: 1,
  totalRedacted: 1,
  totalSkipped: 0,
  categories: { email: 1 },
  residualPiiCount: 0,
  isSafeForTransmission: true,
  style: 'blackout' as const,
};

describe('IDOT-Agent Backend API Integration', () => {
  it('reports health status honestly including missing Gemini API key', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.data.database).toBe('connected');
    expect(res.body.data.geminiConfigured).toBe(false);
    expect(res.headers['x-request-id']).toBeDefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('registers, logs in, rejects duplicate email, and enforces auth middleware', async () => {
    const unauth = await request(app).get('/api/tasks');
    expect(unauth.status).toBe(401);

    const { token } = await registerUser('bob@example.com');

    const dup = await request(app).post('/api/auth/register').send({
      name: 'Bob Duplicate',
      email: 'bob@example.com',
      password: 'StrongPassword1',
    });
    expect(dup.status).toBe(409);

    const weakPw = await request(app).post('/api/auth/register').send({
      name: 'Weak Pw',
      email: 'weak@example.com',
      password: 'short',
    });
    expect(weakPw.status).toBe(400);

    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(me.status).toBe(200);
    expect(me.body.data.user.email).toBe('bob@example.com');

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'bob@example.com',
      password: 'StrongPassword1',
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.token).toBeTruthy();

    const badLogin = await request(app).post('/api/auth/login').send({
      email: 'bob@example.com',
      password: 'WrongPassword1',
    });
    expect(badLogin.status).toBe(401);
  });

  it('persists privacy settings and logs updates to audit trail', async () => {
    const { token } = await registerUser();
    const put = await request(app)
      .put('/api/privacy/settings')
      .set('Authorization', `Bearer ${token}`)
      .send({
        redactionStyle: 'pixelate',
        redactionPaddingPx: 8,
        enabledCategories: { ip_address: false },
      });
    expect(put.status).toBe(200);
    expect(put.body.data.settings.redactionStyle).toBe('pixelate');
    expect(put.body.data.settings.enabledCategories.ip_address).toBe(false);

    const logs = await request(app).get('/api/privacy/audit-logs').set('Authorization', `Bearer ${token}`);
    expect(logs.status).toBe(200);
    expect(logs.body.data.logs.some((l: { eventType: string }) => l.eventType === 'privacy.settings_updated')).toBe(true);
  });

  it('blocks unredacted PII, CAPTCHAs, and unapproved AI transmissions at the privacy gate', async () => {
    const { token } = await registerUser();

    const createRes = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${token}`)
      .send({
        goal: 'Summarize the redacted dashboard ticket',
        targetUrl: 'https://portal.example.org/tickets',
        redactedText: 'Ticket #42 for [REDACTED_EMAIL]',
        redactionSummary: cleanSummary,
        captchaDetected: false,
      });
    expect(createRes.status).toBe(201);
    const taskId = createRes.body.data.task.id as string;

    // Missing explicit approval must fail Zod validation
    const noApproval = await request(app)
      .post('/api/agent/analyze')
      .set('Authorization', `Bearer ${token}`)
      .send({
        taskId,
        aiTransmissionApproved: false,
        redactedText: 'Ticket #42 for [REDACTED_EMAIL]',
        redactionSummary: cleanSummary,
      });
    expect(noApproval.status).toBe(400);

    // Unredacted email in payload must be blocked by server-side second-pass gate (403)
    const leaked = await request(app)
      .post('/api/agent/analyze')
      .set('Authorization', `Bearer ${token}`)
      .send({
        taskId,
        aiTransmissionApproved: true,
        redactedText: 'Contact leaked.user@company.com right away',
        redactionSummary: cleanSummary,
      });
    expect(leaked.status).toBe(403);
    expect(leaked.body.error.code).toBe('UNREDACTED_PII_DETECTED');

    // Missing GEMINI_API_KEY must honestly return 503 when privacy gate passes
    const createClean = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${token}`)
      .send({
        goal: 'Locate the export button',
        targetUrl: 'https://portal.example.org/tickets',
        redactedText: 'Ticket #42 for [REDACTED_EMAIL]',
        redactionSummary: cleanSummary,
        captchaDetected: false,
      });
    const noKeyRes = await request(app)
      .post('/api/agent/analyze')
      .set('Authorization', `Bearer ${token}`)
      .send({
        taskId: createClean.body.data.task.id,
        aiTransmissionApproved: true,
        redactedText: 'Ticket #42 for [REDACTED_EMAIL]',
        redactionSummary: cleanSummary,
      });
    expect(noKeyRes.status).toBe(503);
    expect(noKeyRes.body.error.code).toBe('GEMINI_NOT_CONFIGURED');
  });

  it('enforces hard safety guardrails on Gemini Vision plans and tracks step verification', async () => {
    process.env.GEMINI_API_KEY = 'fake-test-gemini-key-123456789';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      summary: 'Redacted dashboard with Export button and Checkout link.',
                      explanation: 'Safe to highlight Export, blocked from completing Checkout payment.',
                      confidence: 0.91,
                      detectedRisks: ['Checkout action present on page'],
                      steps: [
                        {
                          title: 'Highlight Export button',
                          reasoning: 'Direct user attention to export control',
                          action: {
                            type: 'highlight',
                            targetDescription: 'Export Summary button',
                            selector: '#export-btn',
                            explanation: 'Highlights the export button safely',
                            expectedOutcome: 'Button ring appears',
                          },
                        },
                        {
                          title: 'Pay Now',
                          reasoning: 'Should be blocked by backend guardrail',
                          action: {
                            type: 'click',
                            targetDescription: 'Click Pay Now button',
                            selector: '#pay-btn',
                            explanation: 'Attempt payment',
                            expectedOutcome: 'Order completed',
                          },
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
      }),
    );

    const { token } = await registerUser('planner@example.com');
    const created = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${token}`)
      .send({
        goal: 'Help me export the summary',
        redactedText: 'Support ticket for [REDACTED_EMAIL]',
        redactionSummary: cleanSummary,
        captchaDetected: false,
      });
    const taskId = created.body.data.task.id as string;

    const analyze = await request(app)
      .post('/api/agent/analyze')
      .set('Authorization', `Bearer ${token}`)
      .send({
        taskId,
        aiTransmissionApproved: true,
        redactedText: 'Support ticket for [REDACTED_EMAIL]',
        redactionSummary: cleanSummary,
      });

    expect(analyze.status).toBe(200);
    expect(analyze.body.data.task.steps).toHaveLength(2);
    expect(analyze.body.data.task.steps[0].status).toBe('pending');
    expect(analyze.body.data.task.steps[1].action.type).toBe('blocked');
    expect(analyze.body.data.task.steps[1].action.riskLevel).toBe('forbidden');

    // Attempt to force-approve the forbidden payment step must return 403
    const approveForbidden = await request(app)
      .post(`/api/tasks/${taskId}/approve-step`)
      .set('Authorization', `Bearer ${token}`)
      .send({ stepNumber: 2, approved: true });
    expect(approveForbidden.status).toBe(403);

    // Verify safe step 1 completed
    const verify = await request(app)
      .post(`/api/tasks/${taskId}/verify-step`)
      .set('Authorization', `Bearer ${token}`)
      .send({ stepNumber: 1, status: 'completed', verificationNotes: 'Button highlighted' });
    expect(verify.status).toBe(200);
    expect(verify.body.data.task.status).toBe('completed');

    delete process.env.GEMINI_API_KEY;
  });

  it('isolates tasks between users (prevents unauthorized cross-account access)', async () => {
    const userA = await registerUser('owner@example.com');
    const userB = await registerUser('other@example.com');

    const created = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        goal: 'Private task owned by Alice',
        redactedText: 'Hello world',
        redactionSummary: { ...cleanSummary, totalDetected: 0, totalRedacted: 0, categories: {} },
        captchaDetected: false,
      });
    const taskId = created.body.data.task.id as string;

    const intruderGet = await request(app)
      .get(`/api/tasks/${taskId}`)
      .set('Authorization', `Bearer ${userB.token}`);
    expect(intruderGet.status).toBe(404);

    const intruderDelete = await request(app)
      .delete(`/api/tasks/${taskId}`)
      .set('Authorization', `Bearer ${userB.token}`);
    expect(intruderDelete.status).toBe(404);
  });

  it('does not inflate transmissionsBlocked count for clean zero-PII tasks', async () => {
    const { token } = await registerUser('clean@example.com');

    const created = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${token}`)
      .send({
        goal: 'Inspect public documentation heading',
        targetUrl: 'https://docs.example.org',
        redactedText: 'Welcome to the public API reference.',
        redactionSummary: {
          totalDetected: 0,
          totalRedacted: 0,
          totalSkipped: 0,
          categories: {},
          residualPiiCount: 0,
          isSafeForTransmission: true,
          style: 'blackout',
        },
        captchaDetected: false,
      });
    expect(created.status).toBe(201);

    const analytics = await request(app)
      .get('/api/analytics/dashboard')
      .set('Authorization', `Bearer ${token}`);
    expect(analytics.status).toBe(200);
    expect(analytics.body.data.transmissionsBlocked).toBe(0);
  });

  it('rejects expired and tampered JWT tokens and enforces production JWT_SECRET requirement', async () => {
    const { user } = await registerUser('jwt@example.com');

    // Tampered token
    const badRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer not.a.valid.jwt');
    expect(badRes.status).toBe(401);
    expect(badRes.body.error.code).toBe('INVALID_TOKEN');

    // Expired token
    const expiredToken = jwt.sign(
      { sub: user.id, email: user.email, role: user.role },
      process.env.JWT_SECRET!,
      { expiresIn: -10 },
    );
    const expiredRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`);
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.error.code).toBe('TOKEN_EXPIRED');

    // Production missing/short JWT_SECRET must throw
    const prevEnv = process.env.NODE_ENV;
    const prevSecret = process.env.JWT_SECRET;
    try {
      process.env.NODE_ENV = 'production';
      process.env.JWT_SECRET = 'too-short';
      expect(() => getJwtSecret()).toThrow(/JWT_SECRET must be set/i);

      // Non-production missing JWT_SECRET produces consistent ephemeral 96-hex-char secret
      process.env.NODE_ENV = 'development';
      delete process.env.JWT_SECRET;
      const s1 = getJwtSecret();
      const s2 = getJwtSecret();
      expect(s1).toMatch(/^[a-f0-9]{96}$/);
      expect(s1).toBe(s2);
    } finally {
      process.env.NODE_ENV = prevEnv;
      process.env.JWT_SECRET = prevSecret;
    }
  });

  it('handles Gemini invalid API key, quota (429), and network errors gracefully', async () => {
    const { token } = await registerUser('gemini-err@example.com');
    const createTask = () =>
      request(app)
        .post('/api/tasks')
        .set('Authorization', `Bearer ${token}`)
        .send({
          goal: 'Explain the visible summary card',
          redactedText: 'Public summary page',
          redactionSummary: { ...cleanSummary, totalDetected: 0, totalRedacted: 0, categories: {} },
          captchaDetected: false,
        });

    process.env.GEMINI_API_KEY = 'fake-invalid-key-1234567890';
    try {
      // 1. Invalid key (HTTP 403 from Gemini) -> 502 GEMINI_API_ERROR
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: false,
          status: 403,
          text: async () => 'API key not valid',
        }),
      );
      const t1 = await createTask();
      const r1 = await request(app)
        .post('/api/agent/analyze')
        .set('Authorization', `Bearer ${token}`)
        .send({
          taskId: t1.body.data.task.id,
          aiTransmissionApproved: true,
          redactedText: 'Public summary page',
          redactionSummary: { ...cleanSummary, totalDetected: 0, totalRedacted: 0, categories: {} },
        });
      expect(r1.status).toBe(502);
      expect(r1.body.error.code).toBe('GEMINI_API_ERROR');

      // 2. Quota exhausted (HTTP 429) -> retries twice, returns 429 GEMINI_TEMPORARY_ERROR
      const fetch429 = vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
        text: async () => 'Rate limit exceeded',
      });
      vi.stubGlobal('fetch', fetch429);
      const t2 = await createTask();
      const r2 = await request(app)
        .post('/api/agent/analyze')
        .set('Authorization', `Bearer ${token}`)
        .send({
          taskId: t2.body.data.task.id,
          aiTransmissionApproved: true,
          redactedText: 'Public summary page',
          redactionSummary: { ...cleanSummary, totalDetected: 0, totalRedacted: 0, categories: {} },
        });
      expect(r2.status).toBe(429);
      expect(r2.body.error.code).toBe('GEMINI_TEMPORARY_ERROR');
      expect(fetch429).toHaveBeenCalledTimes(2);

      // 3. Network failure -> 502 GEMINI_NETWORK_ERROR
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNRESET')));
      const t3 = await createTask();
      const r3 = await request(app)
        .post('/api/agent/analyze')
        .set('Authorization', `Bearer ${token}`)
        .send({
          taskId: t3.body.data.task.id,
          aiTransmissionApproved: true,
          redactedText: 'Public summary page',
          redactionSummary: { ...cleanSummary, totalDetected: 0, totalRedacted: 0, categories: {} },
        });
      expect(r3.status).toBe(502);
      expect(r3.body.error.code).toBe('GEMINI_NETWORK_ERROR');
    } finally {
      delete process.env.GEMINI_API_KEY;
    }
  });

  it('covers profile, password change, extension sync, scan-pii, task search/cancel, logout, and indexes', async () => {
    const { token } = await registerUser('full@example.com');

    // Profile update
    const prof = await request(app)
      .patch('/api/users/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Full Audit User', organization: 'QA Org' });
    expect(prof.status).toBe(200);
    expect(prof.body.data.user.name).toBe('Full Audit User');

    // Change password & verify new password works
    const pwRes = await request(app)
      .post('/api/users/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'StrongPassword1', newPassword: 'NewStrongPassword2' });
    expect(pwRes.status).toBe(200);

    const relogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'full@example.com', password: 'NewStrongPassword2' });
    expect(relogin.status).toBe(200);

    // Extension heartbeat + status
    const hb = await request(app)
      .post('/api/extension/heartbeat')
      .set('Authorization', `Bearer ${token}`)
      .send({
        extensionId: 'test-ext-id',
        version: '1.0.0',
        activeTabUrl: 'https://example.org',
        activeTabTitle: 'Example',
        capturePermissionGranted: true,
      });
    expect(hb.status).toBe(200);
    const extStatus = await request(app).get('/api/extension/status').set('Authorization', `Bearer ${token}`);
    expect(extStatus.status).toBe(200);
    expect(extStatus.body.data.connected).toBe(true);

    // Agent status + scan-pii (never echoes raw PII)
    const agentStatus = await request(app).get('/api/agent/status');
    expect(agentStatus.status).toBe(200);
    expect(agentStatus.body.data.geminiConfigured).toBe(false);

    const scan = await request(app)
      .post('/api/agent/scan-pii')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'Email secret.person@example.org and phone 415-555-0199' });
    expect(scan.status).toBe(200);
    expect(scan.body.data.totalDetected).toBe(2);
    expect(JSON.stringify(scan.body)).not.toContain('secret.person@example.org');
    expect(JSON.stringify(scan.body)).not.toContain('415-555-0199');

    // Task search + cancel
    const t = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Searchable Audit Task',
        goal: 'Verify cancel endpoint',
        redactedText: 'Safe text',
        redactionSummary: { ...cleanSummary, totalDetected: 0, totalRedacted: 0, categories: {} },
        captchaDetected: false,
      });
    const taskId = t.body.data.task.id as string;

    const search = await request(app)
      .get('/api/tasks?search=Searchable')
      .set('Authorization', `Bearer ${token}`);
    expect(search.status).toBe(200);
    expect(search.body.data.tasks).toHaveLength(1);

    const cancel = await request(app)
      .post(`/api/tasks/${taskId}/cancel`)
      .set('Authorization', `Bearer ${token}`);
    expect(cancel.status).toBe(200);
    expect(cancel.body.data.task.status).toBe('cancelled');

    const logout = await request(app).post('/api/auth/logout');
    expect(logout.status).toBe(200);

    // Mongoose indexes exist
    await Promise.all([User.init(), PrivacySettings.init(), Task.init()]);
    const userIndexes = await User.collection.indexes();
    const settingsIndexes = await PrivacySettings.collection.indexes();
    const taskIndexes = await Task.collection.indexes();
    expect(userIndexes.some((i) => i.key.email === 1 && i.unique)).toBe(true);
    expect(settingsIndexes.some((i) => i.key.userId === 1 && i.unique)).toBe(true);
    expect(taskIndexes.some((i) => i.key.userId === 1 && i.key.createdAt === -1)).toBe(true);

    // MongoDB graceful failure handling when URI is invalid/missing placeholder
    const badDb = await connectDatabase('mongodb+srv://<username>:<password>@bad.mongodb.net/x');
    expect(badDb).toBe(false);
  });
});
