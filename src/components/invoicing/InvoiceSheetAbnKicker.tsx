import { Link } from 'react-router-dom';
import {
  companyHasPrintableAbn,
  INVOICE_ABN_NUDGE_COPY,
  INVOICE_ABN_SETTINGS_HREF,
  invoiceDocumentLabel,
} from '../../lib/invoiceLabel';

export function InvoiceSheetAbnKicker({ abn }: { abn?: string | null }) {
  const showNudge = !companyHasPrintableAbn(abn);
  return (
    <>
      <p className="hub-invoice-kicker">{invoiceDocumentLabel(abn, 'sheet')}</p>
      {showNudge ? (
        <p className="hub-invoice-abn-nudge">
          {INVOICE_ABN_NUDGE_COPY}{' '}
          <Link to={INVOICE_ABN_SETTINGS_HREF} className="hub-invoice-abn-nudge-link">Add ABN</Link>
        </p>
      ) : null}
    </>
  );
}
