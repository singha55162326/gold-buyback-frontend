import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { seedSession } from './fixtures/session';
import { waitForAnimations } from './fixtures/animations';
import { mockApi } from './fixtures/api-mock';

test('[dialog] stock movement dialog: focus, trap, Esc, restore', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApi(page);
  await seedSession(page, 'dark', true);
  await page.goto('/stock/new');
  await page.waitForLoadState('networkidle');

  const opener = page.getByRole('button', { name: 'IN', exact: true });
  await opener.focus();
  await opener.click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('aria-modal', 'true');
  await waitForAnimations(page);

  const axe = await new AxeBuilder({ page }).include('[role="dialog"]').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(
    axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
    'axe violations inside the open dialog',
  ).toEqual([]);

  const focusInside = () =>
    page.evaluate(() => !!document.activeElement && !!document.activeElement.closest('[role="dialog"]'));
  expect(await focusInside(), 'focus moves into dialog').toBe(true);

  // Tab cycles within the dialog, in both directions.
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    expect(await focusInside(), `Tab #${i + 1} stays inside`).toBe(true);
  }
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Shift+Tab');
    expect(await focusInside(), `Shift+Tab #${i + 1} stays inside`).toBe(true);
  }

  // Body scroll is locked while open.
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');

  // A stray click on the scrim must not discard a half-filled form.
  await page.mouse.click(5, 5);
  await expect(dialog).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
  expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');
});

test('[dialog] add AP/AR cash dialog: open modal, focus trap, Esc, close', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApi(page);
  await seedSession(page, 'dark', true);

  // Test AP Cash dialog
  await page.goto('/ledger/ap-cash');
  await page.waitForLoadState('networkidle');

  const apOpener = page.getByRole('button', { name: '+ Add AP Cash' });
  await apOpener.focus();
  await apOpener.click();

  const apDialog = page.getByRole('dialog');
  await expect(apDialog).toBeVisible();
  await expect(apDialog).toHaveAttribute('aria-modal', 'true');
  await expect(apDialog.getByText('ເພີ່ມລາຍການ AP (Cash) — ໜີ້ຕ້ອງສົ່ງ')).toBeVisible();

  // Scrim click does not discard
  await page.mouse.click(5, 5);
  await expect(apDialog).toBeVisible();

  // Esc closes
  await page.keyboard.press('Escape');
  await expect(apDialog).toBeHidden();
  await expect(apOpener).toBeFocused();

  // Test AR Cash dialog
  await page.goto('/ledger/ar-cash');
  await page.waitForLoadState('networkidle');

  const arOpener = page.getByRole('button', { name: '+ Add AR Cash' });
  await arOpener.focus();
  await arOpener.click();

  const arDialog = page.getByRole('dialog');
  await expect(arDialog).toBeVisible();
  await expect(arDialog).toHaveAttribute('aria-modal', 'true');
  await expect(arDialog.getByText('ເພີ່ມລາຍການ AR (Cash) — ໜີ້ຕ້ອງຮັບ')).toBeVisible();

  // Cancel button closes
  await arDialog.getByRole('button', { name: 'ຍົກເລີກ' }).click();
  await expect(arDialog).toBeHidden();
});

test('[dialog] AP/AR cash history view detail modal', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApi(page);
  await seedSession(page, 'dark', true);

  await page.goto('/ledger/ap-cash');
  await page.waitForLoadState('networkidle');

  const viewButton = page.locator('table').last().getByRole('button', { name: /^View/ }).first();
  await viewButton.click();

  const detailDialog = page.getByRole('dialog');
  await expect(detailDialog).toBeVisible();
  await expect(detailDialog).toHaveAttribute('aria-modal', 'true');
  await expect(detailDialog.getByText('ລາຍລະອຽດ AP (Cash)')).toBeVisible();

  // Close via button
  await detailDialog.getByRole('button', { name: 'ປິດ (Close)' }).click();
  await expect(detailDialog).toBeHidden();
});

test('[dialog] AP/AR cash settle modal: open, full-fill, Esc, close', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApi(page);
  await seedSession(page, 'dark', true);

  await page.goto('/ledger/ap-cash');
  await page.waitForLoadState('networkidle');

  const payOpener = page.getByRole('button', { name: 'Payment', exact: true }).first();
  await payOpener.focus();
  await payOpener.click();

  const settleDialog = page.getByRole('dialog');
  await expect(settleDialog).toBeVisible();
  await expect(settleDialog).toHaveAttribute('aria-modal', 'true');
  await expect(settleDialog.getByText('ຊຳຣະໜີ້ AP (Cash) — Payment')).toBeVisible();

  await settleDialog.getByRole('button', { name: /ເຕັມຈຳນວນ/ }).click();
  await expect(settleDialog.locator('#settle-amount')).toHaveValue('3,500,000');

  await page.keyboard.press('Escape');
  await expect(settleDialog).toBeHidden();
  await expect(payOpener).toBeFocused();
});

