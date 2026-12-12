import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileDown,
  ImagePlus,
  Info,
  Loader2,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
  DEFAULT_SELLER_LOGO,
  getDailyQuoteSequence,
} from '../services/taxLookup';
import type {
  QuotationDraft,
  QuotationItem,
  SavedCustomer,
  SellerProfile,
} from '../types/business';
import {
  buildQuotationCode,
  formatIsoToYyMmDd,
  formatVnd,
  readVietnameseMoney,
} from '../utils/vietnameseMoney';

interface QuotationTabProps {
  customers: SavedCustomer[];
  seller: SellerProfile;
  onUpdateSeller: (next: SellerProfile) => void;
  draft: QuotationDraft;
  onUpdateDraft: (updater: (prev: QuotationDraft) => QuotationDraft) => void;
  printSheetRef: React.RefObject<HTMLElement | null>;
  isExportingPdf: boolean;
  pdfStatus: { kind: 'success' | 'error' | 'info'; text: string } | null;
  onExportPdf: () => void;
  onPrintPage: () => void;
  onNewQuoteNumber: () => void;
}

async function resizeImageToDataUrl(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Không đọc được tệp ảnh.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Định dạng ảnh không hợp lệ.'));
    image.src = dataUrl;
  });

  const maxDim = 360;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL('image/png', 0.9);
}

