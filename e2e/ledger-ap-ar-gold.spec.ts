import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { seedSession } from './fixtures/session';
import { waitForAnimations } from './fixtures/animations';
import { mockApi } from './fixtures/api-mock';
import { findLowContrast } from './fixtures/contrast';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
};

test.describe('AP/AR (GOLD) — Supplier Dashboard & 2-Decimal Weight Display', () => {
  for (const side of ['AP', 'AR'] as const) {
    const routePath = side === 'AP' ? '/ledger/ap-gold' : '/ledger/ar-gold';

    test(`${side}: renders 2-decimal weights/baht across summary, supplier cards & history, and filters history`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await mockApi(page);

      const historyRequests: string[] = [];

      await page.route('**/api/ledger/ap-ar/gold/partners**', async (route) => {
        await route.fulfill({
          status: 200,
          headers: CORS,
          contentType: 'application/json',
          body: JSON.stringify([
            {
              partnerId: 'p-easy',
              partnerCode: 'EASY',
              partnerNameLo: 'EASY',
              side,
              broughtForwardG: '10.00',
              increasesG: '25.00',
              decreasesG: '5.00',
              currentG: '30.00',
            },
            {
              partnerId: 'p-fac',
              partnerCode: 'FACTORY',
              partnerNameLo: 'FACTORY',
              side,
              broughtForwardG: '5.00',
              increasesG: '15.00',
              decreasesG: '5.00',
              currentG: '15.00',
            },
          ]),
        });
      });

      await page.route('**/api/ledger/ap-ar/gold/history**', async (route) => {
        const url = new URL(route.request().url());
        historyRequests.push(url.search);
        await route.fulfill({
          status: 200,
          headers: CORS,
          contentType: 'application/json',
          body: JSON.stringify({
            rows: [
              {
                id: 'g1',
                businessDate: '2026-10-18',
                createdAt: '2026-10-18T09:30:00.000Z',
                side,
                typeLabel: 'ຮັບເຂົ້າຈາກ EASY',
                goldInG: '15.00',
                goldOutG: '0.00',
                weightG: '30.00',
                priceIn: '37500000',
                priceOut: '0',
                cost: '37500000',
                note: null,
                partner: { nameLo: 'EASY' },
                createdBy: 'admin',
              },
            ],
            page: 1,
            pageSize: 5000,
            total: 1,
            pageCount: 1,
            fromDate: '2026-10-18',
            toDate: '2026-10-18',
          }),
        });
      });

      await seedSession(page, 'dark', true);
      await page.goto(routePath);
      await page.waitForLoadState('networkidle');
      await page.evaluate(() => document.fonts.ready);
      await waitForAnimations(page);

      // Task 1: Dashboard summarizing ຍອດປັດຈຸບັນ(g) of Supplier sources
      const dashboard = page.getByRole('region', {
        name: 'ສະຫຼຸບຍອດປັດຈຸບັນ (g) ຕາມແຫຼ່ງ Supplier',
      });
      await expect(dashboard).toBeVisible();
      await expect(dashboard.getByText('2 ແຫຼ່ງ')).toBeVisible();
      await expect(dashboard.getByText('ລວມ 45.00 g · 3.00 ບາດ')).toBeVisible();

      const easyCard = dashboard.getByRole('button', { name: /EASY/ });
      await expect(easyCard).toBeVisible();
      await expect(easyCard.getByText('10.00', { exact: true })).toBeVisible();
      await expect(easyCard.getByText('25.00', { exact: true })).toBeVisible();
      await expect(easyCard.getByText('5.00', { exact: true })).toBeVisible();
      await expect(easyCard.getByText('30.00 g')).toBeVisible();
      await expect(easyCard.getByText('2.00 ບາດ')).toBeVisible();

      // Summary table shows 2-decimal weights and baht
      const summaryRegion = page.getByRole('region', { name: `ຍອດລວມ ${side} (GOLD)` });
      await expect(summaryRegion.getByText(side === 'AP' ? '2.00' : '3.00', { exact: true })).toBeVisible();

      // History table shows 2-decimal goldInG / goldOutG / weightG
      const historyRegion = page.getByRole('region', { name: 'ປະຫວັດ AP-AR (GOLD)' });
      await expect(historyRegion.getByText('15.00', { exact: true })).toBeVisible();
      await expect(historyRegion.getByText('0.00', { exact: true })).toBeVisible();
      await expect(historyRegion.getByText('30.00', { exact: true })).toBeVisible();

      // Clicking a supplier card filters history by partnerId
      await easyCard.click();
      await expect(easyCard).toHaveAttribute('aria-pressed', 'true');
      await expect
        .poll(() => historyRequests.some((q) => q.includes('partnerId=p-easy')))
        .toBe(true);

      // Search box sends search param
      await page.getByLabel('ຄົ້ນຫາ ແຫຼ່ງ / ປະເພດ / ໝາຍເຫດ').fill('EASY');
      await expect
        .poll(() => historyRequests.some((q) => q.includes('search=EASY')))
        .toBe(true);

      // Contrast + Axe check
      const low = await findLowContrast(page, ['main']);
      expect(low).toEqual([]);
      const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(
        axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
      ).toEqual([]);
    });
  }
});
