import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  Info,
  Link2,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SheetMetadata } from '../services/googleSheets';
import {
  DEFAULT_USER_EMAIL,
  lookupBusinessByTaxCode,
  SAMPLE_TAX_CODES,
} from '../services/taxLookup';
import type { BusinessRecord, SavedCustomer } from '../types/business';
import {
  buildSpreadsheetRow,
  formatTodayVi,
  isSameTaxCode,
  isValidVietnameseTaxCode,
  normalizeTaxCodeInput,
} from '../utils/vietnameseMoney';
import { ConfirmModal } from './ConfirmModal';
import { GoogleSignInButton } from './GoogleSignInButton';

export type SaveCustomerResult =
  | { status: 'appended_sheet'; rowNumber: number; sheetTitle: string }
  | { status: 'updated_sheet'; rowNumber: number; sheetTitle: string }
  | { status: 'duplicate_blocked'; existingCustomer: SavedCustomer }
  | { status: 'requires_connection'; reason: 'needs_auth' | 'needs_sheet' }
  | { status: 'error'; message: string };

interface TaxLookupTabProps {
  customers: SavedCustomer[];
  googleUserEmail: string | null;
  needsAuth: boolean;
  isLoggingIn: boolean;
  sheetUrl: string;
  sheetMeta: SheetMetadata | null;
  isSyncingSheet: boolean;
  sheetSyncError: string | null;
  onGoogleLogin: () => Promise<unknown>;
  onGoogleLogout: () => Promise<void>;
  onSaveSheetUrl: (url: string, tab?: string) => void;
  onCreateNewSheet: () => Promise<string | null>;
  onSelectSheetTab: (tabTitle: string) => void;
  onCheckExistingTaxCode: (taxCode: string) => Promise<SavedCustomer | null>;
  onSaveCustomer: (
    customer: Omit<SavedCustomer, 'id' | 'rowNumber'>,
    options?: { overwriteRowNumber?: number }
  ) => Promise<SaveCustomerResult>;
  onDeleteCustomer: (customer: SavedCustomer) => Promise<boolean>;
  onRefreshCustomers: () => Promise<void>;
  onUseCustomerForQuote: (customer: {
    id?: string;
    taxCode: string;
    companyName: string;
    address: string;
    phone: string;
    email: string;
  }) => void;
  customersSectionRef: React.RefObject<HTMLElement | null>;
}

interface StatusBanner {
  kind: 'success' | 'error' | 'info' | 'warning';
  text: string;
  action?: 'needs_auth' | 'needs_sheet';
}

