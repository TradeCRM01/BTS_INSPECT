import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { CompanyTradePicker } from '../components/company/CompanyTradePicker';
import { COMPANY_TRADE_DEFAULT, type PersistableCompanyTrade } from '../lib/companyTrades';

function SettingsTradeHarness() {
  const [trades, setTrades] = useState<PersistableCompanyTrade[]>([COMPANY_TRADE_DEFAULT]);
  return (
    <div className="hub-marketing" style={{ padding: 16 }}>
      <h1>Company trades</h1>
      <CompanyTradePicker
        trades={trades}
        dataAttr="data-company-trade"
        onToggle={key => setTrades(prev => (prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]))}
      />
    </div>
  );
}

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('all-trades settings harness missing #root');

createRoot(rootEl).render(<SettingsTradeHarness />);
