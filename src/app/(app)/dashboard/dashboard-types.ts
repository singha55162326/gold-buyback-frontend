export type CurrencyCode = 'LAK' | 'THB' | 'USD';

export type CurrencyAmounts = Record<CurrencyCode, string>;

export interface PriceLine {
  tierCode: string;
  labelLo: string;
  category: 'JEWELRY' | 'BAR';
  sellPrice: string;
  buybackPrice: string;
}

export interface PriceBoard {
  price1Baht: string;
  effectiveAt: string;
  lines: PriceLine[];
}

export interface Rates {
  thbSellRate: string;
  usdSellRate: string;
  thbBuybackRate: string;
  usdBuybackRate: string;
}

export interface Wac {
  totalWeightG: string;
  totalCost: string;
  pricePerG: string;
  pricePerBaht: string;
}

export interface DashboardCounterSummary {
  buyback: {
    totalPayableLak: string;
    bahtGold: string;
    pricePerBahtLak: string;
    billCount: number;
    totalOldWeightG: string;
  };
  exchange: {
    totalPayableLak: string;
    bahtGold: string;
    pricePerBahtLak: string;
    billCount: number;
    totalOldWeightG: string;
    totalNewWeightG: string;
  };
  credit: {
    totalDownPaymentLak: string;
    bahtGold: string;
    billCount: number;
    totalWeightG: string;
  };
}

export interface DashboardGoldSummary {
  stockNewG: string;
  stockNewBaht: string;
  stockOldG: string;
  stockOldBaht: string;
  apGold: { netG: string; baht: string };
  arGold: { netG: string; baht: string };
}

export interface DashboardFinanceSummary {
  totalCash: CurrencyAmounts;
  totalBank: CurrencyAmounts;
  bankCount: number;
  totalCashAndBank: CurrencyAmounts;
  income: CurrencyAmounts;
  expense: CurrencyAmounts;
  incomeCount: number;
  expenseCount: number;
  apCash: CurrencyAmounts;
  arCash: CurrencyAmounts;
  orders: { totalWeightG: string; billCount: number };
  advance: CurrencyAmounts;
  consignments: { totalWeightG: string; billCount: number };
  cohCash: CurrencyAmounts;
  cohGold: { weightG: string; baht: string };
  wealth: {
    broughtForwardG: string;
    currentG: string;
    differenceG: string;
  };
}

export interface DashboardSummaryResponse {
  asOf: string;
  isToday: boolean;
  counter: DashboardCounterSummary | null;
  gold: DashboardGoldSummary | null;
  finance: DashboardFinanceSummary | null;
}