export function TaxLookupTab({
  customers,
  googleUserEmail,
  needsAuth,
  isLoggingIn,
  sheetUrl,
  sheetMeta,
  isSyncingSheet,
  sheetSyncError,
  onGoogleLogin,
  onGoogleLogout,
  onSaveSheetUrl,
  onCreateNewSheet,
  onSelectSheetTab,
  onCheckExistingTaxCode,
  onSaveCustomer,
  onDeleteCustomer,
  onRefreshCustomers,
  onUseCustomerForQuote,
  customersSectionRef,
}: TaxLookupTabProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const [taxInput, setTaxInput] = useState('');
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [isCopyingRow, setIsCopyingRow] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [statusBanner, setStatusBanner] = useState<StatusBanner | null>(null);

  const [record, setRecord] = useState<BusinessRecord | null>(null);
  const [existingMatch, setExistingMatch] = useState<SavedCustomer | null>(null);
  const [dateAdded, setDateAdded] = useState<string>(formatTodayVi());
  const [addedBy, setAddedBy] = useState<string>(googleUserEmail || DEFAULT_USER_EMAIL);
  const [listFilter, setListFilter] = useState('');

  const [sheetInput, setSheetInput] = useState<string>(sheetUrl);
  const [isEditingSheet, setIsEditingSheet] = useState(false);

  const [duplicateConfirm, setDuplicateConfirm] = useState<{
    existing: SavedCustomer;
    payload: Omit<SavedCustomer, 'id' | 'rowNumber'>;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SavedCustomer | null>(null);
  const [modalBusy, setModalBusy] = useState(false);

  useEffect(() => {
    if (googleUserEmail) {
      setAddedBy(googleUserEmail);
    }
  }, [googleUserEmail]);

  useEffect(() => {
    setSheetInput(sheetUrl);
  }, [sheetUrl]);

  const filteredCustomers = useMemo(() => {
    const q = listFilter.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.taxCode.toLowerCase().includes(q) ||
        c.companyName.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.addedBy.toLowerCase().includes(q)
    );
  }, [customers, listFilter]);

  const isSheetConnected = !needsAuth && Boolean(sheetUrl);

  const activeDuplicate = useMemo(() => {
    if (!record || !record.taxCode.trim()) return null;
    if (existingMatch && isSameTaxCode(existingMatch.taxCode, record.taxCode)) {
      return existingMatch;
    }
    return customers.find((c) => isSameTaxCode(c.taxCode, record.taxCode)) ?? null;
  }, [customers, existingMatch, record]);

  async function runLookup(rawCode: string) {
    const normalized = normalizeTaxCodeInput(rawCode);
    setTaxInput(normalized);

    if (!normalized) {
      setStatusBanner({ kind: 'error', text: 'Vui lòng nhập mã số thuế doanh nghiệp cần tra cứu.' });
      inputRef.current?.focus();
      return;
    }

    if (!isValidVietnameseTaxCode(normalized)) {
      setStatusBanner({
        kind: 'error',
        text: 'Mã số thuế cần đúng định dạng 10 số (ví dụ 0100109106) hoặc 10 số-3 số (ví dụ 0100109106-001).',
      });
      inputRef.current?.focus();
      return;
    }

    setIsLookingUp(true);
    setStatusBanner(null);
    setExistingMatch(null);

    const [res, existingInData] = await Promise.all([
      lookupBusinessByTaxCode(normalized),
      onCheckExistingTaxCode(normalized),
    ]);
    setDateAdded(formatTodayVi());
    setExistingMatch(existingInData);

    const dataLocationLabel = isSheetConnected ? 'Google Sheet' : 'danh sách';

    if (res.ok && res.record) {
      setRecord({
        ...res.record,
        phone: existingInData?.phone || res.record.phone,
        email: existingInData?.email || res.record.email,
      });

      if (existingInData) {
        setStatusBanner({
          kind: 'warning',
          text: `MST ${existingInData.taxCode} đã có trong ${dataLocationLabel} tại dòng #${existingInData.rowNumber}, do ${existingInData.addedBy || 'chưa rõ'} đang quản lý. Không thể ghi thêm trùng lặp.`,
        });
      } else {
        setStatusBanner({
          kind: 'success',
          text: `Đã tải thông tin doanh nghiệp ${res.record.companyName}. MST chưa có trong ${dataLocationLabel}, có thể lưu mới.`,
        });
      }
    } else if (existingInData) {
      setRecord({
        taxCode: existingInData.taxCode,
        companyName: existingInData.companyName,
        address: existingInData.address,
        phone: existingInData.phone,
        email: existingInData.email,
        status: existingInData.status || 'NNT đang hoạt động',
        source: 'Google Sheet',
      });
      setStatusBanner({
        kind: 'warning',
        text: `MST ${existingInData.taxCode} đã có trong ${dataLocationLabel} tại dòng #${existingInData.rowNumber}, do ${existingInData.addedBy || 'chưa rõ'} đang quản lý.`,
      });
    } else {
      setRecord({
        taxCode: normalized,
        companyName: '',
        address: '',
        phone: '',
        email: '',
        status: 'Nhập thủ công',
        source: 'Nhập tay',
      });
      setStatusBanner({
        kind: 'error',
        text: res.error || 'Không lấy được dữ liệu tự động. Bạn có thể nhập vào các ô bên dưới.',
      });
    }

    setIsLookingUp(false);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void runLookup(taxInput);
  }

  function handleManualEntry() {
    const normalized = normalizeTaxCodeInput(taxInput);
    setDateAdded(formatTodayVi());
    setExistingMatch(null);
    setRecord({
      taxCode: normalized,
      companyName: '',
      address: '',
      phone: '',
      email: '',
      status: 'NNT đang hoạt động',
      source: 'Nhập tay',
    });
    setStatusBanner({
      kind: 'info',
      text: 'Đang ở chế độ nhập thủ công. Điền thông tin doanh nghiệp bên dưới rồi lưu vào danh sách.',
    });
  }

  function updateField<K extends keyof BusinessRecord>(field: K, value: BusinessRecord[K]) {
    setRecord((prev) => (prev ? { ...prev, [field]: value } : prev));
  }

  async function copyRowToClipboard(row: {
    dateAdded: string;
    addedBy: string;
    taxCode: string;
    companyName: string;
    address: string;
    phone: string;
    email: string;
  }) {
    setIsCopyingRow(true);
    const tsv = buildSpreadsheetRow(row);
    try {
      await navigator.clipboard.writeText(tsv);
      setStatusBanner({
        kind: 'success',
        text: `Đã sao chép dòng của MST ${row.taxCode || '(trống)'} — sẵn sàng dán (Ctrl+V) vào Google Sheet hoặc Excel.`,
      });
    } catch {
      setStatusBanner({
        kind: 'error',
        text: 'Trình duyệt chưa cấp quyền clipboard. Vui lòng thử lại hoặc dùng nút Xuất CSV.',
      });
    } finally {
      setIsCopyingRow(false);
    }
  }

  function buildCurrentPayload(): Omit<SavedCustomer, 'id' | 'rowNumber'> | null {
    if (!record) return null;
    return {
      dateAdded: dateAdded || formatTodayVi(),
      addedBy: addedBy.trim() || googleUserEmail || DEFAULT_USER_EMAIL,
      taxCode: record.taxCode.trim(),
      companyName: record.companyName.trim(),
      address: record.address.trim(),
      phone: record.phone.trim(),
      email: record.email.trim(),
      status: record.status.trim(),
    };
  }

  async function handleSaveCurrent() {
    const payload = buildCurrentPayload();
    if (!payload) return;
    if (!payload.taxCode || !payload.companyName) {
      setStatusBanner({
        kind: 'error',
        text: 'Vui lòng nhập đầy đủ Mã số thuế và Tên công ty trước khi thêm vào danh sách.',
      });
      return;
    }

    setIsSaving(true);
    const result = await onSaveCustomer(payload);
    setIsSaving(false);

    if (result.status === 'appended_sheet') {
      setStatusBanner({
        kind: 'success',
        text: `Đã ghi "${payload.companyName}" vào dòng #${result.rowNumber} trên Google Sheet (${result.sheetTitle}).`,
      });
    } else if (result.status === 'updated_sheet') {
      setStatusBanner({
        kind: 'success',
        text: `Đã cập nhật "${payload.companyName}" tại dòng #${result.rowNumber} trên Google Sheet (${result.sheetTitle}).`,
      });
    } else if (result.status === 'duplicate_blocked') {
      setExistingMatch(result.existingCustomer);
      setStatusBanner({
        kind: 'warning',
        text: `Không thể thêm mới: MST ${result.existingCustomer.taxCode} đã có trong dữ liệu tại dòng #${result.existingCustomer.rowNumber}, do ${result.existingCustomer.addedBy || 'chưa rõ'} đang quản lý.`,
      });
    } else if (result.status === 'requires_connection') {
      setStatusBanner({
        kind: 'warning',
        text:
          result.reason === 'needs_auth'
            ? `Vui lòng đăng nhập Google để lưu "${payload.companyName}" trực tiếp vào Google Sheet.`
            : `Vui lòng dán link hoặc tạo Google Sheet mới để lưu "${payload.companyName}".`,
        action: result.reason,
      });
    } else {
      setStatusBanner({
        kind: 'error',
        text: result.message,
      });
    }
  }

  async function handleConfirmOverwriteDuplicate() {
    if (!duplicateConfirm) return;
    setModalBusy(true);
    const result = await onSaveCustomer(duplicateConfirm.payload, {
      overwriteRowNumber: duplicateConfirm.existing.rowNumber,
    });
    setModalBusy(false);
    setDuplicateConfirm(null);

    if (result.status === 'updated_sheet') {
      setStatusBanner({
        kind: 'success',
        text: `Đã cập nhật đè dòng #${result.rowNumber} trên Google Sheet (${result.sheetTitle}).`,
      });
    } else if (result.status === 'error') {
      setStatusBanner({ kind: 'error', text: result.message });
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setModalBusy(true);
    const ok = await onDeleteCustomer(deleteTarget);
    setModalBusy(false);
    if (ok) {
      setStatusBanner({
        kind: 'info',
        text: deleteTarget.id.startsWith('gs-')
          ? `Đã xóa dòng #${deleteTarget.rowNumber} (${deleteTarget.companyName}) khỏi Google Sheet.`
          : `Đã xóa "${deleteTarget.companyName}" khỏi danh sách trình duyệt.`,
      });
    }
    setDeleteTarget(null);
  }

  async function handleRefresh() {
    setIsRefreshing(true);
    await onRefreshCustomers();
    setIsRefreshing(false);
    setStatusBanner({
      kind: 'info',
      text:
        !needsAuth && sheetUrl
          ? 'Đã đồng bộ lại dữ liệu mới nhất từ Google Sheet.'
          : 'Đã làm mới danh sách khách hàng.',
    });
  }

  function handleSaveSheetUrlSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = sheetInput.trim();
    if (!trimmed) {
      onSaveSheetUrl('');
      setIsEditingSheet(false);
      setStatusBanner({ kind: 'info', text: 'Đã gỡ liên kết Google Sheet.' });
      return;
    }

    if (!/^https:\/\/.+/.test(trimmed)) {
      setStatusBanner({
        kind: 'error',
        text: 'Link Google Sheet cần bắt đầu bằng https:// (ví dụ: https://docs.google.com/spreadsheets/d/...).',
      });
      return;
    }

    onSaveSheetUrl(trimmed);
    setIsEditingSheet(false);
    setStatusBanner({
      kind: 'success',
      text: 'Đã lưu link Google Sheet.',
    });
  }

  async function handleCreateSheetClick() {
    const createdUrl = await onCreateNewSheet();
    if (createdUrl) {
      setIsEditingSheet(false);
      setStatusBanner({
        kind: 'success',
        text: 'Đã tạo bảng tính mới trên Google Drive và kết nối thành công!',
      });
    }
  }

  return (
    <div className="mx-auto max-w-screen-2xl px-4 pb-16 sm:px-7">
      {/* Hero Lookup Section */}
      <section className="border-b border-[#DCE6EA] py-8 sm:py-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wide text-[#0F8C7D]">
              Tra cứu doanh nghiệp
            </p>
            <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-[#16232E] [text-wrap:balance] sm:text-4xl">
              Mã số thuế
            </h1>
            <p className="mt-2.5 text-sm leading-6 text-[#556877]">
              Nhập mã số thuế để lấy thông tin pháp nhân từ VietQR, bổ sung liên hệ nếu cần và lưu thẳng một dòng vào Google Sheet dùng chung.
            </p>
          </div>
          <button
            type="button"
            onClick={handleManualEntry}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#DCE6EA] bg-white px-4 text-sm font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
          >
            <UserPlus className="h-4 w-4 text-[#0F8C7D]" aria-hidden="true" />
            <span>Nhập thủ công</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-7 max-w-4xl">
          <label htmlFor="tax-code" className="block text-sm font-medium text-[#16232E]">
            Mã số thuế doanh nghiệp
          </label>
          <div className="mt-2 flex flex-col gap-3 sm:flex-row">
            <input
              ref={inputRef}
              id="tax-code"
              name="taxCode"
              type="text"
              autoComplete="off"
              inputMode="numeric"
              placeholder="Ví dụ: 0100109106 hoặc 0100109106-001"
              value={taxInput}
              onChange={(e) => setTaxInput(e.target.value)}
              aria-describedby="tax-code-hint"
              className="h-12 flex-1 rounded-lg border border-[#DCE6EA] bg-white px-4 font-mono text-base text-[#16232E] placeholder:font-sans placeholder:text-sm placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:outline-none focus:ring-2 focus:ring-[#0F8C7D]/20"
            />
            <button
              type="submit"
              disabled={isLookingUp}
              className="inline-flex h-12 min-w-36 items-center justify-center gap-2 rounded-lg bg-[#0F8C7D] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#0C7568] disabled:opacity-65 whitespace-nowrap shrink-0"
            >
              {isLookingUp ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Search className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{isLookingUp ? 'Đang tra cứu…' : 'Tra cứu'}</span>
            </button>
          </div>

          <div
            id="tax-code-hint"
            className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#556877]"
          >
            <span>Chấp nhận 10 số hoặc 10 số-3 số.</span>
            <span aria-hidden="true">·</span>
            <span>Thử nhanh:</span>
            {SAMPLE_TAX_CODES.map((item, idx) => (
              <span key={item.code} className="inline-flex items-center gap-2">
                {idx > 0 && <span aria-hidden="true">·</span>}
                <button
                  type="button"
                  onClick={() => void runLookup(item.code)}
                  className="font-mono font-medium text-[#0F8C7D] underline-offset-4 hover:underline"
                >
                  {item.code} ({item.label})
                </button>
              </span>
            ))}
          </div>
        </form>
      </section>

      {/* Status Feedback Banner */}
      {statusBanner && (
        <div
          role={statusBanner.kind === 'error' || statusBanner.kind === 'warning' ? 'alert' : 'status'}
          className={`flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE6EA] py-3.5 text-sm ${
            statusBanner.kind === 'success'
              ? 'text-[#0F8C7D]'
              : statusBanner.kind === 'error'
                ? 'text-[#C93B2B]'
                : statusBanner.kind === 'warning'
                  ? 'bg-[#FEF7E6] px-4 text-[#8C5300]'
                  : 'text-[#16232E]'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {statusBanner.kind === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : statusBanner.kind === 'error' ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : statusBanner.kind === 'warning' ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B4690E]" aria-hidden="true" />
            ) : (
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0F8C7D]" aria-hidden="true" />
            )}
            <span className={statusBanner.kind === 'warning' ? 'font-medium' : ''}>
              {statusBanner.text}
            </span>
          </div>

          {statusBanner.action === 'needs_auth' && (
            <GoogleSignInButton
              onClick={() => void onGoogleLogin()}
              disabled={isLoggingIn}
              label="Đăng nhập Google ngay"
            />
          )}

          {statusBanner.action === 'needs_sheet' && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCreateSheetClick()}
                disabled={isSyncingSheet}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0F8C7D] px-3 text-xs font-semibold text-white hover:bg-[#0C7568] whitespace-nowrap shrink-0"
              >
                <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tạo Google Sheet mới</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsEditingSheet(true);
                  customersSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#16232E] hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
              >
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Dán link Sheet có sẵn</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Editable Lookup Result */}
      {record && (
        <section className="border-b border-[#DCE6EA] py-7" aria-labelledby="result-heading">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold tracking-wide text-[#0F8C7D]">Kết quả tra cứu</p>
              <h2 id="result-heading" className="mt-1 text-xl font-semibold text-[#16232E]">
                Thông tin doanh nghiệp
              </h2>
            </div>
            <div className="flex items-center gap-3 text-xs text-[#556877]">
              <span>Nguồn: {record.source}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-sm font-semibold text-[#16232E] tabular-nums">
                {record.taxCode || 'Chưa có MST'}
              </span>
            </div>
          </div>

          {activeDuplicate && (
            <div
              role="alert"
              className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E8CFA0] bg-[#FEF7E6] px-4 py-3 text-sm text-[#6E4200]"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B4690E]" aria-hidden="true" />
                <div>
                  <span className="font-semibold">
                    MST {activeDuplicate.taxCode} đã có trong{' '}
                    {isSheetConnected ? 'Google Sheet' : 'danh sách'} tại dòng #
                    {activeDuplicate.rowNumber}
                  </span>
                  <span className="block text-xs text-[#7A4D0B]">
                    Người đang quản lý:{' '}
                    <span className="font-semibold">
                      {activeDuplicate.addedBy || 'Chưa rõ người thêm'}
                    </span>
                    {activeDuplicate.dateAdded ? ` · Ngày thêm: ${activeDuplicate.dateAdded}` : ''}
                    {' · '}Hệ thống khóa chức năng ghi mới để chống trùng lặp.
                  </span>
                </div>
              </div>
            </div>
          )}

          <div className="grid gap-4 rounded-xl border border-[#DCE6EA] bg-white p-5 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="res-date" className="block text-xs font-medium text-[#556877]">
                Ngày thêm
              </label>
              <input
                id="res-date"
                type="text"
                value={dateAdded}
                onChange={(e) => setDateAdded(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-[#F6FAFB] px-3 font-mono text-sm text-[#16232E] tabular-nums focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="res-user" className="block text-xs font-medium text-[#556877]">
                Người thêm
              </label>
              <input
                id="res-user"
                type="text"
                value={addedBy}
                onChange={(e) => setAddedBy(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-[#F6FAFB] px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="res-mst" className="block text-xs font-medium text-[#556877]">
                Mã số thuế
              </label>
              <input
                id="res-mst"
                type="text"
                value={record.taxCode}
                onChange={(e) => updateField('taxCode', e.target.value)}
                className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 font-mono text-sm font-semibold text-[#16232E] tabular-nums focus:border-[#0F8C7D] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="res-status" className="block text-xs font-medium text-[#556877]">
                Tình trạng hoạt động
              </label>
              <input
                id="res-status"
                type="text"
                value={record.status}
                onChange={(e) => updateField('status', e.target.value)}
                className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-[#F6FAFB] px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <label htmlFor="res-name" className="block text-xs font-medium text-[#556877]">
                Tên công ty
              </label>
              <input
                id="res-name"
                type="text"
                placeholder="Nhập tên doanh nghiệp theo giấy phép kinh doanh"
                value={record.companyName}
                onChange={(e) => updateField('companyName', e.target.value)}
                className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm font-medium text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <label htmlFor="res-address" className="block text-xs font-medium text-[#556877]">
                Địa chỉ công ty
              </label>
              <input
                id="res-address"
                type="text"
                placeholder="Nhập địa chỉ trụ sở chính"
                value={record.address}
                onChange={(e) => updateField('address', e.target.value)}
                className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-1 lg:col-span-2">
              <label htmlFor="res-phone" className="block text-xs font-medium text-[#556877]">
                Số điện thoại công ty
              </label>
              <input
                id="res-phone"
                type="tel"
                placeholder="Bổ sung SĐT liên hệ (nếu có)"
                value={record.phone}
                onChange={(e) => updateField('phone', e.target.value)}
                className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 font-mono text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-1 lg:col-span-2">
              <label htmlFor="res-email" className="block text-xs font-medium text-[#556877]">
                Email công ty
              </label>
              <input
                id="res-email"
                type="email"
                placeholder="Bổ sung email nhận hóa đơn / báo giá"
                value={record.email}
                onChange={(e) => updateField('email', e.target.value)}
                className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
              />
            </div>
          </div>

          <p className="mt-3 text-xs leading-5 text-[#556877]">
            {record.source === 'VietQR'
              ? 'Nguồn: VietQR. VietQR không cung cấp số điện thoại/email; bạn có thể bổ sung trực tiếp vào các ô trước khi lưu.'
              : 'Chế độ nhập thủ công. Điền thông tin vào các ô rồi lưu vào danh sách dùng chung.'}
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={isCopyingRow}
              onClick={() =>
                void copyRowToClipboard({
                  dateAdded,
                  addedBy,
                  taxCode: record.taxCode,
                  companyName: record.companyName,
                  address: record.address,
                  phone: record.phone,
                  email: record.email,
                })
              }
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#DCE6EA] bg-white px-4 text-sm font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
            >
              <Copy className="h-4 w-4 text-[#556877]" aria-hidden="true" />
              <span>Sao chép dòng</span>
            </button>

            <button
              type="button"
              disabled={isSaving || isSyncingSheet || Boolean(activeDuplicate)}
              title={
                activeDuplicate
                  ? `MST đã tồn tại tại dòng #${activeDuplicate.rowNumber} — không thể ghi trùng`
                  : undefined
              }
              onClick={() => void handleSaveCurrent()}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F8C7D] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0C7568] disabled:cursor-not-allowed disabled:bg-[#9FB7B3] whitespace-nowrap shrink-0"
            >
              {isSaving || isSyncingSheet ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {activeDuplicate
                  ? `Đã có tại dòng #${activeDuplicate.rowNumber}`
                  : isSheetConnected
                    ? 'Thêm vào Google Sheet'
                    : 'Thêm vào danh sách'}
              </span>
            </button>

            {activeDuplicate && isSheetConnected && (
              <button
                type="button"
                disabled={isSaving || isSyncingSheet}
                onClick={() => {
                  const payload = buildCurrentPayload();
                  if (!payload) return;
                  setDuplicateConfirm({
                    existing: activeDuplicate,
                    payload,
                  });
                }}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#0F8C7D] bg-[#EBF7F5] px-4 text-sm font-medium text-[#0F8C7D] transition-colors hover:bg-[#D8F0EC] whitespace-nowrap shrink-0"
              >
                <span>Cập nhật dòng #{activeDuplicate.rowNumber}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                onUseCustomerForQuote({
                  taxCode: record.taxCode,
                  companyName: record.companyName,
                  address: record.address,
                  phone: record.phone,
                  email: record.email,
                })
              }
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#DCE6EA] bg-[#F7F2E3] px-4 text-sm font-medium text-[#57431F] transition-colors hover:bg-[#EFE6CD] whitespace-nowrap shrink-0"
            >
              <FileText className="h-4 w-4" aria-hidden="true" />
              <span>Lập báo giá ngay</span>
            </button>
          </div>
        </section>
      )}

      {/* Shared Customer List Section */}
      <section ref={customersSectionRef} className="pt-8" aria-labelledby="recent-heading">
        {/* Google Sheet Connection Bar */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#DCE6EA] bg-white px-4 py-3.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#16232E]">
              <FileSpreadsheet className="h-4 w-4 text-[#0F8C7D] shrink-0" aria-hidden="true" />
              <span>Đồng bộ Google Sheet</span>
              {isSheetConnected && sheetMeta && (
                <span className="text-xs font-normal text-[#556877]">
                  · {sheetMeta.spreadsheetTitle} ({sheetMeta.sheetTitle})
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-[#556877]">
              {needsAuth
                ? 'Đăng nhập bằng tài khoản Google để đọc danh sách và ghi trực tiếp vào Google Sheet khi bấm "Thêm vào danh sách".'
                : sheetUrl
                  ? `Đang kết nối với tài khoản ${googleUserEmail || 'Google'}. Mọi dữ liệu thêm mới sẽ ghi thẳng vào Google Sheet.`
                  : `Đã đăng nhập (${googleUserEmail}). Hãy dán link Google Sheet có sẵn hoặc tạo Sheet mới để bắt đầu lưu trực tiếp.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {needsAuth ? (
              <GoogleSignInButton
                onClick={() => void onGoogleLogin()}
                disabled={isLoggingIn}
              />
            ) : (
              <>
                {sheetMeta && sheetMeta.allTabs.length > 1 && (
                  <select
                    aria-label="Chọn trang tính (tab) Google Sheet"
                    value={sheetMeta.sheetTitle}
                    onChange={(e) => onSelectSheetTab(e.target.value)}
                    className="h-10 rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-3 text-xs font-medium text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                  >
                    {sheetMeta.allTabs.map((t) => (
                      <option key={t.sheetId} value={t.title}>
                        Tab: {t.title}
                      </option>
                    ))}
                  </select>
                )}

                {!sheetUrl && (
                  <button
                    type="button"
                    disabled={isSyncingSheet}
                    onClick={() => void handleCreateSheetClick()}
                    className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F8C7D] px-3.5 text-sm font-medium text-white transition-colors hover:bg-[#0C7568] disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    {isSyncingSheet ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <FilePlus2 className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>Tạo Google Sheet mới</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void onGoogleLogout()}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#556877] transition-colors hover:bg-[#EFF5F7] hover:text-[#16232E] whitespace-nowrap shrink-0"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Đăng xuất</span>
                </button>
              </>
            )}
          </div>
        </div>

        {sheetSyncError && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-lg border border-[#F2C7C1] bg-[#FDF2F0] px-4 py-3 text-xs text-[#C93B2B]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{sheetSyncError}</span>
          </div>
        )}

        <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-wide text-[#556877]">Dữ liệu trực tiếp</p>
            <h2 id="recent-heading" className="mt-1 text-xl font-semibold text-[#16232E]">
              Doanh nghiệp đã lưu trong Google Sheet ({customers.length})
            </h2>
            <p className="mt-1 text-sm text-[#556877]">
              {isSheetConnected
                ? `Đang hiển thị toàn bộ ${customers.length} doanh nghiệp thực tế từ tab "${sheetMeta?.sheetTitle || 'Khách hàng'}" trên Google Sheet.`
                : needsAuth
                  ? 'Đăng nhập tài khoản Google ở trên để tải và hiển thị danh sách doanh nghiệp thực tế từ Google Sheet.'
                  : 'Dán link Google Sheet có sẵn hoặc tạo Sheet mới ở trên để hiển thị dữ liệu thực tế.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8496A4]"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Lọc danh sách doanh nghiệp"
                placeholder="Lọc theo MST hoặc tên…"
                value={listFilter}
                onChange={(e) => setListFilter(e.target.value)}
                className="h-10 w-60 rounded-lg border border-[#DCE6EA] bg-white pl-9 pr-3 text-sm text-[#16232E] placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={isRefreshing || isSyncingSheet}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#DCE6EA] bg-white px-3.5 text-sm font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`h-4 w-4 text-[#556877] ${
                  isRefreshing || isSyncingSheet ? 'animate-spin' : ''
                }`}
                aria-hidden="true"
              />
              <span>Làm mới</span>
            </button>

            {sheetUrl ? (
              <div className="inline-flex items-center gap-1.5">
                <a
                  href={sheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F8C7D] px-3.5 text-sm font-medium text-white transition-colors hover:bg-[#0C7568] whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                  <span>Mở Google Sheet</span>
                  <ExternalLink className="h-3.5 w-3.5 opacity-85" aria-hidden="true" />
                </a>
                <button
                  type="button"
                  title="Đổi link Google Sheet"
                  aria-label="Đổi link Google Sheet"
                  onClick={() => {
                    setSheetInput(sheetUrl);
                    setIsEditingSheet((v) => !v);
                  }}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#DCE6EA] bg-white text-[#556877] transition-colors hover:bg-[#EFF5F7] hover:text-[#16232E]"
                >
                  <Link2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSheetInput('');
                  setIsEditingSheet((v) => !v);
                }}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#0F8C7D] bg-[#EBF7F5] px-3.5 text-sm font-medium text-[#0F8C7D] transition-colors hover:bg-[#D8F0EC] whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                <span>Mở Google Sheet</span>
              </button>
            )}
          </div>
        </div>

        {isEditingSheet && (
          <form
            onSubmit={handleSaveSheetUrlSubmit}
            className="mb-4 flex flex-col gap-3 rounded-xl border border-[#DCE6EA] bg-white p-4 sm:flex-row sm:items-center"
          >
            <div className="flex-1">
              <label htmlFor="google-sheet-url" className="block text-xs font-medium text-[#556877]">
                Đường dẫn Google Sheet danh sách khách hàng
              </label>
              <input
                id="google-sheet-url"
                type="url"
                placeholder="Dán link Google Sheet (https://docs.google.com/spreadsheets/d/...)"
                value={sheetInput}
                onChange={(e) => setSheetInput(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-[#F6FAFB] px-3 text-sm text-[#16232E] placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:pt-5">
              <button
                type="submit"
                className="inline-flex h-10 items-center rounded-lg bg-[#0F8C7D] px-4 text-sm font-medium text-white transition-colors hover:bg-[#0C7568] whitespace-nowrap shrink-0"
              >
                Lưu link
              </button>
              <button
                type="button"
                onClick={() => void handleCreateSheetClick()}
                disabled={isSyncingSheet}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-3.5 text-sm font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
              >
                <FilePlus2 className="h-3.5 w-3.5 text-[#0F8C7D]" aria-hidden="true" />
                <span>Tạo Sheet mới tự động</span>
              </button>
              <button
                type="button"
                onClick={() => setIsEditingSheet(false)}
                className="inline-flex h-10 items-center rounded-lg px-3 text-sm font-medium text-[#556877] hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
              >
                Đóng
              </button>
            </div>
          </form>
        )}

        {filteredCustomers.length > 0 ? (
          <div className="overflow-x-auto rounded-xl border border-[#DCE6EA] bg-white">
            <table className="w-full min-w-[1220px] border-collapse text-left text-sm">
              <thead className="border-b border-[#DCE6EA] bg-[#EFF5F7] text-xs font-semibold text-[#556877]">
                <tr>
                  <th scope="col" className="whitespace-nowrap px-4 py-3">
                    Dòng
                  </th>
                  <th scope="col" className="whitespace-nowrap px-4 py-3">
                    Ngày thêm
                  </th>
                  <th scope="col" className="whitespace-nowrap px-4 py-3">
                    Người thêm
                  </th>
                  <th scope="col" className="whitespace-nowrap px-4 py-3">
                    Mã số thuế
                  </th>
                  <th scope="col" className="whitespace-nowrap px-4 py-3">
                    Tên công ty
                  </th>
                  <th scope="col" className="whitespace-nowrap px-4 py-3">
                    Địa chỉ công ty
                  </th>
                  <th scope="col" className="whitespace-nowrap px-4 py-3">
                    SĐT
                  </th>
                  <th scope="col" className="whitespace-nowrap px-4 py-3">
                    Email
                  </th>
                  <th scope="col" className="whitespace-nowrap px-4 py-3 text-right">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredCustomers.map((c) => (
                  <tr
                    key={c.id}
                    className="border-t border-[#DCE6EA] transition-colors hover:bg-[#F6FAFB]"
                  >
                    <td className="px-4 py-3 font-mono text-xs text-[#556877] tabular-nums">
                      {c.rowNumber}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-[#556877] tabular-nums">
                      {c.dateAdded}
                    </td>
                    <td className="max-w-44 truncate px-4 py-3 text-xs text-[#556877]">
                      {c.addedBy || '—'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono font-medium text-[#16232E] tabular-nums">
                      {c.taxCode}
                    </td>
                    <td className="max-w-64 px-4 py-3 font-medium text-[#16232E]">
                      <span className="line-clamp-2">{c.companyName}</span>
                    </td>
                    <td className="max-w-72 px-4 py-3 text-[#556877]">
                      <span className="line-clamp-2">{c.address || '—'}</span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-[#16232E] tabular-nums">
                      {c.phone || '—'}
                    </td>
                    <td className="max-w-52 truncate px-4 py-3 text-xs text-[#556877]">
                      {c.email || '—'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          title="Sao chép dòng cho Google Sheet"
                          onClick={() => void copyRowToClipboard(c)}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
                        >
                          <Copy className="h-3.5 w-3.5 text-[#556877]" aria-hidden="true" />
                          <span>Chép</span>
                        </button>
                        <button
                          type="button"
                          title="Lập báo giá cho khách hàng này"
                          onClick={() => onUseCustomerForQuote(c)}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-[#DCE6EA] bg-[#EBF7F5] px-2.5 text-xs font-medium text-[#0F8C7D] transition-colors hover:bg-[#D8F0EC] whitespace-nowrap shrink-0"
                        >
                          <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Báo giá</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Xóa ${c.companyName}`}
                          title="Xóa khỏi danh sách"
                          onClick={() => setDeleteTarget(c)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-transparent text-[#556877] transition-colors hover:border-[#F2C7C1] hover:bg-[#FDF2F0] hover:text-[#C93B2B]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="rounded-xl border border-[#DCE6EA] bg-white px-6 py-12 text-center">
            <p className="text-sm font-medium text-[#16232E]">
              {listFilter.trim()
                ? 'Không tìm thấy doanh nghiệp phù hợp với từ khóa lọc.'
                : isSyncingSheet
                  ? 'Đang tải dữ liệu thực tế từ Google Sheet…'
                  : needsAuth
                    ? 'Chưa kết nối tài khoản Google.'
                    : !sheetUrl
                      ? 'Chưa liên kết bảng tính Google Sheet.'
                      : 'Google Sheet hiện chưa có doanh nghiệp nào.'}
            </p>
            <p className="mt-1 text-xs text-[#556877]">
              {listFilter.trim()
                ? 'Thử xóa bộ lọc hoặc nhập lại mã số thuế / tên công ty.'
                : needsAuth
                  ? 'Đăng nhập Google để hiển thị toàn bộ doanh nghiệp thực tế đã lưu trong Google Sheet của bạn.'
                  : !sheetUrl
                    ? 'Dán đường dẫn Google Sheet có sẵn hoặc tạo một bảng tính mới để bắt đầu đồng bộ.'
                    : 'Hãy nhập mã số thuế ở phía trên để tra cứu và lưu vào Google Sheet.'}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              {listFilter.trim() ? (
                <button
                  type="button"
                  onClick={() => setListFilter('')}
                  className="inline-flex h-10 items-center rounded-lg border border-[#DCE6EA] bg-white px-4 text-sm font-medium text-[#16232E] hover:bg-[#EFF5F7]"
                >
                  Xóa bộ lọc
                </button>
              ) : needsAuth ? (
                <GoogleSignInButton
                  onClick={() => void onGoogleLogin()}
                  disabled={isLoggingIn}
                />
              ) : !sheetUrl ? (
                <>
                  <button
                    type="button"
                    disabled={isSyncingSheet}
                    onClick={() => void handleCreateSheetClick()}
                    className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F8C7D] px-4 text-sm font-medium text-white hover:bg-[#0C7568]"
                  >
                    <FilePlus2 className="h-4 w-4" aria-hidden="true" />
                    <span>Tạo Google Sheet mới</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSheetInput('');
                      setIsEditingSheet(true);
                    }}
                    className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#DCE6EA] bg-white px-4 text-sm font-medium text-[#16232E] hover:bg-[#EFF5F7]"
                  >
                    <Link2 className="h-4 w-4 text-[#0F8C7D]" aria-hidden="true" />
                    <span>Dán link Sheet có sẵn</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => inputRef.current?.focus()}
                  className="inline-flex h-10 items-center rounded-lg bg-[#0F8C7D] px-4 text-sm font-medium text-white hover:bg-[#0C7568]"
                >
                  Tra cứu mã số thuế đầu tiên
                </button>
              )}
            </div>
          </div>
        )}

        <p className="mt-4 flex items-start gap-2 text-xs leading-5 text-[#556877]">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Dữ liệu pháp nhân kết nối trực tiếp từ API công khai VietQR (Cục Thuế). Sau khi đăng nhập Google và liên kết bảng tính, nút Thêm vào danh sách sẽ ghi thẳng vào Google Sheet của bạn.
          </span>
        </p>
      </section>

      {/* Confirmation Modal: Update Existing Row in Google Sheet */}
      <ConfirmModal
        open={Boolean(duplicateConfirm)}
        title="Cập nhật thông tin dòng hiện có"
        description={
          duplicateConfirm
            ? `MST ${duplicateConfirm.existing.taxCode} đang nằm ở dòng #${duplicateConfirm.existing.rowNumber} (người quản lý: ${duplicateConfirm.existing.addedBy || 'chưa rõ'}). Xác nhận cập nhật SĐT, email hoặc thông tin mới vào dòng này?`
            : ''
        }
        confirmLabel={
          duplicateConfirm
            ? `Cập nhật dòng #${duplicateConfirm.existing.rowNumber}`
            : 'Cập nhật'
        }
        busy={modalBusy}
        onConfirm={() => void handleConfirmOverwriteDuplicate()}
        onCancel={() => setDuplicateConfirm(null)}
      />

      {/* Confirmation Modal: Delete Row from Google Sheet or Local List */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        variant="danger"
        title={
          deleteTarget?.id.startsWith('gs-')
            ? 'Xác nhận xóa dòng trên Google Sheet'
            : 'Xác nhận xóa doanh nghiệp'
        }
        description={
          deleteTarget
            ? deleteTarget.id.startsWith('gs-')
              ? `Bạn có chắc muốn xóa dòng #${deleteTarget.rowNumber} ("${deleteTarget.companyName}" — MST ${deleteTarget.taxCode}) khỏi Google Sheet không? Thao tác này sẽ xóa trực tiếp hàng dữ liệu trên trang tính.`
              : `Xóa "${deleteTarget.companyName}" khỏi danh sách trình duyệt?`
            : ''
        }
        confirmLabel={deleteTarget?.id.startsWith('gs-') ? 'Xóa khỏi Google Sheet' : 'Xóa'}
        busy={modalBusy}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
