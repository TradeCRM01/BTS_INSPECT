import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  COMPANY_TRADE_DEFAULT,
  COMPANY_TRADE_OPTIONS,
  COMPANY_TRADE_PICKER_OPTIONS,
  DB_COMPANY_TRADES,
  LANDING_TRADE_LABELS,
  SAMPLE_BUSINESS_NAME,
} from './companyTrades';
import {
  INSPECTION_TEMPLATE_PACKS,
  orderInspectionTemplates,
  orderedInspectionTemplatePacks,
} from './inspectionTemplatePacks';

const root = process.cwd();

function src(rel: string) {
  return readFileSync(join(root, rel), 'utf8');
}

describe('company trade list single source', () => {
  it('keeps picker values inside the DB CHECK list', () => {
    expect(COMPANY_TRADE_PICKER_OPTIONS.map(o => o.value)).toEqual([...DB_COMPANY_TRADES]);
    expect(COMPANY_TRADE_PICKER_OPTIONS.every(o => o.persistable)).toBe(true);
    expect(LANDING_TRADE_LABELS).toEqual([
      'Plumbing',
      'Electrical',
      'HVAC / Air conditioning',
      'Carpentry',
      'Painting',
      'Landscaping',
      'Building',
      'Tiling',
      'Roofing',
      'Handyman',
      'Cleaning',
    ]);
    expect(LANDING_TRADE_LABELS).not.toContain('Other/General');
    expect(COMPANY_TRADE_OPTIONS.find(o => o.value === 'general')?.label).toBe('Other/General');
  });

  it('renders the shared picker on signup and settings', () => {
    const signup = src('src/pages/SignupPage.tsx');
    const settings = src('src/pages/CompanySettingsPage.tsx');
    const landing = src('src/pages/MarketingPage.tsx');
    const picker = src('src/components/company/CompanyTradePicker.tsx');
    expect(signup).toContain('CompanyTradePicker');
    expect(settings).toContain('CompanyTradePicker');
    expect(landing).toContain('LANDING_TRADE_LABELS');
    expect(landing).not.toContain('Trade pickers and the public list share one source');
    expect(picker).toContain('COMPANY_TRADE_PICKER_OPTIONS');
  });

  it('defaults new companies to general, never electrical', () => {
    expect(COMPANY_TRADE_DEFAULT).toBe('general');
    expect(COMPANY_TRADE_DEFAULT).not.toBe('electrical');
    expect(src('src/pages/SignupPage.tsx')).toContain('useState<PersistableCompanyTrade[]>([])');
    expect(src('src/pages/SignupPage.tsx')).not.toContain('[COMPANY_TRADE_DEFAULT]');
    expect(src('supabase/functions/signup-user/index.ts')).toContain('const DEFAULT_TRADE = "general"');
    expect(src('supabase/functions/signup-user/index.ts')).toContain('picked.length > 0 ? picked : [DEFAULT_TRADE]');
  });
});

describe('all-trades copy guards', () => {
  it('fails if a sample business name is electrical-only', () => {
    expect(SAMPLE_BUSINESS_NAME).not.toMatch(/Sparky/i);
    expect(SAMPLE_BUSINESS_NAME).not.toMatch(/Acme Electrical/i);
  });

  it('fails if Acme Electrical or a new-company electrical default reappears', () => {
    const clients = src('src/pages/ClientsPage.tsx');
    const signup = src('src/pages/SignupPage.tsx');
    const trades = src('src/lib/companyTrades.ts');
    const edge = src('supabase/functions/signup-user/index.ts');
    expect(clients).not.toContain('Acme Electrical');
    expect(signup).not.toContain('Acme Electrical');
    expect(SAMPLE_BUSINESS_NAME).not.toMatch(/Electrical/i);
    expect(trades).toMatch(/COMPANY_TRADE_DEFAULT: PersistableCompanyTrade = 'general'/);
    expect(trades).not.toMatch(/COMPANY_TRADE_DEFAULT[^=]*= 'electrical'/);
    expect(edge).not.toMatch(/DEFAULT_TRADE = "electrical"/);
    expect(signup).not.toMatch(/useState<PersistableCompanyTrade\[\]>\(\['electrical'\]\)/);
    expect(signup).not.toMatch(/useState<PersistableCompanyTrade\[\]>\(\[COMPANY_TRADE_DEFAULT\]\)/);
  });
});

describe('inspection type order', () => {
  it('leads with a generic/site pack unless the company trade is electrical', () => {
    const general = orderedInspectionTemplatePacks(INSPECTION_TEMPLATE_PACKS, 'general');
    const plumbing = orderedInspectionTemplatePacks(INSPECTION_TEMPLATE_PACKS, 'plumbing');
    const electrical = orderedInspectionTemplatePacks(INSPECTION_TEMPLATE_PACKS, 'electrical');
    expect(general[0]?.id).toBe('service_checklist');
    expect(plumbing[0]?.suggestedRenderer).toBe('generic_inspection');
    expect(electrical[0]?.suggestedRenderer).toBe('electrical_3000');
    expect(electrical.some(p => p.id === 'electrical_verification')).toBe(true);

    const rows = [
      { id: 'e', report_renderer: 'electrical_3000' },
      { id: 'g', report_renderer: 'generic_inspection' },
    ];
    expect(orderInspectionTemplates(rows, 'carpentry').map(r => r.id)).toEqual(['g', 'e']);
    expect(orderInspectionTemplates(rows, 'electrical').map(r => r.id)).toEqual(['e', 'g']);
  });
});
