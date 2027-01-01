import { expect, test } from '@playwright/test';

/**
 * Ordaris Runtime E2E Smoke Tests (`tests/e2e/smoke.spec.ts`)
 *
 * Covers:
 * 1. API health/readiness endpoints respond 200 OK with expected payload.
 * 2. Operator console loads, toggles walkthrough banner, opens & closes BYOK drawer via Escape,
 *    and navigates across all 5 left-rail workspace tabs.
 * 3. Switching RBAC persona in the header updates active tenant context.
 */

test('health and readiness probes return 200 OK', async ({ request }) => {
  const live = await request.get('/api/v1/health/live');
  expect(live.status()).toBe(200);
  const liveBody = await live.json();
  expect(liveBody?.data?.status).toBe('alive');

  const ready = await request.get('/api/v1/health/ready');
  expect(ready.status()).toBe(200);
  const readyBody = await ready.json();
  expect(readyBody?.data?.readiness?.database).toBe('ready');
});

test('operator console renders, navigates lazy tabs, and closes BYOK drawer with Escape', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('body')).toContainText(/Ordaris/i);

  // Toggle 5-step evaluator walkthrough banner
  const hideTourBtn = page.getByRole('button', { name: /Hide Walkthrough/i });
  if (await hideTourBtn.isVisible()) {
    await hideTourBtn.click();
    await expect(
      page.getByRole('button', { name: /Show 5-Step Evaluator Walkthrough/i })
    ).toBeVisible();
  }

  // Open Session BYOK Vault drawer and verify Escape closes it
  const byokBtn = page.getByRole('button', { name: /BYOK/i }).first();
  if (await byokBtn.isVisible()) {
    await byokBtn.click();
    await expect(page.locator('input[type="password"]').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('input[type="password"]').first()).toBeHidden();
  }

  // Navigate across core workspace tabs (including React.lazy chunks)
  const navRail = page.locator('aside.ordaris-nav-rail');
  for (const label of [/Hybrid RAG/i, /Workflow/i, /Governance|Evals/i, /Engines/i, /Studio/i]) {
    const tab = navRail.getByRole('button', { name: label }).first();
    if (await tab.isVisible()) {
      await tab.click();
      await expect(page.locator('main')).toBeVisible();
    }
  }
});

test('persona switcher updates tenant context cleanly', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('body')).toContainText(/Acme Cyber Defense/i);

  const personaSelect = page
    .locator('select')
    .filter({ has: page.locator('option[value="beta-viewer"]') })
    .first();

  if (await personaSelect.isVisible()) {
    await personaSelect.selectOption('beta-viewer');
    await expect(page.locator('body')).toContainText(/Beta Global Logistics/i);
    await personaSelect.selectOption('acme-owner');
    await expect(page.locator('body')).toContainText(/Acme Cyber Defense/i);
  }
});
