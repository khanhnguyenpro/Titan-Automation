import type { BusinessRecord, SavedCustomer, SellerProfile } from '../types/business';

const CUSTOMERS_STORAGE_KEY = 'alu_saved_customers_v1';
const SELLER_STORAGE_KEY = 'alu_seller_profile_v3';

export const DEFAULT_USER_EMAIL = 'titanketoan@gmail.com';
export const DEFAULT_SELLER_LOGO = '/assets/aistudio/LOGO_TITAN_7e8f1592.png';

export const SAMPLE_TAX_CODES = [
  { code: '0100109106', label: 'Viettel' },
  { code: '0101243150', label: 'Tập đoàn FPT' },
  { code: '0300588569', label: 'Vinamilk' },
  { code: '0303217354', label: 'Thế Giới Di Động' },
];

export const DEFAULT_SELLER_PROFILE: SellerProfile = {
  companyName: 'Công ty TNHH Một Thành Viên Vật Liệu Titan',
  taxCode: '0312983281',
  address: '133/14/5 Bình Thành, Phường Bình Tân, Thành phố Hồ Chí Minh, Việt Nam',
  phone: '',
  email: 'titanketoan@gmail.com',
  bankName: '',
  bankAccount: '',
  bankOwner: 'Công ty TNHH Một Thành Viên Vật Liệu Titan',
  logoDataUrl: DEFAULT_SELLER_LOGO,
};

const SEED_CUSTOMERS: SavedCustomer[] = [
  {
    id: 'seed-1',
    rowNumber: 104,
    dateAdded: '10/12/2026',
    addedBy: 'kinhdoanh@dailyalu.vn',
    taxCode: '0100109106',
    companyName: 'TẬP ĐOÀN CÔNG NGHIỆP - VIỄN THÔNG QUÂN ĐỘI',
    address: 'Số 5, Phố Nguyễn Hữu An, Phường Cầu Giấy, TP Hà Nội',
    phone: '024 6255 6789',
    email: 'lienhe@viettel.com.vn',
    status: 'NNT đang hoạt động',
  },
  {
    id: 'seed-2',
    rowNumber: 103,
    dateAdded: '09/12/2026',
    addedBy: 'kinhdoanh@dailyalu.vn',
    taxCode: '0101243150',
    companyName: 'CÔNG TY CỔ PHẦN FPT',
    address: 'Số 10 phố Phạm Văn Bạch, Phường Dịch Vọng, Quận Cầu Giấy, TP Hà Nội',
    phone: '024 7300 7300',
    email: 'info@fpt.com',
    status: 'NNT đang hoạt động',
  },
  {
    id: 'seed-3',
    rowNumber: 102,
    dateAdded: '08/12/2026',
    addedBy: 'ketoan@dailyalu.vn',
    taxCode: '0300588569',
    companyName: 'CÔNG TY CỔ PHẦN SỮA VIỆT NAM',
    address: 'Số 10, đường Tân Trào, Phường Tân Phú, Quận 7, TP Hồ Chí Minh',
    phone: '028 5415 5555',
    email: 'vinamilk@vinamilk.com.vn',
    status: 'NNT đang hoạt động',
  },
  {
    id: 'seed-4',
    rowNumber: 101,
    dateAdded: '07/12/2026',
    addedBy: 'kinhdoanh@dailyalu.vn',
    taxCode: '0303217354',
    companyName: 'CÔNG TY CỔ PHẦN THẾ GIỚI DI ĐỘNG',
    address: '128 Trần Quang Khải, Phường Tân Định, Quận 1, TP Hồ Chí Minh',
    phone: '028 3812 5960',
    email: 'cskh@thegioididong.com',
    status: 'NNT đang hoạt động',
  },
];

interface VietQrBusinessResponse {
  code?: string;
  desc?: string;
  data?: {
    id?: string;
    name?: string;
    internationalName?: string | null;
    shortName?: string | null;
    address?: string;
    status?: string;
  } | null;
}

