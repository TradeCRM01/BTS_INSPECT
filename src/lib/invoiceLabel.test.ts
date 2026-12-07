import { describe, expect, it } from 'vitest';
import { companyHasPrintableAbn, invoiceDocumentLabel } from './invoiceLabel';

describe('invoiceDocumentLabel', () => {
  it('treats missing, blank, and short ABNs as not printable', () => {
    expect(companyHasPrintableAbn(null)).toBe(false);
    expect(companyHasPrintableAbn(undefined)).toBe(false);
    expect(companyHasPrintableAbn('')).toBe(false);
    expect(companyHasPrintableAbn('   ')).toBe(false);
    expect(companyHasPrintableAbn('1234567890')).toBe(false);
    expect(invoiceDocumentLabel(null, 'sheet')).toBe('Invoice');
    expect(invoiceDocumentLabel('', 'pdf')).toBe('INVOICE');
    expect(invoiceDocumentLabel('1234567890', 'sheet')).toBe('Invoice');
    expect(invoiceDocumentLabel('1234567890', 'pdf')).toBe('INVOICE');
  });

  it('accepts 11 digits with or without spaces', () => {
    expect(companyHasPrintableAbn('12345678901')).toBe(true);
    expect(companyHasPrintableAbn('12 345 678 901')).toBe(true);
    expect(invoiceDocumentLabel('12345678901', 'sheet')).toBe('Tax invoice');
    expect(invoiceDocumentLabel('12 345 678 901', 'pdf')).toBe('TAX INVOICE');
  });

  it('strips hyphens the same way company settings saves them', () => {
    expect(companyHasPrintableAbn('12-345-678-901')).toBe(true);
    expect(companyHasPrintableAbn('12-345-678-90')).toBe(false);
    expect(invoiceDocumentLabel('12-345-678-901', 'sheet')).toBe('Tax invoice');
    expect(invoiceDocumentLabel('12-345-678-901', 'pdf')).toBe('TAX INVOICE');
  });
});
