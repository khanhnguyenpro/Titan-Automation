import type { SavedCustomer } from '../types/business';

const DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
const SCALES = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ', 'triệu tỷ'];

function readThreeDigits(num: number, showLeadingZeroHundred: boolean): string {
  const hundreds = Math.floor(num / 100);
  const tens = Math.floor((num % 100) / 10);
  const ones = num % 10;
  const parts: string[] = [];

  if (hundreds > 0 || showLeadingZeroHundred) {
    parts.push(`${DIGITS[hundreds]} trăm`);
  }

  if (tens === 0) {
    if (ones > 0 && (hundreds > 0 || showLeadingZeroHundred)) {
      parts.push('linh');
      parts.push(DIGITS[ones]);
    } else if (ones > 0) {
      parts.push(DIGITS[ones]);
    }
  } else if (tens === 1) {
    parts.push('mười');
    if (ones === 5) {
      parts.push('lăm');
    } else if (ones > 0) {
      parts.push(DIGITS[ones]);
    }
  } else {
    parts.push(`${DIGITS[tens]} mươi`);
    if (ones === 1) {
      parts.push('mốt');
    } else if (ones === 4) {
      parts.push('tư');
    } else if (ones === 5) {
      parts.push('lăm');
    } else if (ones > 0) {
      parts.push(DIGITS[ones]);
    }
  }

  return parts.join(' ');
}

export function readVietnameseMoney(amount: number): string {
  const rounded = Math.round(amount);
  if (!Number.isFinite(rounded) || rounded < 0) {
    return 'Số tiền không hợp lệ.';
  }
  if (rounded === 0) {
    return 'Không đồng chẵn.';
  }
  if (rounded >= 1e18) {
    return 'Số tiền vượt giới hạn đọc bằng chữ.';
  }

  const groups: number[] = [];
  let remaining = rounded;
  while (remaining > 0) {
    groups.push(remaining % 1000);
    remaining = Math.floor(remaining / 1000);
  }

  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const groupValue = groups[i];
    if (groupValue === 0) continue;
    const isTopGroup = i === groups.length - 1;
    const groupWords = readThreeDigits(groupValue, !isTopGroup);
    const scale = SCALES[i] ? ` ${SCALES[i]}` : '';
    parts.push(`${groupWords}${scale}`);
  }

  const sentence = parts.join(' ').trim();
  return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)} đồng chẵn.`;
}

export function formatVnd(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return new Intl.NumberFormat('vi-VN').format(Math.round(value));
}

export function formatTodayVi(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function formatIsoToday(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  return `${yyyy}-${mm}-${dd}`;
}

export function formatIsoToYyMmDd(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (match) {
    return `${match[1].slice(2)}${match[2]}${match[3]}`;
  }
  const now = new Date();
  const yy = String(now.getFullYear()).slice(2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yy}${mm}${dd}`;
}

const LEGAL_PREFIXES = [
  'CONG TY TNHH MOT THANH VIEN',
  'CONG TY TNHH MTV',
  'CONG TY TRACH NHIEM HUU HAN MOT THANH VIEN',
  'CONG TY TRACH NHIEM HUU HAN',
  'CONG TY TNHH',
  'CONG TY CO PHAN',
  'CONG TY CP',
  'CONG TY',
  'DOANH NGHIEP TU NHAN',
  'TAP DOAN',
  'HO KINH DOANH',
  'DNTN',
];

export function formatCustomerSlugForQuote(customerName: string): string {
  const normalized = customerName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'D')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!normalized) return 'KHACHHANG';

  let stripped = normalized;
  for (const prefix of LEGAL_PREFIXES) {
    if (stripped.startsWith(`${prefix} `)) {
      const rest = stripped.slice(prefix.length).trim();
      if (rest.length > 0) {
        stripped = rest;
        break;
      }
    }
  }

  const compact = stripped.replace(/\s+/g, '');
  return compact || 'KHACHHANG';
}

export function buildQuotationCode(customerName: string, isoDate: string, seq: number): string {
  const prefix = formatCustomerSlugForQuote(customerName);
  const yymmdd = formatIsoToYyMmDd(isoDate);
  const seqStr = String(Math.max(1, seq)).padStart(2, '0');
  return `${prefix}-${yymmdd}-${seqStr}`;
}

export function normalizeTaxCodeInput(raw: string): string {
  return raw.trim().replace(/\s+/g, '');
}

export function isValidVietnameseTaxCode(taxCode: string): boolean {
  return /^\d{10}(-\d{3})?$/.test(taxCode);
}

export function isSameTaxCode(a: string, b: string): boolean {
  const cleanA = normalizeTaxCodeInput(a);
  const cleanB = normalizeTaxCodeInput(b);
  if (!cleanA || !cleanB) return false;
  if (cleanA === cleanB) return true;
  if (/^\d{9,10}$/.test(cleanA) && /^\d{9,10}$/.test(cleanB)) {
    return cleanA.replace(/^0+/, '') === cleanB.replace(/^0+/, '');
  }
  return false;
}

export function buildSpreadsheetRow(params: {
  dateAdded: string;
  addedBy: string;
  taxCode: string;
  companyName: string;
  address: string;
  phone: string;
  email: string;
}): string {
  const fields = [
    params.dateAdded,
    params.addedBy,
    params.taxCode,
    params.companyName,
    params.address,
    params.phone,
    params.email,
  ];
  return fields.map((v) => (v ?? '').replace(/[\t\r\n]+/g, ' ').trim()).join('\t');
}

function escapeCsvCell(value: string): string {
  const clean = (value ?? '').replace(/\r?\n/g, ' ').trim();
  if (/[",]/.test(clean)) {
    return `"${clean.replace(/"/g, '""')}"`;
  }
  return clean;
}

export function downloadCustomersCsv(customers: SavedCustomer[]): void {
  const headers = [
    'Dòng',
    'Ngày thêm',
    'Người thêm',
    'Mã số thuế',
    'Tên công ty',
    'Địa chỉ công ty',
    'Số điện thoại',
    'Email',
  ];
  const rows = customers.map((c) =>
    [
      String(c.rowNumber),
      c.dateAdded,
      c.addedBy,
      c.taxCode,
      c.companyName,
      c.address,
      c.phone,
      c.email,
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  const csvContent = `\uFEFF${[headers.join(','), ...rows].join('\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `danh-sach-khach-hang-${formatIsoToday()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