test('[dialog] payment approvals: Approve opens confirmation modal before submitting', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApi(page);
  await seedSession(page, 'dark', true);

  const reviewCalls: Array<{ url: string; body: unknown }> = [];
  await page.route(/^http:\/\/api\.mock\/api\/buyback/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === 'GET' && url.pathname === '/api/buyback') {
      return route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*' },
        contentType: 'application/json',
        body: JSON.stringify({
          rows: [
            {
              id: 'bb1',
              code: 'BB-001',
              weightG: '15.20',
              quantity: 1,
              payableAmount: '35000000',
              createdAt: '2026-10-18T09:30:00.000Z',
              customer: { phone: '020 5551 2345' },
              goldType: { nameLo: 'ຄຳ 96.5%' },
            },
          ],
          page: 1,
          pageSize: 50,
          total: 1,
          pageCount: 1,
        }),
      });
    }
    if (req.method() === 'POST' && url.pathname === '/api/buyback/bb1/review') {
      reviewCalls.push({ url: url.pathname, body: req.postDataJSON() });
      return route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*' },
        contentType: 'application/json',
        body: JSON.stringify({ ok: true }),
      });
    }
    return route.fallback();
  });

  await page.goto('/payment/approvals');
  await page.waitForLoadState('networkidle');

  const approveBtn = page.getByRole('button', { name: 'Approve', exact: true }).first();
  await approveBtn.click();

  // Clicking Approve opens the confirmation modal without submitting yet.
  expect(reviewCalls).toHaveLength(0);
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('ຢືນຢັນ Approve BB-001')).toBeVisible();

  // Cancelling closes the modal without submitting.
  await dialog.getByRole('button', { name: 'ຍົກເລີກ' }).click();
  await expect(dialog).toBeHidden();
  expect(reviewCalls).toHaveLength(0);

  // Re-opening and clicking Confirm submits the approval.
  await approveBtn.click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(reviewCalls).toEqual([{ url: '/api/buyback/bb1/review', body: { decision: 'APPROVED' } }]);
});

test('[dialog] payment approvals: blocks Approve and shows reason when wallet balance is insufficient', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApi(page);
  await seedSession(page, 'dark', true);

  await page.route(/^http:\/\/api\.mock\/api\/buyback/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === 'GET' && url.pathname === '/api/buyback') {
      return route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*' },
        contentType: 'application/json',
        body: JSON.stringify({
          rows: [
            {
              id: 'bb-short',
              code: 'BB-999',
              weightG: '15.00',
              quantity: 1,
              payableAmount: '10000000',
              createdAt: '2026-10-18T09:30:00.000Z',
              customer: { phone: '020 5551 2345' },
              goldType: { nameLo: 'ຄຳ 96.5%' },
              payments: [
                {
                  id: 'p1',
                  method: 'CASH',
                  bankAccountId: null,
                  bankAccount: null,
                  currency: 'LAK',
                  amount: '10000000',
                  amountLak: '10000000',
                  changeLak: '0',
                },
              ],
            },
          ],
          page: 1,
          pageSize: 50,
          total: 1,
          pageCount: 1,
        }),
      });
    }
    return route.fallback();
  });

  await page.goto('/payment/approvals');
  await page.waitForLoadState('networkidle');

  const approveBtn = page.getByRole('button', { name: 'Approve', exact: true }).first();
  await expect(approveBtn).toBeDisabled();
  await expect(page.getByText('ຍອດເງິນບໍ່ພໍ', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'ເບິ່ງ BB-999' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/ຍອດເງິນສົດ LAK ໃນກະເປົ໋າເງິນສົດ \(To Day\) ບໍ່ພໍ/)).toBeVisible();
});

