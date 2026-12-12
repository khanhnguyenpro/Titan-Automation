export type LookupSource = 'VietQR' | 'Nhập tay' | 'Google Sheet';

export interface BusinessRecord {
  taxCode: string;
  companyName: string;
  internationalName?: string;
  shortName?: string;
  address: string;
  phone: string;
  email: string;
  status: string;
  source: LookupSource;
}

export interface SavedCustomer {
  id: string;
  rowNumber: number;
  dateAdded: string;
  addedBy: string;
  taxCode: string;
  companyName: string;
  address: string;
  phone: string;
  email: string;
  status?: string;
}

export interface SellerProfile {
  companyName: string;
  taxCode: string;
  address: string;
  phone: string;
  email: string;
  bankName: string;
  bankAccount: string;
  bankOwner: string;
  logoDataUrl: string;
}

export interface QuotationItem {
  id: string;
  name: string;
  unit: string;
  quantity: number;
  unitPrice: number;
}

export interface QuotationDraft {
  quoteNumber: string;
  quoteDate: string;
  validDays: number;
  vatRate: 0 | 8 | 10;
  notes: string;
  customerId: string | null;
  customerName: string;
  customerTaxCode: string;
  customerAddress: string;
  customerPhone: string;
  customerEmail: string;
  items: QuotationItem[];
}
