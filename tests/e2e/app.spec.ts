import { expect, test } from '@playwright/test';

test.describe('IDOT-Agent Frontend E2E Smoke Suite', () => {
  test('renders polished login screen and navigates to registration', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
    await expect(page.getByLabel('Work Email')).toBeVisible();
    await expect(page.getByLabel('Password')).toBeVisible();

    await page.getByRole('link', { name: 'Create account' }).click();
    await expect(page).toHaveURL(/\/register/);
    await expect(page.getByRole('heading', { name: 'Create your IDOT-Agent account' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create Free Account' })).toBeVisible();
  });

  test('redirects unauthenticated visitors away from protected routes', async ({ page }) => {
    for (const route of ['/workspace', '/history', '/privacy', '/settings']) {
      await page.goto(route);
      await expect(page).toHaveURL(/\/login/);
    }
  });

  test('executes real local Tesseract.js OCR and pixel redaction on synthetic PII screenshot', async ({ page }) => {
    test.setTimeout(90000);

    // Seed fake local auth token & stub only session/settings endpoints so Agent Workspace renders locally
    await page.addInitScript(() => {
      localStorage.setItem('idot_agent_jwt', 'local-e2e-audit-token');
    });

    await page.route('**/api/health', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            service: 'IDOT-Agent API',
            version: '1.0.0',
            status: 'partial',
            database: 'connected',
            geminiConfigured: false,
            geminiModel: 'gemini-2.0-flash',
            missingConfig: ['GEMINI_API_KEY'],
            timestamp: new Date().toISOString(),
          },
        }),
      });
    });

    await page.route('**/api/auth/me', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            user: {
              id: 'e2e-user',
              name: 'Audit Tester',
              email: 'audit@example.com',
              role: 'user',
              avatarColor: '#2563eb',
              createdAt: new Date().toISOString(),
            },
          },
        }),
      });
    });

    await page.route('**/api/privacy/settings', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            settings: {
              enabledCategories: {
                email: true,
                phone: true,
                credit_card: true,
                ssn: true,
                api_key: true,
                ip_address: true,
                iban: true,
                dob: true,
                address: true,
                credential: true,
                national_id: true,
              },
              redactionStyle: 'blackout',
              redactionPaddingPx: 4,
              requireApprovalBeforeAi: true,
              requireApprovalBeforeConsequentialAction: true,
              blockSensitiveDomains: true,
              blockedDomains: ['stripe.com'],
              allowLocalOcrOnly: false,
              storeRedactedScreenshots: false,
              retentionDays: 30,
            },
          },
        }),
      });
    });

    await page.goto('/workspace');
    await page.getByRole('button', { name: 'Load Test PII Sample' }).click();
    await expect(page.getByRole('button', { name: 'Run Local OCR' })).toBeEnabled();

    await page.getByRole('button', { name: 'Run Local OCR' }).click();

    // Wait for real Tesseract.js OCR + bounding-box redaction to finish
    await expect(page.getByText(/OCR completed in/i)).toBeVisible({ timeout: 60000 });
    await expect(page.getByText(/Safe for Approved Redacted Transmission/i)).toBeVisible();

    const redactedSrc = await page.getByAltText('Redacted screenshot preview').getAttribute('src');
    expect(redactedSrc).toMatch(/^data:image\/png;base64,/);

    // Toggle to original preview and verify pixels actually changed (redaction applied)
    await page.getByRole('button', { name: 'Original (Local Only)' }).click();
    const originalSrc = await page.getByAltText('Original local screenshot').getAttribute('src');
    expect(originalSrc).toMatch(/^data:image\/png;base64,/);
    expect(redactedSrc).not.toEqual(originalSrc);

    // Verify detected PII regions were actually found and rendered
    await expect(page.getByText(/Residual PII:\s*0/i)).toBeVisible();
    await expect(page.getByText(/Email Addresses/i).first()).toBeVisible();
    await expect(page.getByText(/Social Security \(SSN\)/i).first()).toBeVisible();
    await expect(page.getByText(/IPv4 Addresses/i).first()).toBeVisible();
  });
});