function formatViDateFromIso(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function QuotationTab({
  customers,
  seller,
  onUpdateSeller,
  draft,
  onUpdateDraft,
  printSheetRef,
  isExportingPdf,
  pdfStatus,
  onExportPdf,
  onPrintPage,
  onNewQuoteNumber,
}: QuotationTabProps) {
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [sellerOpen, setSellerOpen] = useState(false);
  const [isProcessingLogo, setIsProcessingLogo] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);

  const [customerQuery, setCustomerQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [isManualQuoteCode, setIsManualQuoteCode] = useState(false);

  const matchingCustomers = useMemo(() => {
    const q = customerQuery.trim().toLowerCase();
    if (!q) return customers.slice(0, 8);
    return customers.filter(
      (c) =>
        c.taxCode.toLowerCase().includes(q) ||
        c.companyName.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q)
    );
  }, [customers, customerQuery]);

  const totals = useMemo(() => {
    const subtotal = draft.items.reduce(
      (sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0),
      0
    );
    const vatAmount = Math.round((subtotal * draft.vatRate) / 100);
    const grandTotal = subtotal + vatAmount;
    return {
      subtotal,
      vatAmount,
      grandTotal,
      amountInWords: readVietnameseMoney(grandTotal),
    };
  }, [draft.items, draft.vatRate]);

  function updateSellerField<K extends keyof SellerProfile>(key: K, value: SellerProfile[K]) {
    onUpdateSeller({ ...seller, [key]: value });
  }

  async function handleLogoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoError(null);

    if (file.size > 10 * 1024 * 1024) {
      setLogoError('Ảnh logo vượt quá 10 MB. Vui lòng chọn ảnh nhỏ hơn.');
      return;
    }

    setIsProcessingLogo(true);
    try {
      const resized = await resizeImageToDataUrl(file);
      updateSellerField('logoDataUrl', resized);
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'Không xử lý được ảnh logo.');
    } finally {
      setIsProcessingLogo(false);
      if (logoInputRef.current) logoInputRef.current.value = '';
    }
  }

  function selectCustomer(c: SavedCustomer) {
    setIsManualQuoteCode(false);
    onUpdateDraft((prev) => {
      const seq = getDailyQuoteSequence(formatIsoToYyMmDd(prev.quoteDate));
      return {
        ...prev,
        quoteNumber: buildQuotationCode(c.companyName, prev.quoteDate, seq),
        customerId: c.id,
        customerName: c.companyName,
        customerTaxCode: c.taxCode,
        customerAddress: c.address,
        customerPhone: c.phone,
        customerEmail: c.email,
      };
    });
    setCustomerQuery('');
    setDropdownOpen(false);
  }

  function updateItem(id: string, patch: Partial<QuotationItem>) {
    onUpdateDraft((prev) => ({
      ...prev,
      items: prev.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }));
  }

  function addItem() {
    onUpdateDraft((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: '',
          unit: 'Tấm',
          quantity: 1,
          unitPrice: 0,
        },
      ],
    }));
  }

  function removeItem(id: string) {
    onUpdateDraft((prev) => ({
      ...prev,
      items: prev.items.length > 1 ? prev.items.filter((it) => it.id !== id) : prev.items,
    }));
  }

  return (
    <div className="mx-auto max-w-screen-2xl px-4 pb-16 sm:px-7">
      <div className="no-print border-b border-[#DCE6EA] py-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-wide text-[#0F8C7D]">Lập báo giá nhanh</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#16232E] sm:text-3xl">
              Báo giá doanh nghiệp
            </h1>
            <p className="mt-1.5 text-sm text-[#556877]">
              Chọn khách hàng từ danh sách đã tra cứu, nhập hạng mục và xuất bản in A4 / PDF trực tiếp.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setIsManualQuoteCode(false);
                onNewQuoteNumber();
              }}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#DCE6EA] bg-white px-3.5 text-sm font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-4 w-4 text-[#556877]" aria-hidden="true" />
              <span>Số báo giá mới</span>
            </button>
            <button
              type="button"
              onClick={onPrintPage}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#DCE6EA] bg-white px-3.5 text-sm font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
            >
              <Printer className="h-4 w-4 text-[#556877]" aria-hidden="true" />
              <span>In trang</span>
            </button>
            <button
              type="button"
              disabled={isExportingPdf}
              onClick={onExportPdf}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F8C7D] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0C7568] disabled:opacity-65 whitespace-nowrap shrink-0"
            >
              {isExportingPdf ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <FileDown className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{isExportingPdf ? 'Đang xuất PDF…' : 'Xuất PDF'}</span>
            </button>
          </div>
        </div>
      </div>

      {pdfStatus && (
        <div
          role={pdfStatus.kind === 'error' ? 'alert' : 'status'}
          className={`no-print flex items-start gap-2.5 border-b border-[#DCE6EA] py-3 text-sm ${
            pdfStatus.kind === 'success'
              ? 'text-[#0F8C7D]'
              : pdfStatus.kind === 'error'
                ? 'text-[#C93B2B]'
                : 'text-[#16232E]'
          }`}
        >
          {pdfStatus.kind === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          ) : pdfStatus.kind === 'error' ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0F8C7D]" aria-hidden="true" />
          )}
          <span>{pdfStatus.text}</span>
        </div>
      )}

      <div className="grid items-start gap-8 py-7 xl:grid-cols-[minmax(0,1fr)_minmax(460px,0.95fr)]">
        {/* Left Column: Form Controls */}
        <div className="no-print space-y-7">
          {/* Seller Settings */}
          <section
            className="border-y border-[#DCE6EA] py-5"
            aria-labelledby="quotation-setup-heading"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold tracking-wide text-[#556877]">Cài đặt riêng</p>
                <h2
                  id="quotation-setup-heading"
                  className="mt-1 text-lg font-semibold text-[#16232E]"
                >
                  Thông tin bên báo giá
                </h2>
                <p className="mt-1 text-xs leading-5 text-[#556877]">
                  Tự lưu trên trình duyệt này ({seller.companyName || 'Chưa đặt tên'}).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSellerOpen((v) => !v)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
              >
                <Building2 className="h-3.5 w-3.5 text-[#0F8C7D]" aria-hidden="true" />
                <span>{sellerOpen ? 'Thu gọn' : 'Chỉnh sửa'}</span>
                {sellerOpen ? (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>

            {sellerOpen && (
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="seller-companyName" className="block text-xs font-medium text-[#556877]">
                    Tên bên báo giá
                  </label>
                  <input
                    id="seller-companyName"
                    type="text"
                    value={seller.companyName}
                    onChange={(e) => updateSellerField('companyName', e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="seller-taxCode" className="block text-xs font-medium text-[#556877]">
                    Mã số thuế bên báo giá
                  </label>
                  <input
                    id="seller-taxCode"
                    type="text"
                    value={seller.taxCode}
                    onChange={(e) => updateSellerField('taxCode', e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 font-mono text-sm text-[#16232E] tabular-nums focus:border-[#0F8C7D] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="seller-address" className="block text-xs font-medium text-[#556877]">
                    Địa chỉ
                  </label>
                  <textarea
                    id="seller-address"
                    rows={2}
                    value={seller.address}
                    onChange={(e) => updateSellerField('address', e.target.value)}
                    className="mt-1.5 w-full rounded-md border border-[#DCE6EA] bg-white px-3 py-2 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="seller-phone" className="block text-xs font-medium text-[#556877]">
                    Điện thoại
                  </label>
                  <input
                    id="seller-phone"
                    type="text"
                    value={seller.phone}
                    onChange={(e) => updateSellerField('phone', e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 font-mono text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="seller-email" className="block text-xs font-medium text-[#556877]">
                    Email
                  </label>
                  <input
                    id="seller-email"
                    type="email"
                    value={seller.email}
                    onChange={(e) => updateSellerField('email', e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="seller-bankName" className="block text-xs font-medium text-[#556877]">
                    Ngân hàng / chi nhánh
                  </label>
                  <input
                    id="seller-bankName"
                    type="text"
                    value={seller.bankName}
                    onChange={(e) => updateSellerField('bankName', e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="seller-bankAccount" className="block text-xs font-medium text-[#556877]">
                    Số tài khoản
                  </label>
                  <input
                    id="seller-bankAccount"
                    type="text"
                    value={seller.bankAccount}
                    onChange={(e) => updateSellerField('bankAccount', e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 font-mono text-sm text-[#16232E] tabular-nums focus:border-[#0F8C7D] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="seller-bankOwner" className="block text-xs font-medium text-[#556877]">
                    Chủ tài khoản
                  </label>
                  <input
                    id="seller-bankOwner"
                    type="text"
                    value={seller.bankOwner}
                    onChange={(e) => updateSellerField('bankOwner', e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="seller-logo" className="block text-xs font-medium text-[#556877]">
                    Logo bên báo giá
                  </label>
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <input
                      ref={logoInputRef}
                      id="seller-logo"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleLogoChange}
                      className="sr-only"
                    />
                    <button
                      type="button"
                      disabled={isProcessingLogo}
                      onClick={() => logoInputRef.current?.click()}
                      className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#DCE6EA] bg-white px-3.5 text-sm font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
                    >
                      {isProcessingLogo ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <ImagePlus className="h-4 w-4 text-[#0F8C7D]" aria-hidden="true" />
                      )}
                      <span>{isProcessingLogo ? 'Đang xử lý logo…' : 'Tải logo lên'}</span>
                    </button>

                    {seller.logoDataUrl ? (
                      <>
                        <img
                          src={seller.logoDataUrl}
                          alt="Logo bên báo giá"
                          referrerPolicy="no-referrer"
                          className="h-11 max-w-32 rounded border border-[#DCE6EA] bg-white object-contain p-1"
                        />
                        <button
                          type="button"
                          onClick={() => updateSellerField('logoDataUrl', '')}
                          className="h-9 rounded-md px-3 text-xs font-medium text-[#C93B2B] hover:bg-[#FDF2F0]"
                        >
                          Xóa logo
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => updateSellerField('logoDataUrl', DEFAULT_SELLER_LOGO)}
                          className="h-9 rounded-md border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#0F8C7D] hover:bg-[#EBF7F5]"
                        >
                          Dùng logo Titan
                        </button>
                        <span className="text-xs text-[#556877]">
                          PNG, JPG hoặc WebP, tối đa 10 MB; ảnh được thu nhỏ tự động.
                        </span>
                      </>
                    )}
                  </div>
                  {logoError && <p className="mt-2 text-xs text-[#C93B2B]">{logoError}</p>}
                </div>
              </div>
            )}
          </section>

          {/* 01. Customer Selection */}
          <section className="border-b border-[#DCE6EA] pb-6" aria-labelledby="quotation-customer-heading">
            <p className="text-xs font-semibold tracking-wide text-[#556877]">01. Khách hàng</p>
            <h2 id="quotation-customer-heading" className="mt-1 text-lg font-semibold text-[#16232E]">
              Chọn từ danh sách khách hàng
            </h2>

            <div className="relative mt-3">
              <input
                id="quotation-customer-search"
                type="text"
                role="combobox"
                aria-label="Tìm khách hàng theo MST hoặc tên doanh nghiệp"
                aria-expanded={dropdownOpen}
                aria-controls="quotation-customer-options"
                autoComplete="off"
                placeholder="Gõ mã số thuế hoặc tên công ty để chọn nhanh…"
                value={customerQuery}
                onFocus={() => setDropdownOpen(true)}
                onBlur={() => window.setTimeout(() => setDropdownOpen(false), 150)}
                onChange={(e) => {
                  setCustomerQuery(e.target.value);
                  setDropdownOpen(true);
                }}
                className="h-11 w-full rounded-lg border border-[#DCE6EA] bg-white px-3.5 text-sm text-[#16232E] placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:outline-none"
              />

              {dropdownOpen && (
                <ul
                  id="quotation-customer-options"
                  role="listbox"
                  className="absolute z-20 mt-1.5 max-h-64 w-full overflow-y-auto rounded-lg border border-[#DCE6EA] bg-white py-1 shadow-lg"
                >
                  {matchingCustomers.length > 0 ? (
                    matchingCustomers.map((c) => (
                      <li key={c.id} role="option" aria-selected={draft.customerId === c.id}>
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            selectCustomer(c);
                          }}
                          className="w-full px-3.5 py-2.5 text-left transition-colors hover:bg-[#EFF5F7]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-medium text-[#16232E] line-clamp-1">
                              {c.companyName}
                            </span>
                            <span className="font-mono text-xs font-semibold text-[#0F8C7D] tabular-nums shrink-0">
                              {c.taxCode}
                            </span>
                          </div>
                          <div className="mt-0.5 text-xs text-[#556877] line-clamp-1">
                            {c.address || 'Chưa có địa chỉ'}
                          </div>
                        </button>
                      </li>
                    ))
                  ) : (
                    <li className="px-3.5 py-3 text-xs text-[#556877]">
                      Không tìm thấy khách hàng phù hợp.
                    </li>
                  )}
                </ul>
              )}
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="buyer-name" className="block text-xs font-medium text-[#556877]">
                  Tên đơn vị nhận báo giá
                </label>
                <input
                  id="buyer-name"
                  type="text"
                  placeholder="Tên công ty / khách hàng"
                  value={draft.customerName}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    onUpdateDraft((prev) => {
                      if (isManualQuoteCode) {
                        return { ...prev, customerName: nextName };
                      }
                      const seq = getDailyQuoteSequence(formatIsoToYyMmDd(prev.quoteDate));
                      return {
                        ...prev,
                        customerName: nextName,
                        quoteNumber: buildQuotationCode(nextName, prev.quoteDate, seq),
                      };
                    });
                  }}
                  className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm font-medium text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="buyer-mst" className="block text-xs font-medium text-[#556877]">
                  Mã số thuế khách hàng
                </label>
                <input
                  id="buyer-mst"
                  type="text"
                  placeholder="Mã số thuế"
                  value={draft.customerTaxCode}
                  onChange={(e) =>
                    onUpdateDraft((prev) => ({ ...prev, customerTaxCode: e.target.value }))
                  }
                  className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 font-mono text-sm text-[#16232E] tabular-nums focus:border-[#0F8C7D] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="buyer-phone" className="block text-xs font-medium text-[#556877]">
                  SĐT / Email liên hệ
                </label>
                <input
                  id="buyer-phone"
                  type="text"
                  placeholder="SĐT hoặc email"
                  value={draft.customerPhone}
                  onChange={(e) =>
                    onUpdateDraft((prev) => ({ ...prev, customerPhone: e.target.value }))
                  }
                  className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="buyer-address" className="block text-xs font-medium text-[#556877]">
                  Địa chỉ khách hàng
                </label>
                <input
                  id="buyer-address"
                  type="text"
                  placeholder="Địa chỉ xuất hóa đơn / giao hàng"
                  value={draft.customerAddress}
                  onChange={(e) =>
                    onUpdateDraft((prev) => ({ ...prev, customerAddress: e.target.value }))
                  }
                  className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                />
              </div>
            </div>
          </section>

          {/* 02. Quotation Metadata & Line Items */}
          <section className="space-y-5" aria-labelledby="quotation-items-heading">
            <div>
              <p className="text-xs font-semibold tracking-wide text-[#556877]">
                02. Sản phẩm & điều khoản
              </p>
              <h2 id="quotation-items-heading" className="mt-1 text-lg font-semibold text-[#16232E]">
                Chi tiết hạng mục báo giá
              </h2>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="quote-number" className="block text-xs font-medium text-[#556877]">
                  Số báo giá (Tên khách + YYMMDD + STT)
                </label>
                <input
                  id="quote-number"
                  type="text"
                  value={draft.quoteNumber}
                  onChange={(e) => {
                    setIsManualQuoteCode(true);
                    onUpdateDraft((prev) => ({ ...prev, quoteNumber: e.target.value }));
                  }}
                  className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 font-mono text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="quote-date" className="block text-xs font-medium text-[#556877]">
                  Ngày báo giá
                </label>
                <input
                  id="quote-date"
                  type="date"
                  value={draft.quoteDate}
                  onChange={(e) => {
                    const nextDate = e.target.value;
                    onUpdateDraft((prev) => {
                      if (isManualQuoteCode) {
                        return { ...prev, quoteDate: nextDate };
                      }
                      const seq = getDailyQuoteSequence(formatIsoToYyMmDd(nextDate));
                      return {
                        ...prev,
                        quoteDate: nextDate,
                        quoteNumber: buildQuotationCode(prev.customerName, nextDate, seq),
                      };
                    });
                  }}
                  className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 font-mono text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="quote-valid" className="block text-xs font-medium text-[#556877]">
                  Hiệu lực (ngày)
                </label>
                <input
                  id="quote-valid"
                  type="number"
                  min={1}
                  max={365}
                  value={draft.validDays}
                  onChange={(e) =>
                    onUpdateDraft((prev) => ({
                      ...prev,
                      validDays: Math.max(1, Number(e.target.value) || 15),
                    }))
                  }
                  className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 font-mono text-sm text-[#16232E] tabular-nums focus:border-[#0F8C7D] focus:outline-none"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-[#556877]">Thuế VAT</span>
                <div className="mt-1 grid h-10 grid-cols-3 gap-1 rounded-md bg-[#EFF5F7] p-1">
                  {([0, 8, 10] as const).map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => onUpdateDraft((prev) => ({ ...prev, vatRate: rate }))}
                      className={`rounded text-xs font-medium transition-colors whitespace-nowrap ${
                        draft.vatRate === rate
                          ? 'bg-white text-[#16232E] shadow-xs'
                          : 'text-[#556877] hover:text-[#16232E]'
                      }`}
                    >
                      {rate}%
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Line Items */}
            <div className="space-y-3">
              {draft.items.map((item, idx) => (
                <div
                  key={item.id}
                  className="grid gap-2.5 rounded-lg border border-[#DCE6EA] bg-white p-3.5 sm:grid-cols-12"
                >
                  <div className="sm:col-span-5">
                    <label className="block text-[11px] font-medium text-[#556877]">
                      Hạng mục #{idx + 1}
                    </label>
                    <input
                      type="text"
                      placeholder="Tên sản phẩm / quy cách"
                      value={item.name}
                      onChange={(e) => updateItem(item.id, { name: e.target.value })}
                      className="mt-1 h-9 w-full rounded border border-[#DCE6EA] px-2.5 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-[#556877]">ĐVT</label>
                    <input
                      type="text"
                      placeholder="Tấm"
                      value={item.unit}
                      onChange={(e) => updateItem(item.id, { unit: e.target.value })}
                      className="mt-1 h-9 w-full rounded border border-[#DCE6EA] px-2.5 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-[#556877]">Số lượng</label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={item.quantity}
                      onChange={(e) =>
                        updateItem(item.id, { quantity: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="mt-1 h-9 w-full rounded border border-[#DCE6EA] px-2.5 text-right font-mono text-sm text-[#16232E] tabular-nums focus:border-[#0F8C7D] focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-[#556877]">Đơn giá</label>
                    <input
                      type="number"
                      min={0}
                      step={1000}
                      value={item.unitPrice}
                      onChange={(e) =>
                        updateItem(item.id, { unitPrice: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="mt-1 h-9 w-full rounded border border-[#DCE6EA] px-2.5 text-right font-mono text-sm text-[#16232E] tabular-nums focus:border-[#0F8C7D] focus:outline-none"
                    />
                  </div>

                  <div className="flex items-end justify-end sm:col-span-1">
                    <button
                      type="button"
                      disabled={draft.items.length <= 1}
                      onClick={() => removeItem(item.id)}
                      aria-label={`Xóa dòng ${idx + 1}`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded border border-transparent text-[#556877] transition-colors hover:bg-[#FDF2F0] hover:text-[#C93B2B] disabled:opacity-35"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}

              <button
                type="button"
                onClick={addItem}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-dashed border-[#B9CBD3] bg-white px-4 text-sm font-medium text-[#0F8C7D] transition-colors hover:border-[#0F8C7D] hover:bg-[#EBF7F5]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Thêm sản phẩm</span>
              </button>
            </div>

            <div>
              <label htmlFor="quote-notes" className="block text-xs font-medium text-[#556877]">
                Ghi chú & điều khoản thanh toán
              </label>
              <textarea
                id="quote-notes"
                rows={3}
                value={draft.notes}
                onChange={(e) =>
                  onUpdateDraft((prev) => ({ ...prev, notes: e.target.value }))
                }
                className="mt-1.5 w-full rounded-md border border-[#DCE6EA] bg-white px-3 py-2 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
              />
            </div>
          </section>
        </div>

        {/* Right Column: Live A4 Document Preview */}
        <div className="xl:sticky xl:top-20">
          <div className="no-print mb-3 flex items-center justify-between text-xs text-[#556877]">
            <span className="font-medium">Bản xem trước A4</span>
            <span className="font-mono font-semibold text-[#16232E] tabular-nums">
              Tổng cộng: {formatVnd(totals.grandTotal)} đ
            </span>
          </div>

          <article
            ref={printSheetRef}
            className="print-sheet rounded-xl border border-[#DCE6EA] bg-white p-6 text-[#16232E] shadow-xs sm:p-8"
          >
            {/* Seller Header */}
            <header className="flex items-start justify-between gap-4 border-b border-[#DCE6EA] pb-4">
              <div className="flex items-start gap-3.5">
                {seller.logoDataUrl && (
                  <img
                    src={seller.logoDataUrl}
                    alt="Logo đơn vị báo giá"
                    referrerPolicy="no-referrer"
                    className="h-16 w-auto max-w-28 shrink-0 object-contain"
                  />
                )}
                <div className="space-y-0.5">
                  <h3 className="text-sm font-bold leading-snug text-[#16232E]">
                    {seller.companyName || 'TÊN ĐƠN VỊ BÁO GIÁ'}
                  </h3>
                  <p className="text-xs text-[#556877]">
                    MST: <span className="font-mono tabular-nums">{seller.taxCode || '—'}</span>
                  </p>
                  <p className="text-xs text-[#556877]">{seller.address || '—'}</p>
                  {(seller.phone || seller.email) && (
                    <p className="text-xs text-[#556877]">
                      {seller.phone ? (
                        <>
                          ĐT: <span className="font-mono">{seller.phone}</span>
                        </>
                      ) : null}
                      {seller.phone && seller.email ? ' · ' : ''}
                      {seller.email ? `Email: ${seller.email}` : null}
                    </p>
                  )}
                </div>
              </div>
            </header>

            {/* Title */}
            <div className="py-5 text-center">
              <h2 className="text-xl font-bold tracking-tight text-[#16232E]">BẢNG BÁO GIÁ</h2>
              <p className="mt-1 text-xs text-[#556877]">
                Số: <span className="font-mono font-semibold text-[#16232E]">{draft.quoteNumber}</span>
                <span aria-hidden="true"> · </span>
                Ngày: <span className="font-mono tabular-nums">{formatViDateFromIso(draft.quoteDate)}</span>
                <span aria-hidden="true"> · </span>
                Hiệu lực {draft.validDays} ngày
              </p>
            </div>

            {/* Buyer Block */}
            <div className="mb-5 rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] p-3.5 text-xs">
              <div className="font-semibold text-[#16232E]">
                Kính gửi: {draft.customerName || 'Quý Khách hàng / Đối tác'}
              </div>
              <div className="mt-1 grid gap-1 text-[#556877]">
                <div>
                  Mã số thuế:{' '}
                  <span className="font-mono font-medium text-[#16232E] tabular-nums">
                    {draft.customerTaxCode || '—'}
                  </span>
                </div>
                <div>Địa chỉ: {draft.customerAddress || '—'}</div>
                {draft.customerPhone && <div>Liên hệ: {draft.customerPhone}</div>}
              </div>
            </div>

            {/* Items Table */}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-y border-[#16232E]/20 bg-[#EFF5F7] text-left font-semibold text-[#16232E]">
                    <th className="px-2.5 py-2 text-center">STT</th>
                    <th className="px-2.5 py-2">Tên hàng hóa / Quy cách</th>
                    <th className="px-2.5 py-2 text-center">ĐVT</th>
                    <th className="px-2.5 py-2 text-right">SL</th>
                    <th className="px-2.5 py-2 text-right">Đơn giá</th>
                    <th className="px-2.5 py-2 text-right">Thành tiền</th>
                  </tr>
                </thead>
                <tbody>
                  {draft.items.map((item, idx) => {
                    const lineTotal = (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0);
                    return (
                      <tr key={item.id} className="border-b border-[#DCE6EA]">
                        <td className="px-2.5 py-2 text-center font-mono text-[#556877] tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-2.5 py-2 font-medium text-[#16232E]">
                          {item.name || 'Chưa nhập tên hạng mục'}
                        </td>
                        <td className="px-2.5 py-2 text-center text-[#556877]">
                          {item.unit || '—'}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                          {formatVnd(item.quantity)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                          {formatVnd(item.unitPrice)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono font-semibold tabular-nums">
                          {formatVnd(lineTotal)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Totals */}
            <div className="mt-4 flex flex-col items-end space-y-1.5 text-xs">
              <div className="flex w-64 justify-between text-[#556877]">
                <span>Cộng tiền hàng:</span>
                <span className="font-mono font-medium text-[#16232E] tabular-nums">
                  {formatVnd(totals.subtotal)} đ
                </span>
              </div>
              <div className="flex w-64 justify-between text-[#556877]">
                <span>Thuế GTGT ({draft.vatRate}%):</span>
                <span className="font-mono font-medium text-[#16232E] tabular-nums">
                  {formatVnd(totals.vatAmount)} đ
                </span>
              </div>
              <div className="flex w-64 justify-between border-t border-[#16232E]/20 pt-1.5 text-sm font-bold text-[#0F8C7D]">
                <span>Tổng thanh toán:</span>
                <span className="font-mono tabular-nums">{formatVnd(totals.grandTotal)} đ</span>
              </div>
            </div>

            <p className="mt-3 text-xs italic text-[#16232E]">
              <span className="font-semibold not-italic">Bằng chữ: </span>
              {totals.amountInWords}
            </p>

            {/* Bank Info & Notes */}
            <div className="mt-4 space-y-2 border-t border-[#DCE6EA] pt-3 text-xs text-[#556877]">
              {seller.bankAccount && (
                <div>
                  <span className="font-semibold text-[#16232E]">Thông tin chuyển khoản: </span>
                  STK <span className="font-mono font-semibold text-[#16232E]">{seller.bankAccount}</span>
                  {seller.bankName ? ` — ${seller.bankName}` : ''}
                  {seller.bankOwner ? ` — Chủ TK: ${seller.bankOwner}` : ''}
                </div>
              )}
              {draft.notes && (
                <div className="whitespace-pre-line leading-5">
                  <span className="font-semibold text-[#16232E]">Ghi chú: </span>
                  {draft.notes}
                </div>
              )}
            </div>

            {/* Signatures */}
            <div className="mt-7 grid grid-cols-2 gap-4 text-center text-xs">
              <div>
                <p className="font-semibold text-[#16232E]">Xác nhận của Khách hàng</p>
                <p className="mt-0.5 text-[11px] text-[#556877]">(Ký và ghi rõ họ tên)</p>
                <div className="h-16" />
              </div>
              <div>
                <p className="font-semibold text-[#16232E]">Đại diện Bên báo giá</p>
                <p className="mt-0.5 text-[11px] text-[#556877]">(Ký, đóng dấu và ghi rõ họ tên)</p>
                <div className="h-16" />
              </div>
            </div>
          </article>
        </div>
      </div>
    </div>
  );
}
