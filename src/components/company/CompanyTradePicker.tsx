import {
  COMPANY_TRADE_PICKER_OPTIONS,
  type PersistableCompanyTrade,
} from '../../lib/companyTrades';

export function CompanyTradePicker(props: {
  trades: readonly PersistableCompanyTrade[];
  onToggle: (key: PersistableCompanyTrade) => void;
  dataAttr: 'data-signup-trade' | 'data-company-trade';
}) {
  return (
    <div
      role="group"
      aria-label="Trades"
      className="flex flex-wrap gap-2 mt-2 max-w-full"
      data-trade-picker="1"
    >
      {COMPANY_TRADE_PICKER_OPTIONS.map(option => {
        const pressed = props.trades.includes(option.value);
        return (
          <button
            key={option.value}
            type="button"
            {...{ [props.dataAttr]: option.value }}
            aria-pressed={pressed}
            onClick={() => props.onToggle(option.value)}
            className={`min-h-[44px] max-w-full px-3 rounded-md border text-sm [overflow-wrap:anywhere] ${
              pressed ? 'border-accent bg-accent/10 text-navy' : 'border-navy/20 text-navy'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
