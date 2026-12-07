import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { AuthShell } from '../components/auth/AuthShell';
import { CompanyTradePicker } from '../components/company/CompanyTradePicker';
import { COMPANY_TRADE_DEFAULT, SAMPLE_BUSINESS_NAME, type PersistableCompanyTrade } from '../lib/companyTrades';
import { BRAND_NAME } from '../lib/brand';

function SignupTradeHarness() {
  const [trades, setTrades] = useState<PersistableCompanyTrade[]>([COMPANY_TRADE_DEFAULT]);
  return (
    <AuthShell
      seoKey="signup"
      title={`Create your ${BRAND_NAME} workspace`}
      lede={`Your business gets its own ${BRAND_NAME} workspace.`}
    >
      <form className="space-y-4">
        <div>
          <label className="form-label">Company / business name</label>
          <input className="form-input" placeholder={SAMPLE_BUSINESS_NAME} readOnly />
        </div>
        <div>
          <label className="form-label">What trades do you do?</label>
          <p className="text-xs text-muted">Pick one or more. First pick is the primary trade.</p>
          <CompanyTradePicker
            trades={trades}
            dataAttr="data-signup-trade"
            onToggle={key => setTrades(prev => (prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]))}
          />
        </div>
      </form>
    </AuthShell>
  );
}

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('all-trades signup harness missing #root');

createRoot(rootEl).render(
  <MemoryRouter initialEntries={['/signup']}>
    <SignupTradeHarness />
  </MemoryRouter>,
);