export async function lookupBusinessByTaxCode(taxCode: string): Promise<{
  ok: boolean;
  record?: BusinessRecord;
  error?: string;
}> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 9000);

  try {
    const response = await fetch(
      `https://api.vietqr.io/v2/business/${encodeURIComponent(taxCode)}`,
      { signal: controller.signal }
    );
    window.clearTimeout(timer);

    if (!response.ok) {
      return {
        ok: false,
        error: `Máy chủ VietQR phản hồi mã ${response.status}. Bạn có thể nhập thủ công bên dưới.`,
      };
    }

    const payload = (await response.json()) as VietQrBusinessResponse;
    if (payload.code !== '00' || !payload.data || !payload.data.name) {
      return {
        ok: false,
        error:
          payload.desc && payload.desc !== 'Success - Thành công'
            ? `Không tìm thấy doanh nghiệp với MST ${taxCode} (${payload.desc}).`
            : `Không tìm thấy thông tin tự động cho mã số thuế ${taxCode}. Bạn có thể nhập tay để lưu vào danh sách.`,
      };
    }

    return {
      ok: true,
      record: {
        taxCode: payload.data.id || taxCode,
        companyName: payload.data.name.trim(),
        internationalName: payload.data.internationalName || undefined,
        shortName: payload.data.shortName || undefined,
        address: (payload.data.address || '').trim(),
        phone: '',
        email: '',
        status: payload.data.status || 'NNT đang hoạt động',
        source: 'VietQR',
      },
    };
  } catch (err) {
    window.clearTimeout(timer);
    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        ok: false,
        error: 'Kết nối VietQR quá thời gian phản hồi. Bạn có thể thử lại hoặc nhập thủ công.',
      };
    }
    return {
      ok: false,
      error: 'Không kết nối được nguồn tra cứu VietQR. Bạn có thể nhập thông tin thủ công bên dưới.',
    };
  }
}

export function loadSavedCustomers(): SavedCustomer[] {
  try {
    const raw = window.localStorage.getItem(CUSTOMERS_STORAGE_KEY);
    if (!raw) {
      window.localStorage.setItem(CUSTOMERS_STORAGE_KEY, JSON.stringify(SEED_CUSTOMERS));
      return SEED_CUSTOMERS;
    }
    const parsed = JSON.parse(raw) as SavedCustomer[];
    return Array.isArray(parsed) ? parsed : SEED_CUSTOMERS;
  } catch {
    return SEED_CUSTOMERS;
  }
}

export function saveCustomersToStorage(customers: SavedCustomer[]): boolean {
  try {
    window.localStorage.setItem(CUSTOMERS_STORAGE_KEY, JSON.stringify(customers));
    return true;
  } catch {
    return false;
  }
}

export function loadSellerProfile(): SellerProfile {
  try {
    const raw = window.localStorage.getItem(SELLER_STORAGE_KEY);
    if (!raw) return DEFAULT_SELLER_PROFILE;
    const parsed = JSON.parse(raw) as Partial<SellerProfile>;
    return { ...DEFAULT_SELLER_PROFILE, ...parsed };
  } catch {
    return DEFAULT_SELLER_PROFILE;
  }
}

export function saveSellerProfile(profile: SellerProfile): boolean {
  try {
    window.localStorage.setItem(SELLER_STORAGE_KEY, JSON.stringify(profile));
    return true;
  } catch {
    return false;
  }
}

const QUOTE_DAILY_SEQ_KEY = 'alu_quote_daily_seq_v1';

function readDailySeqMap(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(QUOTE_DAILY_SEQ_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, number>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getDailyQuoteSequence(yymmdd: string): number {
  const map = readDailySeqMap();
  const num = map[yymmdd];
  return Number.isFinite(num) && num > 0 ? num : 1;
}

export function incrementDailyQuoteSequence(yymmdd: string): number {
  const map = readDailySeqMap();
  const next = (Number.isFinite(map[yymmdd]) && map[yymmdd] > 0 ? map[yymmdd] : 1) + 1;
  try {
    window.localStorage.setItem(
      QUOTE_DAILY_SEQ_KEY,
      JSON.stringify({ ...map, [yymmdd]: next })
    );
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

const GOOGLE_SHEET_URL_KEY = 'alu_google_sheet_url_v1';

export function loadGoogleSheetUrl(): string {
  try {
    return window.localStorage.getItem(GOOGLE_SHEET_URL_KEY) || '';
  } catch {
    return '';
  }
}

export function saveGoogleSheetUrl(url: string): boolean {
  try {
    if (!url.trim()) {
      window.localStorage.removeItem(GOOGLE_SHEET_URL_KEY);
    } else {
      window.localStorage.setItem(GOOGLE_SHEET_URL_KEY, url.trim());
    }
    return true;
  } catch {
    return false;
  }
}

const GOOGLE_SHEET_TAB_KEY = 'alu_google_sheet_tab_v1';

export function loadGoogleSheetTab(): string {
  try {
    return window.localStorage.getItem(GOOGLE_SHEET_TAB_KEY) || '';
  } catch {
    return '';
  }
}

export function saveGoogleSheetTab(tabTitle: string): boolean {
  try {
    if (!tabTitle.trim()) {
      window.localStorage.removeItem(GOOGLE_SHEET_TAB_KEY);
    } else {
      window.localStorage.setItem(GOOGLE_SHEET_TAB_KEY, tabTitle.trim());
    }
    return true;
  } catch {
    return false;
  }
}