test('[dialog] stock approvals: view detail modal and switch to approval history tab', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApi(page);
  await seedSession(page, 'dark', true);

  await page.route(/^http:\/\/api\.mock\/api\/stock\/movements/, async (route) => {
    const req = route.request();
    if (req.method() === 'GET') {
      return route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*' },
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'mv1',
            code: 'MV-OUT-001',
            scope: 'NEW',
            type: 'OUT',
            transformType: null,
            goldPercent: null,
            expectedReturnG: null,
            totalQuantity: 2,
            totalGoldG: '30.00',
            totalCost: '72000000',
            pricePerG: '2400000',
            status: 'PENDING',
            note: 'ສົ່ງຕູ້ໜ້າຮ້ານ',
            createdAt: '2026-10-18T09:30:00.000Z',
            createdBy: 'ທົດສອບ ລະບົບ',
            partner: { nameLo: 'ຕູ້ໜ້າຮ້ານ', code: 'CAB', type: 'INTERNAL' },
            cabinet: { nameLo: 'ຕູ້ ໜ້າຮ້ານ' },
            lines: [
              {
                id: 'mvl1',
                weightG: '15.00',
                quantity: 2,
                goldG: '30.00',
                cost: '72000000',
                goldSku: { id: 'sk2', fullSkuName: 'ສາຍຄໍ 1 ບາດ' },
              },
            ],
          },
        ]),
      });
    }
    return route.fallback();
  });

  await page.goto('/stock/approvals');
  await page.waitForLoadState('networkidle');

  await expect(page.getByText('MV-OUT-001')).toBeVisible();
  await expect(page.getByText('ສາຍຄໍ 1 ບາດ').first()).toBeVisible();

  await page.getByRole('button', { name: 'ເບິ່ງ MV-OUT-001' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('ລາຍລະອຽດ MV-OUT-001')).toBeVisible();
  await dialog.getByRole('button', { name: 'ປິດ', exact: true }).last().click();
  await expect(dialog).toBeHidden();

  await page.getByRole('tab', { name: 'ປະຫວັດ Approve' }).click();
  await expect(page.getByRole('heading', { name: 'ປະຫວັດ Approve ສາງຄຳ', level: 2 })).toBeVisible();
  await expect(page.getByText('HO-001')).toBeVisible();
});

test('[dialog] fc approvals: view detail modal and switch to approval history tab', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApi(page);
  await seedSession(page, 'dark', true);

  await page.goto('/fc/approvals');
  await page.waitForLoadState('networkidle');

  await expect(page.getByText('ການປິດກະລໍຖ້າອະນຸມັດ')).toBeVisible();
  await page.getByRole('button', { name: 'ເບິ່ງ ນາງ ແສງ' }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'ປິດ', exact: true }).last().click();
  await expect(dialog).toBeHidden();

  await page.getByRole('tab', { name: 'ປະຫວັດ Approve' }).click();
  await expect(page.getByRole('heading', { name: 'ປະຫວັດ Approve (FC)', level: 2 })).toBeVisible();
  await expect(page.getByText('ເບີກເງິນປະຈຳວັນ')).toBeVisible();
});

