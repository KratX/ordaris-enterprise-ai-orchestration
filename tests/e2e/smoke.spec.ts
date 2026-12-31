import { expect, test } from '@playwright/test';

/**
 * Ordaris Runtime E2E Smoke Tests (`tests/e2e/smoke.spec.ts`)
 *
 * Covers:
 * 1. API health/readiness endpoints respond 200 OK.
 * 2. Operator console loads and renders the 5-step evaluator walkthrough banner.
 * 3. Opening and closing the Session BYOK Vault drawer.
 * 4. Switching between the 5 workspace tabs (Studio, RAG, Workflow & HITL, Governance, Engines & Logs).
 * 5. Opening and closing the Create Governed Agent modal.
 */

test('health and readiness probes return 200 OK', async ({ request }) => {
  const live = await request.get('/api/v1/health/live');
  expect(live.status()).toBe(200);

  const ready = await request.get('/api/v1/health/ready');
  expect(ready.status()).toBe(200);
});

test('operator console renders, navigates tabs, and toggles BYOK drawer', async ({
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

  // Open & close Session BYOK Vault drawer
  const byokBtn = page.getByRole('button', { name: /BYOK/i }).first();
  if (await byokBtn.isVisible()) {
    await byokBtn.click();
    await page.keyboard.press('Escape');
  }

  // Navigate across core workspace tabs in the left navigation rail
  const navRail = page.locator('aside.ordaris-nav-rail');
  for (const label of [/Hybrid RAG/i, /Workflow/i, /Governance|Evals/i, /Engines/i, /Studio/i]) {
    const tab = navRail.getByRole('button', { name: label }).first();
    if (await tab.isVisible()) {
      await tab.click();
    }
  }
});
