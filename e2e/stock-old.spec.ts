import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { seedSession } from './fixtures/session';
import { waitForAnimations } from './fixtures/animations';
import { mockApi } from './fixtures/api-mock';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
};

test.describe('Stock (OLD) — Tasks 1-3', () => {
  test('dashboard 2-decimal GOLD OLD & per-type rates, Stock OUT AP 2-decimal truncation, and history time filter', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockApi(page);

    const historyRequests: string[] = [];
    const stockOutBodies: Array<Record<string, unknown>> = [];

    await page.route('**/api/stock/out', async (route) => {
      if (route.request().method() === 'POST') {
        stockOutBodies.push(route.request().postDataJSON() as Record<string, unknown>);
        return route.fulfill({
          status: 201,
          headers: CORS,
          contentType: 'application/json',
          body: JSON.stringify({ id: 'mv-out-1', code: 'OUT-001', status: 'PENDING' }),
        });
      }
      return route.fallback();
    });

    await page.route('**/api/catalog/gold-types**', async (route) => {
      await route.fulfill({
        status: 200,
        headers: CORS,
        contentType: 'application/json',
        body: JSON.stringify([
          { id: 'gt1', code: 'GOOD', nameLo: 'ຄຳດີ', isStockType: true },
          { id: 'gt2', code: 'BOILED', nameLo: 'ຄຳຕົ້ມ', isStockType: true },
        ]),
      });
    });

    await page.route('**/api/catalog/partners**', async (route) => {
      await route.fulfill({
        status: 200,
        headers: CORS,
        contentType: 'application/json',
        body: JSON.stringify([
          { id: 'p-fac', code: 'FACTORY', nameLo: 'FACTORY', direction: 'BOTH', type: 'FACTORY', tracksGoldApAr: true },
          { id: 'p-smith', code: 'OUTSOURCE_SMITH', nameLo: 'ຊ່າງນອກ', direction: 'BOTH', type: 'SMITH', tracksGoldApAr: true },
          { id: 'p-other', code: 'OTHER', nameLo: 'ອື່ນໆ', direction: 'BOTH', type: 'INTERNAL', tracksGoldApAr: true },
        ]),
      });
    });

    await page.route('**/api/stock/old/balances**', async (route) => {
      await route.fulfill({
        status: 200,
        headers: CORS,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'ob1',
            goldTypeId: 'gt1',
            openingWeightG: '50.000',
            openingCost: '120000000',
            inG: '70.500',
            outG: '0',
            priceIn: '169200000',
            priceOut: '0',
            closingWeightG: '120.500',
            closingCost: '289200000',
            goldType: { id: 'gt1', nameLo: 'ຄຳດີ' },
          },
          {
            id: 'ob2',
            goldTypeId: 'gt2',
            openingWeightG: '29.750',
            openingCost: '60800000',
            inG: '0',
            outG: '0',
            priceIn: '0',
            priceOut: '0',
            closingWeightG: '29.750',
            closingCost: '60800000',
            goldType: { id: 'gt2', nameLo: 'ຄຳຕົ້ມ' },
          },
        ]),
      });
    });

    await page.route('**/api/stock/old/history**', async (route) => {
      const url = new URL(route.request().url());
      historyRequests.push(url.search);
      await route.fulfill({
        status: 200,
        headers: CORS,
        contentType: 'application/json',
        body: JSON.stringify({
          rows: [
            {
              id: 'ol1',
              movementId: 'm1',
              goldTypeId: 'gt1',
              businessDate: '2026-11-16',
              createdAt: '2026-11-16T09:30:00+07:00',
              partnerLabel: 'Cashier',
              typeLabel: 'IN — IN-001',
              goldInG: '70.500',
              goldOutG: '0',
              weightG: '120.500',
              priceIn: '169200000',
              priceOut: '0',
              cost: '289200000',
              goldType: { id: 'gt1', nameLo: 'ຄຳດີ' },
              createdBy: 'admin',
            },
          ],
          page: 1,
          pageSize: 5000,
          total: 1,
          pageCount: 1,
          fromDate: '2026-11-16',
          toDate: '2026-11-16',
        }),
      });
    });

    await seedSession(page, 'dark', true);
    await page.goto('/stock/old');
    await page.waitForLoadState('networkidle');
    await waitForAnimations(page);

    // Task 1: Dashboard removes ປະເພດຄຳ, shows GOLD (g) OLD to 2 decimals with unit (150.25 g), and shows per-type ລາຄາ/g & ລາຄາ/ບາດ
    await expect(page.getByText('ທີ່ມີຍອດໃນມື້ນີ້')).toHaveCount(0);
    await expect(page.getByText('GOLD (g) OLD')).toBeVisible();
    await expect(page.getByTitle('150.25 g')).toBeVisible();
    await expect(page.getByText('ຕົ້ນທຶນຄຳ OLD')).toBeVisible();
    await expect(page.getByText('350,000,000', { exact: true })).toBeVisible();

    // gt1: closingCost = 289,200,000, 289,200,000 / 120.500 = 2,400,000 LAK/g, * 15 = 36,000,000 LAK/ບາດ
    await expect(page.getByTitle('289,200,000')).toBeVisible();
    await expect(page.getByText('2,400,000').first()).toBeVisible();
    await expect(page.getByText('36,000,000').first()).toBeVisible();
    // gt2: closingCost = 60,800,000, 60,800,000 / 29.750 = 2,043,697.479... -> 2,043,697 LAK/g, * 15 = 30,655,462 LAK/ບາດ
    await expect(page.getByTitle('60,800,000')).toBeVisible();
    await expect(page.getByText('2,043,697').first()).toBeVisible();
    await expect(page.getByText('30,655,462').first()).toBeVisible();

    // TypeBalanceTable excludes ລາຄາ/g & ລາຄາ/ບາດ columns (shown on dashboard cards)
    const balanceRegion = page.getByRole('region', { name: 'ຍອດແຍກຕາມປະເພດຄຳ' });
    await expect(balanceRegion.getByRole('columnheader', { name: 'ລາຄາ/g' })).toHaveCount(0);
    await expect(balanceRegion.getByRole('columnheader', { name: 'ລາຄາ/ບາດ' })).toHaveCount(0);

    // Stock IN — ສາງຄຳເກົ່າ modal: ລາຍການຄຳ uses combobox & weight_g allows 2 decimals
    await page.getByRole('button', { name: 'IN', exact: true }).click();
    const inDialog = page.getByRole('dialog', { name: 'Stock IN — ສາງຄຳເກົ່າ' });
    await expect(inDialog).toBeVisible();

    const itemCombobox = inDialog.getByRole('combobox', { name: 'ລາຍການຄຳ' });
    await expect(itemCombobox).toBeVisible();
    await itemCombobox.click();
    await itemCombobox.fill('ແຫວນ');
    await page.getByRole('option', { name: 'ແຫວນ' }).dispatchEvent('mousedown');
    await expect(itemCombobox).toHaveValue('ແຫວນ');

    const inWeightInput = inDialog.getByLabel('weight_g');
    await inWeightInput.fill('12.345');
    await expect(inWeightInput).toHaveValue('12.34');

    const axeIn = await new AxeBuilder({ page })
      .include('[role="dialog"]')
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(
      axeIn.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
    ).toEqual([]);

    await inDialog.getByRole('button', { name: 'ຍົກເລີກ' }).click();
    await expect(inDialog).toBeHidden();

    // Stock OUT — ສາງຄຳເກົ່າ modal: AP(GOLD) weight keeps 2 decimals without rounding (ROUNDDOWN(..., 2))
    await page.getByRole('button', { name: 'OUT', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    // Both OUTSOURCE_SMITH and OTHER show %ຄຳ
    await dialog.locator('#partner').selectOption('p-other');
    await expect(dialog.locator('#pct')).toBeVisible();

    await dialog.locator('#partner').selectOption('p-smith');
    await expect(dialog.locator('#pct')).toBeVisible();

    await dialog.getByLabel('ປະເພດຄຳ').selectOption('gt1');
    const outWeightInput = dialog.getByLabel('weight_g');
    await outWeightInput.fill('12.345');
    await expect(outWeightInput).toHaveValue('12.34');
    await outWeightInput.fill('33');
    await dialog.locator('#pct').fill('96');
    // 33 * 0.96 = 31.68 -> 31.68 g (keeps 2 decimals, not rounded to 32)
    await expect(dialog.getByText('31.68 g', { exact: true })).toBeVisible();
    await expect(dialog.getByText(/ທົດສະນິຍົມ 2 ຕຳແໜ່ງ \(ບໍ່ປັດເສດ\)/)).toBeVisible();

    // >2 decimals truncated without rounding: 15 * 96.5% = 14.475 -> 14.47 g
    await dialog.getByLabel('weight_g').fill('15');
    await dialog.locator('#pct').fill('96.5');
    await expect(dialog.getByText('14.47 g', { exact: true })).toBeVisible();

    // Axe accessibility check on open Stock OUT modal
    const axe = await new AxeBuilder({ page })
      .include('[role="dialog"]')
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(
      axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
    ).toEqual([]);

    await dialog.getByRole('button', { name: 'ບັນທຶກ' }).click();
    await expect(dialog).toBeHidden();
    expect(stockOutBodies).toHaveLength(1);
    expect(stockOutBodies[0]).toMatchObject({
      scope: 'OLD',
      partnerId: 'p-smith',
      goldPercent: '96.5',
      lines: [{ goldTypeId: 'gt1', weightG: '15', quantity: 1 }],
    });

    // Time filter removed; switch to history tab and verify search & no start_time/end_time params
    await page.getByRole('tab', { name: /ປະຫວັດ Stock \(OLD\)/ }).click();
    const historyRegion = page.getByRole('region', { name: 'ປະຫວັດ Stock (OLD)' });
    await expect(historyRegion).toBeVisible();
    await expect(page.getByRole('button', { name: /ທຸກເວລາ/ })).toHaveCount(0);

    await page.getByLabel('ຄົ້ນຫາ (ແຫຼ່ງ / ປະເພດ / ລະຫັດ)').fill('IN-001');
    await expect
      .poll(() =>
        historyRequests.some(
          (q) =>
            q.includes('search=IN-001') &&
            !q.includes('start_time=') &&
            !q.includes('end_time='),
        ),
      )
      .toBe(true);
  });

  test('dashboard formatting, balance ordering (desc), tab switching, and 50-per-page history pagination', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockApi(page);

    await page.route('**/api/catalog/gold-types**', async (route) => {
      await route.fulfill({
        status: 200,
        headers: CORS,
        contentType: 'application/json',
        body: JSON.stringify([
          { id: 'gt1', code: 'GOOD', nameLo: 'ຄຳດີ', isStockType: true },
          { id: 'gt2', code: 'BOILED', nameLo: 'ຄຳຕົ້ມ', isStockType: true },
          { id: 'gt3', code: 'BAR', nameLo: 'ຄຳແທ່ງ', isStockType: true },
        ]),
      });
    });

    await page.route('**/api/ledger/wac**', async (route) => {
      await route.fulfill({
        status: 200,
        headers: CORS,
        contentType: 'application/json',
        body: JSON.stringify({
          newWeightG: '1875',
          newCost: '3000000000',
          pricePerG: '1600000',
          oldWeightG: '1250.5',
          oldCost: '2400000000',
        }),
      });
    });

    // Deliberately unsorted input order from API: 29.750, 0, 1220.750
    await page.route('**/api/stock/old/balances**', async (route) => {
      await route.fulfill({
        status: 200,
        headers: CORS,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'ob-small',
            goldTypeId: 'gt2',
            openingWeightG: '29.750',
            openingCost: '60000000',
            inG: '0',
            outG: '0',
            priceIn: '0',
            priceOut: '0',
            closingWeightG: '29.750',
            closingCost: '60000000',
            goldType: { id: 'gt2', nameLo: 'ຄຳຕົ້ມ' },
          },
          {
            id: 'ob-zero',
            goldTypeId: 'gt3',
            openingWeightG: '0',
            openingCost: '0',
            inG: '0',
            outG: '0',
            priceIn: '0',
            priceOut: '0',
            closingWeightG: '0',
            closingCost: '0',
            goldType: { id: 'gt3', nameLo: 'ຄຳແທ່ງ', isStockType: true },
          },
          {
            id: 'ob-non-stock',
            goldTypeId: 'gt-to-cash',
            openingWeightG: '0',
            openingCost: '0',
            inG: '0',
            outG: '0',
            priceIn: '0',
            priceOut: '0',
            closingWeightG: '0',
            closingCost: '0',
            goldType: { id: 'gt-to-cash', nameLo: 'ປ່ຽນເປັນເງິນ', isStockType: false },
          },
          {
            id: 'ob-large',
            goldTypeId: 'gt1',
            openingWeightG: '1000',
            openingCost: '2000000000',
            inG: '220.750',
            outG: '0',
            priceIn: '340000000',
            priceOut: '0',
            closingWeightG: '1220.750',
            closingCost: '2340000000',
            goldType: { id: 'gt1', nameLo: 'ຄຳດີ' },
          },
        ]),
      });
    });

    const historyRows = Array.from({ length: 55 }, (_, i) => ({
      id: `ol-${i + 1}`,
      movementId: `m-${i + 1}`,
      goldTypeId: 'gt1',
      businessDate: '2026-11-16',
      createdAt: '2026-11-16T09:30:00+07:00',
      partnerLabel: 'Cashier',
      typeLabel: `IN — IN-${String(i + 1).padStart(3, '0')}`,
      goldInG: '10.000',
      goldOutG: '0',
      weightG: '1220.750',
      priceIn: '20000000',
      priceOut: '0',
      cost: '2340000000',
      goldType: { id: 'gt1', nameLo: 'ຄຳດີ' },
      createdBy: 'admin',
    }));

    await page.route('**/api/stock/old/history**', async (route) => {
      await route.fulfill({
        status: 200,
        headers: CORS,
        contentType: 'application/json',
        body: JSON.stringify({
          rows: historyRows,
          page: 1,
          pageSize: 5000,
          total: historyRows.length,
          pageCount: 1,
          fromDate: '2026-11-16',
          toDate: '2026-11-16',
        }),
      });
    });

    await seedSession(page, 'dark', true);
    await page.goto('/stock/old');
    await page.waitForLoadState('networkidle');
    await waitForAnimations(page);

    // Dashboard number formatting with thousands separators
    await expect(page.getByTitle('1,250.50 g')).toBeVisible();
    await expect(page.getByText('2,400,000,000', { exact: true })).toBeVisible();

    // Tab switcher defaults to ຍອດແຍກຕາມປະເພດຄຳ and hides history panel
    const balanceTab = page.getByRole('tab', { name: /ຍອດແຍກຕາມປະເພດຄຳ/ });
    const historyTab = page.getByRole('tab', { name: /ປະຫວັດ Stock \(OLD\)/ });
    await expect(balanceTab).toHaveAttribute('aria-selected', 'true');
    await expect(historyTab).toHaveAttribute('aria-selected', 'false');
    await expect(page.getByRole('region', { name: 'ປະຫວັດ Stock (OLD)' })).toHaveCount(0);

    // Type balance rows ordered largest -> smallest closing weight (1,220.750 -> 29.750 -> 0)
    // and non-stock types (isStockType: false) are excluded
    const balanceRegion = page.getByRole('region', { name: 'ຍອດແຍກຕາມປະເພດຄຳ' });
    const firstCells = await balanceRegion
      .locator('tbody tr td:first-child')
      .allTextContents();
    expect(firstCells.map((s) => s.trim())).toEqual(['ຄຳດີ', 'ຄຳຕົ້ມ', 'ຄຳແທ່ງ']);
    await expect(page.getByText('ປ່ຽນເປັນເງິນ')).toHaveCount(0);

    // Filter to ມີຍອດເຫຼືອ excludes the 0 balance row
    await page.getByRole('tab', { name: /ມີຍອດເຫຼືອ/ }).click();
    await expect(balanceRegion.locator('tbody tr')).toHaveCount(2);

    // Axe accessibility check on Balances tab
    const axeBalances = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(axeBalances.violations).toEqual([]);

    // Switch to History tab -> time filter absent + 50 rows on page 1, 5 rows on page 2
    await historyTab.click();
    await expect(historyTab).toHaveAttribute('aria-selected', 'true');
    const historyRegion = page.getByRole('region', { name: 'ປະຫວັດ Stock (OLD)' });
    await expect(historyRegion).toBeVisible();
    await waitForAnimations(page);

    await expect(page.getByRole('button', { name: /ທຸກເວລາ/ })).toHaveCount(0);
    await expect(historyRegion.locator('tbody tr')).toHaveCount(50);

    await page.getByRole('button', { name: 'ໜ້າຕໍ່ໄປ' }).click();
    await expect(historyRegion.locator('tbody tr')).toHaveCount(5);

    // Axe accessibility check on History tab
    const axeHistory = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(axeHistory.violations).toEqual([]);
  });
});
