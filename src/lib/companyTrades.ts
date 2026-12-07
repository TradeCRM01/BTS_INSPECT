/**
 * Single source for company trade labels.
 *
 * Persistable values must match companies_trades_known:
 * plumbing, electrical, hvac, carpentry, general.
 * Extra labels are landing copy only until an owner ships a CHECK migration.
 */
export const COMPANY_TRADE_OPTIONS = [
  { value: 'plumbing', label: 'Plumbing', persistable: true },
  { value: 'electrical', label: 'Electrical', persistable: true },
  { value: 'hvac', label: 'HVAC / Air conditioning', persistable: true },
  { value: 'carpentry', label: 'Carpentry', persistable: true },
  { value: 'painting', label: 'Painting', persistable: false },
  { value: 'landscaping', label: 'Landscaping', persistable: false },
  { value: 'building', label: 'Building', persistable: false },
  { value: 'tiling', label: 'Tiling', persistable: false },
  { value: 'roofing', label: 'Roofing', persistable: false },
  { value: 'handyman', label: 'Handyman', persistable: false },
  { value: 'cleaning', label: 'Cleaning', persistable: false },
  { value: 'general', label: 'Other/General', persistable: true },
] as const;

export type CompanyTradeOption = (typeof COMPANY_TRADE_OPTIONS)[number];
export type PersistableCompanyTrade = Extract<CompanyTradeOption, { persistable: true }>['value'];

export const COMPANY_TRADE_PICKER_OPTIONS = COMPANY_TRADE_OPTIONS.filter(
  (option): option is Extract<CompanyTradeOption, { persistable: true }> => option.persistable,
);

export const COMPANY_TRADE_DEFAULT: PersistableCompanyTrade = 'general';

export const LANDING_TRADE_LABELS: readonly string[] = COMPANY_TRADE_OPTIONS
  .filter(option => option.value !== 'general')
  .map(option => option.label);

export const SAMPLE_BUSINESS_NAME = 'e.g. Acme Trade Services';

export const DB_COMPANY_TRADES = ['plumbing', 'electrical', 'hvac', 'carpentry', 'general'] as const;
