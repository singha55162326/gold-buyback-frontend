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

test.describe('AP/AR (Cash) — Supplier Summary Dashboard, History & Credit Receipt View', () => {
  for (const side of ['AP', 'AR'] as const) {
    const routePath = side === 'AP' ? '/ledger/ap-cash' : '/ledger/ar-cash';

    test(`${side}: COH-style supplier LAK/THB/USD dashboard, stacked date/time without time filter, & credit receipt view modal`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await mockApi(page);

      const historyRequests: string[] = [];

      await page.route(`**/api/finance/ap-ar/${side}/partners**`, async (route) => {
        await route.fulfill({
          status: 200,
          headers: CORS,
          contentType: 'application/json',
          body: JSON.stringify([
            {
              partnerId: 'p-easy',
              partnerCode: 'EASY',
              partnerNameLo: 'EASY',
              isActive: true,
              currency: 'LAK',
              broughtForward: '1000000',
              increases: '2000000',
              decreases: '500000',
              current: '2500000',
            },
            {
              partnerId: 'p-easy',
              partnerCode: 'EASY',
              partnerNameLo: 'EASY',
              isActive: true,
              currency: 'THB',
              broughtForward: '0',
              increases: '15000',
              decreases: '5000',
              current: '10000',
            },
            {
              partnerId: 'p-fac',
              partnerCode: 'FACTORY',
              partnerNameLo: 'FACTORY',
              isActive: true,
              currency: 'USD',
              broughtForward: '200',
              increases: '300',
              decreases: '0',
              current: '500',
            },
          ]),
        });
      });

      await page.route(`**/api/finance/ap-ar/${side}/history**`, async (route) => {
        const url = new URL(route.request().url());
        historyRequests.push(url.search);
        await route.fulfill({
          status: 200,
          headers: CORS,
          contentType: 'application/json',
          body: JSON.stringify({
            rows: [
              // Older LAK row with higher sequence (tests chronological sorting by createdAt)
              {
                id: 'h-old-lak',
                businessDate: '2026-10-18',
                createdAt: '2026-10-18T02:15:00.000Z',
                sequence: 5,
                refType: 'ADJUSTMENT',
                refId: null,
                currency: 'LAK',
                amountIn: '1000000',
                amountOut: '0',
                balance: '1000000',
                note: 'ລາຍການກ່ອນ',
                partnerId: 'p-easy',
                partner: { id: 'p-easy', nameLo: 'EASY' },
                category: { nameLo: 'ຄ່າສິນຄ້າ' },
                method: null,
                bankAccountId: null,
                bankAccount: null,
                createdBy: 'admin',
              },
              // Newer credit installment receipt via Bank Transfer (BCEL)
              {
                id: 'h-new-credit',
                businessDate: '2026-10-18',
                createdAt: '2026-10-18T08:45:00.000Z',
                sequence: 1,
                refType: 'CREDIT_RECEIPT',
                refId: 'cd1',
                currency: 'LAK',
                amountIn: '0',
                amountOut: '5000000',
                balance: '23500000',
                note: 'ຮັບຄ່າງວດ CR-261018-001',
                partnerId: null,
                partner: null,
                category: null,
                method: 'BANK',
                bankAccountId: 'b1',
                bankAccount: { id: 'b1', code: 'BCEL', nameLo: 'ທະນາຄານ BCEL' },
                creditCode: 'CR-261018-001',
                customerPhone: '020 5551 2345',
                creditReceipts: [
                  {
                    id: 'rec-1',
                    method: 'BANK',
                    bankAccountId: 'b1',
                    currency: 'LAK',
                    amount: '5000000',
                    amountLak: '5000000',
                    changeLak: '0',
                    isDownPayment: false,
                    createdAt: '2026-10-18T08:45:00.000Z',
                    bankAccount: { id: 'b1', code: 'BCEL', nameLo: 'ທະນາຄານ BCEL' },
                  },
                ],
                createdBy: 'admin',
              },
            ],
            page: 1,
            pageSize: 5000,
            total: 2,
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

      // Task 2: COH-style Dashboard summarizing Supplier LAK, THB, USD current balances
      const dashboard = page.getByRole('region', {
        name: /ຫ້ອງສະຫຼຸບ ແຫຼ່ງ Supplier.*LAK, THB, USD/,
      });
      await expect(dashboard).toBeVisible();
      await expect(dashboard.getByText('2 ແຫຼ່ງ')).toBeVisible();
      await expect(dashboard.getByRole('tab', { name: /ພາບລວມ \(Summary\)/ })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await expect(dashboard.getByText('2,500,000').first()).toBeVisible();
      await expect(dashboard.getByText('10,000.00').first()).toBeVisible();
      await expect(dashboard.getByText('500.00').first()).toBeVisible();

      // Switch to Detailed mode and back
      await dashboard.getByRole('tab', { name: /ລາຍລະອຽດ \(Detailed\)/ }).click();
      await expect(dashboard.getByRole('columnheader', { name: 'ຍອດຍົກມາ' })).toBeVisible();
      await dashboard.getByRole('tab', { name: /ພາບລວມ \(Summary\)/ }).click();

      // Task 1: No time filter ("ທຸກເວລາ") present, and no start_time/end_time params sent
      await expect(page.getByRole('button', { name: /ທຸກເວລາ/ })).toHaveCount(0);
      expect(historyRequests.some((q) => q.includes('start_time') || q.includes('end_time'))).toBe(
        false,
      );

      // Task 1: History table stacks date on top and time below, ordered newest first
      const historyTable = page.getByRole('region', { name: `History ${side} (Cash)` });
      const rows = historyTable.locator('tbody tr');
      await expect(rows).toHaveCount(2);
      // First row is the newer 08:45 UTC (15:45 local) credit receipt, NOT the sequence=5 02:15 row
      await expect(rows.nth(0)).toContainText('ຮັບຄ່າງວດ CR-261018-001');
      await expect(rows.nth(0).locator('td').first().locator('span')).toHaveCount(2);

      // Task 2: View button on AR credit receipt shows Cash/Bank method & Bank name
      await rows.nth(0).getByRole('button', { name: /View/ }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await expect(dialog.getByText('ເງິນໂອນ (Bank Transfer)').first()).toBeVisible();
      await expect(dialog.getByText('ທະນາຄານ BCEL').first()).toBeVisible();
      await expect(dialog.getByText('CR-261018-001').first()).toBeVisible();
      await dialog.getByRole('button', { name: 'ປິດ (Close)' }).click();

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