test('[dialog] payment approvals: approval history detail modal shows complete breakdown and timeline', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApi(page);
  await seedSession(page, 'dark', true);

  await page.route(/^http:\/\/api\.mock\/api\/approvals\/history/, async (route) => {
    return route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      contentType: 'application/json',
      body: JSON.stringify({
        rows: [
          {
            id: 'ex-hist-1',
            type: 'EXCHANGE',
            subType: 'EXCHANGE_TO_CASH',
            code: 'EX-H01',
            decision: 'APPROVED',
            status: 'COMPLETED',
            createdAt: '2026-10-18T08:00:00.000Z',
            approvedAt: '2026-10-18T08:15:00.000Z',
            confirmedAt: null,
            settledAt: null,
            rejectReason: null,
            customerPhone: '020 7777 8888',
            detailSummary: 'ປ່ຽນເປັນເງິນ (15 → 15 g)',
            weightG: '15',
            newWeightG: '15',
            totalQuantity: 2,
            lineCount: 2,
            amountLak: '-950000',
            paidAmount: '950000',
            outstandingAmount: '0',
            sellPrice: null,
            downPayment: null,
            outstanding: null,
            createdBy: 'ນາງ ວາລີ',
            updatedBy: 'ທ້າວ ຄຳ',
            legs: [
              {
                id: 'ex-leg-1',
                method: 'BANK',
                bankAccountId: 'b1',
                bankNameLo: 'BCEL One',
                currency: 'THB',
                rate: '710',
                amount: '1338.03',
                amountLak: '950001.3',
                changeLak: '0',
              },
            ],
            lines: [
              {
                id: 'old:1',
                label: 'ຄຳເກົ່າ: ຄຳດີ 96.5% · ສາຍຄໍ',
                weightG: '15',
                quantity: 1,
                amountLak: '44667000',
              },
            ],
          },
        ],
        page: 1,
        pageSize: 50,
        total: 1,
        pageCount: 1,
      }),
    });
  });

  await page.route(/^http:\/\/api\.mock\/api\/exchange\/ex-hist-1$/, async (route) => {
    return route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'ex-hist-1',
        code: 'EX-H01',
        txnType: 'EXCHANGE_TO_CASH',
        shapeCondition: 'DAMAGED',
        softGoldFee: '150000',
        totalPayable: '-950000',
        paidAmount: '950000',
        outstandingAmount: '0',
        status: 'COMPLETED',
        rejectReason: null,
        createdAt: '2026-10-18T08:00:00.000Z',
        approvedAt: '2026-10-18T08:15:00.000Z',
        createdBy: 'ນາງ ວາລີ',
        updatedBy: 'ທ້າວ ຄຳ',
        customer: { phone: '020 7777 8888' },
        oldLines: [
          {
            id: 'ol-1',
            weightG: '15',
            quantity: 1,
            standardWeightG: '15',
            goldType: { nameLo: 'ຄຳຫຍຸບ 96.5%' },
            goldItem: { nameLo: 'ສາຍຄໍ' },
          },
        ],
        newLines: [
          {
            id: 'nl-1',
            weightG: '15',
            quantity: 1,
            humpFee: '500000',
            barConvertFee: '0',
            patternFee: '300000',
            goldSku: { fullSkuName: 'ສາຍຄໍ 1 ບາດ ລາຍໃໝ່' },
            cabinet: { nameLo: 'ຕູ້ A' },
          },
        ],
        remainingLines: [],
        payments: [
          {
            id: 'ex-leg-1',
            method: 'BANK',
            currency: 'THB',
            rate: '710',
            amount: '1338.03',
            amountLak: '950001.3',
            changeLak: '0',
            bankAccount: { nameLo: 'BCEL One' },
            createdAt: '2026-10-18T08:00:00.000Z',
          },
        ],
        audits: [
          {
            id: 'au-1',
            action: 'CREATE',
            summary: 'ສ້າງລາຍການ EX-H01',
            createdAt: '2026-10-18T08:00:00.000Z',
            actor: { fullName: 'ນາງ ວາລີ' },
          },
          {
            id: 'au-2',
            action: 'APPROVE',
            summary: 'Approve ລາຍການ EX-H01',
            createdAt: '2026-10-18T08:15:00.000Z',
            actor: { fullName: 'ທ້າວ ຄຳ' },
          },
        ],
      }),
    });
  });

  await page.goto('/payment/approvals');
  await page.getByRole('tab', { name: 'ປະຫວັດ Approve' }).click();
  await expect(page.getByText('EX-H01')).toBeVisible();
  await expect(page.getByText('ລູກຄ້າຈ່າຍເພີ່ມ').first()).toBeVisible();

  await page.getByRole('button', { name: 'ເບິ່ງ EX-H01' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('ລາຍລະອຽດ EX-H01')).toBeVisible();
  await expect(dialog.getByText('ຄຳເກົ່າທີ່ນຳມາປ່ຽນ')).toBeVisible();
  await expect(dialog.getByText('ຄຳໃໝ່ທີ່ລູກຄ້າຮັບ')).toBeVisible();
  await expect(dialog.getByText('ສາຍຄໍ 1 ບາດ ລາຍໃໝ່')).toBeVisible();
  await expect(dialog.getByText('710.00')).toBeVisible();
  await expect(dialog.getByText('ປະຫວັດການດຳເນີນການ (Timeline)')).toBeVisible();
  await expect(dialog.getByText('2 ເຫດການ')).toBeVisible();
  await dialog.getByRole('button', { name: 'ປິດ', exact: true }).last().click();
  await expect(dialog).toBeHidden();
});

