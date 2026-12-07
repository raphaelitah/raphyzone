import { test, expect } from '@playwright/test';
import { login, ATHLETE } from './fixtures/auth';
import { makeApiClient } from './fixtures/apiClient';

// Plan generation calls the real LLM-backed edge function (see plan-builder.spec.js).
test.describe.configure({ timeout: 180000 });

// Sunday of the current week (local), as YYYY-MM-DD — the expected plan start
// when the athlete's week starts on Sunday.
function currentSundayISO() {
  const d = new Date();
  d.setDate(d.getDate() - d.getDay());
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

test.describe('Sunday week start end to end @llm-quota', () => {
  let api;
  let userId;

  test.beforeEach(async () => {
    api = makeApiClient();
    const { data } = await api.auth.signInWithPassword(ATHLETE);
    userId = data.user.id;
    await api.from('athlete_profiles').update({ week_start_day: 'Sunday' }).eq('user_id', userId);
    await api.from('weekly_plans').delete().eq('user_id', userId).eq('week_start_date', currentSundayISO());
  });

  test.afterEach(async () => {
    await api.from('weekly_plans').delete().eq('user_id', userId).eq('week_start_date', currentSundayISO());
    await api.from('athlete_profiles').update({ week_start_day: 'Monday' }).eq('user_id', userId);
  });

  test('plan is keyed to Sunday, days run Sun..Sat, and Home finds it', async ({ page }) => {
    await login(page);
    await page.goto('/plan');
    await expect(page.getByText(/week of/i)).toBeVisible();

    await page.getByText('Normal week', { exact: true }).click();
    await page.getByRole('button', { name: /generate my week/i }).click();

    const approveButton = page.getByRole('button', { name: /approve plan/i });
    const autoApproved = page.getByText(/plan auto-approved/i);
    await expect(approveButton.or(autoApproved)).toBeVisible({ timeout: 150000 });

    const sunday = currentSundayISO();
    const { data: plans } = await api.from('weekly_plans').select('*').eq('user_id', userId).eq('week_start_date', sunday);
    expect(plans?.length).toBe(1);
    const workouts = plans[0].workouts;
    const order = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    expect(workouts.map((w) => w.day)).toEqual(order);
    workouts.forEach((w, i) => {
      const expected = new Date(`${sunday}T00:00:00Z`);
      expected.setUTCDate(expected.getUTCDate() + i);
      expect(w.date).toBe(expected.toISOString().slice(0, 10));
    });

    if (await approveButton.isVisible()) await approveButton.click();
    await page.waitForURL('/', { timeout: 15000 });

    // Home loads the plan by the Sunday start date, so it must show plan content
    // rather than the "build your week" empty state.
    await expect(page.getByText(/build my week|no plan/i)).toHaveCount(0);
  });
});
