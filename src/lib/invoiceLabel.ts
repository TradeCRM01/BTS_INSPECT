/** ATO tax invoices need a supplier ABN. 11 digits after spaces/hyphens is valid-looking. */
export function companyHasPrintableAbn(abn: string | null | undefined): boolean {
  if (typeof abn !== 'string') return false;
  const digits = abn.replace(/[\s-]/g, '');
  return /^\d{11}$/.test(digits);
}

export type InvoiceLabelForm = 'sheet' | 'pdf';

/** Sheet kicker is sentence case; PDF title is full caps. */
export function invoiceDocumentLabel(
  abn: string | null | undefined,
  form: InvoiceLabelForm,
): string {
  const tax = companyHasPrintableAbn(abn);
  if (form === 'pdf') return tax ? 'TAX INVOICE' : 'INVOICE';
  return tax ? 'Tax invoice' : 'Invoice';
}

export const INVOICE_ABN_SETTINGS_HREF = '/settings/company#company-abn';

export const INVOICE_ABN_NUDGE_COPY = 'Add your ABN so this prints as a tax invoice';