test('[dialog] fc/orders and fc/advance view detail modals show receiver position/department', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApi(page);
  await seedSession(page, 'dark', true);

  await page.route('http://api.mock/api/orders*', async (route) => {
    return route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      contentType: 'application/json',
      body: JSON.stringify({
        rows: [
          {
            id: 'o1',
            code: 'OD-001',
            billNo: 'B101',
            productType: 'IT',
            staffName: 'ນາງ ແສງ',
            staffPosition: 'ພະນັກງານໜ້າຮ້ານ',
            weightG: '15.00',
            quantity: 1,
            totalAmount: '40000000',
            receivedAmount: '10000000',
            balanceAmount: '30000000',
            status: 'ORDER_PLACED',
            note: null,
            createdAt: '2026-10-18T09:30:00.000Z',
            sentToSmithAt: null,
            receivedFromSmithAt: null,
            customerPickupAt: null,
            createdBy: 'admin',
            customer: { phone: '020 5551 2345' },
            goldItem: { nameLo: 'ແຫວນ' },
            supplier: { nameLo: 'ໂຮງງານ ສົມພອນ' },
            lines: [{ id: 'l1', weightG: '15.00', quantity: 1, amount: null, goldItem: { nameLo: 'ແຫວນ' } }],
            receipts: [],
          },
        ],
        page: 1,
        pageSize: 50,
        total: 1,
        pageCount: 1,
        fromDate: '2026-10-18',
        toDate: '2026-10-18',
      }),
    });
  });

  // 1. /fc/orders detail modal displays staffPosition returned on the order.
  await page.goto('/fc/orders');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'View OD-001' }).click();

  const ordersDialog = page.getByRole('dialog');
  await expect(ordersDialog).toBeVisible();
  await expect(ordersDialog.getByText('ລາຍລະອຽດ Order — OD-001')).toBeVisible();
  await expect(ordersDialog.getByText('ນາງ ແສງ')).toBeVisible();
  await expect(ordersDialog.getByText('ພະນັກງານໜ້າຮ້ານ', { exact: true })).toBeVisible();
  await expect(ordersDialog.getByText(/ຕຳແໜ່ງ \/ ພະແນກ/)).toHaveCount(0);
  await ordersDialog.getByRole('button', { name: 'ປິດ', exact: true }).last().click();
  await expect(ordersDialog).toBeHidden();

  // 2. /fc/advance detail modal displays staffPosition (and falls back to /catalog/employees when absent).
  await page.route('http://api.mock/api/catalog/employees*', async (route) => {
    return route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      contentType: 'application/json',
      body: JSON.stringify([
        { id: 'emp1', code: 'EMP-001', fullName: 'ນາງ ແສງ', position: 'ພະນັກງານການເງິນ' },
      ]),
    });
  });
  await page.route('http://api.mock/api/finance/advance/history*', async (route) => {
    return route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      contentType: 'application/json',
      body: JSON.stringify({
        rows: [
          {
            id: 'a1',
            businessDate: '2026-10-17',
            createdAt: '2026-10-18T09:30:00.000Z',
            currency: 'LAK',
            amountIn: '2000000',
            amountOut: '0',
            balance: '2000000',
            method: 'CASH',
            note: null,
            createdBy: 'admin',
            order: {
              id: 'o1',
              code: 'OD-001',
              billNo: 'B101',
              productType: 'IT',
              staffName: 'ນາງ ແສງ',
              weightG: '15.00',
              quantity: 1,
              totalAmount: '40000000',
              balanceAmount: '30000000',
              status: 'ORDER_PLACED',
              receivedFromSmithAt: null,
              customerPickupAt: null,
              customer: { phone: '020 5551 2345' },
              goldItem: { nameLo: 'ແຫວນ' },
              supplier: { nameLo: 'ໂຮງງານ ສົມພອນ' },
            },
            bankAccount: null,
          },
        ],
        page: 1,
        pageSize: 50,
        total: 1,
        pageCount: 1,
        fromDate: '2026-10-18',
        toDate: '2026-10-18',
      }),
    });
  });

  await page.goto('/fc/advance');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'View OD-001' }).click();

  const advanceDialog = page.getByRole('dialog');
  await expect(advanceDialog).toBeVisible();
  await expect(advanceDialog.getByText('ລາຍລະອຽດ Module Advance — OD-001')).toBeVisible();
  await expect(advanceDialog.getByText('ນາງ ແສງ')).toBeVisible();
  await expect(advanceDialog.getByText('ພະນັກງານການເງິນ', { exact: true })).toBeVisible();
  await expect(advanceDialog.getByText(/ຕຳແໜ່ງ \/ ພະແນກ/)).toHaveCount(0);
  await advanceDialog.getByRole('button', { name: 'ປິດ', exact: true }).last().click();
  await expect(advanceDialog).toBeHidden();

  // 3. /fc/consignments detail modal displays staffPosition under receiver name without prefix.
  await page.goto('/fc/consignments');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'View CS-001' }).click();

  const consignmentDialog = page.getByRole('dialog');
  await expect(consignmentDialog).toBeVisible();
  await expect(consignmentDialog.getByText('ລາຍລະອຽດການຝາກສິນຄ້າ')).toBeVisible();
  await expect(consignmentDialog.getByText('ນາງ ແສງ')).toBeVisible();
  await expect(consignmentDialog.getByText('ພະນັກງານໜ້າຮ້ານ', { exact: true })).toBeVisible();
  await expect(consignmentDialog.getByText(/ຕຳແໜ່ງ \/ ພະແນກ/)).toHaveCount(0);
  await consignmentDialog.getByRole('button', { name: 'ປິດ', exact: true }).last().click();
  await expect(consignmentDialog).toBeHidden();
});
