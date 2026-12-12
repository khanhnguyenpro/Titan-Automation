import type { User } from 'firebase/auth';
import { useCallback, useEffect, useRef, useState } from 'react';
import { QuotationTab } from './components/QuotationTab';
import { TaxLookupTab, type SaveCustomerResult } from './components/TaxLookupTab';
import { TopBar, type ActiveTab } from './components/TopBar';
import {
  clearCachedAccessToken,
  googleSignIn,
  initAuth,
  logoutGoogle,
} from './services/googleAuth';
import {
  appendCustomerToSheet,
  createCustomerSpreadsheet,
  deleteCustomerRowFromSheet,
  fetchCustomersFromSheet,
  SheetsAuthError,
  updateCustomerRowInSheet,
  type SheetMetadata,
} from './services/googleSheets';
import {
  getDailyQuoteSequence,
  incrementDailyQuoteSequence,
  loadGoogleSheetTab,
  loadGoogleSheetUrl,
  loadSavedCustomers,
  loadSellerProfile,
  saveCustomersToStorage,
  saveGoogleSheetTab,
  saveGoogleSheetUrl,
  saveSellerProfile,
} from './services/taxLookup';
import type { QuotationDraft, SavedCustomer, SellerProfile } from './types/business';
import {
  buildQuotationCode,
  downloadCustomersCsv,
  formatIsoToday,
  formatIsoToYyMmDd,
  isSameTaxCode,
} from './utils/vietnameseMoney';
import { exportElementToA4Pdf } from './utils/exportQuotationPdf';

export default function App() {
  const customersSectionRef = useRef<HTMLElement | null>(null);
  const printSheetRef = useRef<HTMLElement | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('lookup');
  const [customers, setCustomers] = useState<SavedCustomer[]>(() => loadSavedCustomers());
  const [seller, setSeller] = useState<SellerProfile>(() => loadSellerProfile());

  // Google Auth & Google Sheets state (token kept strictly in memory)
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [needsAuth, setNeedsAuth] = useState<boolean>(true);
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);

  const [sheetUrl, setSheetUrl] = useState<string>(() => loadGoogleSheetUrl());
  const [selectedSheetTab, setSelectedSheetTab] = useState<string>(() => loadGoogleSheetTab());
  const [sheetMeta, setSheetMeta] = useState<SheetMetadata | null>(null);
  const [isSyncingSheet, setIsSyncingSheet] = useState<boolean>(false);
  const [sheetSyncError, setSheetSyncError] = useState<string | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [pdfStatus, setPdfStatus] = useState<{
    kind: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const [quoteDraft, setQuoteDraft] = useState<QuotationDraft>(() => {
    const todayIso = formatIsoToday();
    const initialCustomerName = 'TẬP ĐOÀN CÔNG NGHIỆP - VIỄN THÔNG QUÂN ĐỘI';
    const seq = getDailyQuoteSequence(formatIsoToYyMmDd(todayIso));
    return {
      quoteNumber: buildQuotationCode(initialCustomerName, todayIso, seq),
      quoteDate: todayIso,
      validDays: 15,
      vatRate: 8,
      notes:
        'Giá đã bao gồm chi phí vận chuyển nội thành. Thời gian giao hàng 1–3 ngày làm việc sau khi xác nhận đơn.',
      customerId: null,
      customerName: initialCustomerName,
      customerTaxCode: '0100109106',
      customerAddress: 'Số 5, Phố Nguyễn Hữu An, Phường Cầu Giấy, TP Hà Nội',
      customerPhone: '024 6255 6789',
      customerEmail: 'lienhe@viettel.com.vn',
      items: [
        {
          id: 'init-1',
          name: 'Tấm ốp nhôm nhựa Alu PVDF ngoài trời 4mm (1220x2440mm)',
          unit: 'Tấm',
          quantity: 20,
          unitPrice: 785000,
        },
        {
          id: 'init-2',
          name: 'Keo dán Alu chuyên dụng & vật tư phụ lắp đặt',
          unit: 'Bộ',
          quantity: 5,
          unitPrice: 240000,
        },
      ],
    };
  });

  const syncFromGoogleSheet = useCallback(
    async (
      urlOverride?: string,
      tokenOverride?: string,
      tabOverride?: string
    ): Promise<boolean> => {
      const targetUrl = urlOverride ?? sheetUrl;
      const targetToken = tokenOverride ?? accessToken;
      const targetTab = tabOverride ?? selectedSheetTab;

      if (!targetUrl || !targetToken) {
        return false;
      }

      setIsSyncingSheet(true);
      setSheetSyncError(null);
      try {
        const res = await fetchCustomersFromSheet(
          targetUrl,
          targetToken,
          targetTab || undefined
        );
        setSheetMeta(res.metadata);
        setSelectedSheetTab(res.metadata.sheetTitle);
        saveGoogleSheetTab(res.metadata.sheetTitle);
        setCustomers(res.customers);
        return true;
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          clearCachedAccessToken();
          setAccessToken(null);
          setNeedsAuth(true);
        }
        setSheetSyncError(
          err instanceof Error ? err.message : 'Không tải được dữ liệu từ Google Sheet.'
        );
        return false;
      } finally {
        setIsSyncingSheet(false);
      }
    },
    [accessToken, selectedSheetTab, sheetUrl]
  );

  useEffect(() => {
    const unsubscribe = initAuth(
      (user, token) => {
        setGoogleUser(user);
        setAccessToken(token);
        setNeedsAuth(false);
      },
      (user) => {
        setGoogleUser(user);
        setAccessToken(null);
        setNeedsAuth(true);
      }
    );
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (accessToken && sheetUrl) {
      void syncFromGoogleSheet(sheetUrl, accessToken, selectedSheetTab);
    }
  }, [accessToken, sheetUrl, selectedSheetTab, syncFromGoogleSheet]);

  async function handleGoogleLogin(): Promise<{ user: User; accessToken: string } | null> {
    setIsLoggingIn(true);
    setSheetSyncError(null);
    try {
      const result = await googleSignIn();
      setGoogleUser(result.user);
      setAccessToken(result.accessToken);
      setNeedsAuth(false);
      return result;
    } catch (err) {
      setSheetSyncError(
        err instanceof Error ? err.message : 'Đăng nhập Google chưa thành công. Vui lòng thử lại.'
      );
      return null;
    } finally {
      setIsLoggingIn(false);
    }
  }

  async function handleGoogleLogout(): Promise<void> {
    await logoutGoogle();
    setGoogleUser(null);
    setAccessToken(null);
    setNeedsAuth(true);
    setSheetMeta(null);
    setCustomers(loadSavedCustomers());
  }

  async function handleCreateNewGoogleSheet(): Promise<string | null> {
    let token = accessToken;
    if (!token) {
      const authRes = await handleGoogleLogin();
      if (!authRes) return null;
      token = authRes.accessToken;
    }

    setIsSyncingSheet(true);
    setSheetSyncError(null);
    try {
      const created = await createCustomerSpreadsheet(token);
      saveGoogleSheetUrl(created.spreadsheetUrl);
      saveGoogleSheetTab(created.sheetTitle);
      setSheetUrl(created.spreadsheetUrl);
      setSelectedSheetTab(created.sheetTitle);
      await syncFromGoogleSheet(created.spreadsheetUrl, token, created.sheetTitle);
      return created.spreadsheetUrl;
    } catch (err) {
      if (err instanceof SheetsAuthError) {
        clearCachedAccessToken();
        setAccessToken(null);
        setNeedsAuth(true);
      }
      setSheetSyncError(
        err instanceof Error ? err.message : 'Không tạo được Google Sheet mới.'
      );
      return null;
    } finally {
      setIsSyncingSheet(false);
    }
  }

  function handleSaveSheetUrlConfig(nextUrl: string, nextTab?: string) {
    saveGoogleSheetUrl(nextUrl);
    setSheetUrl(nextUrl);
    if (!nextUrl) {
      setSheetMeta(null);
      setSelectedSheetTab('');
      saveGoogleSheetTab('');
      setCustomers(loadSavedCustomers());
      return;
    }
    const tabToUse = nextTab ?? '';
    setSelectedSheetTab(tabToUse);
    saveGoogleSheetTab(tabToUse);
    if (accessToken) {
      void syncFromGoogleSheet(nextUrl, accessToken, tabToUse);
    }
  }

  function saveCustomerLocally(input: Omit<SavedCustomer, 'id' | 'rowNumber'>): SavedCustomer {
    const existingIdx = customers.findIndex((c) => c.taxCode === input.taxCode);
    const maxRow = customers.reduce((m, c) => Math.max(m, c.rowNumber), 100);

    let savedRecord: SavedCustomer;
    let nextList: SavedCustomer[];

    if (existingIdx >= 0) {
      savedRecord = {
        ...customers[existingIdx],
        ...input,
      };
      nextList = [savedRecord, ...customers.filter((_, i) => i !== existingIdx)];
    } else {
      savedRecord = {
        ...input,
        id: `cust-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        rowNumber: maxRow + 1,
      };
      nextList = [savedRecord, ...customers];
    }

    setCustomers(nextList);
    saveCustomersToStorage(nextList);
    return savedRecord;
  }

  async function checkTaxCodeInSheet(taxCode: string): Promise<SavedCustomer | null> {
    if (accessToken && sheetUrl) {
      setIsSyncingSheet(true);
      setSheetSyncError(null);
      try {
        const res = await fetchCustomersFromSheet(
          sheetUrl,
          accessToken,
          selectedSheetTab || undefined
        );
        setSheetMeta(res.metadata);
        setSelectedSheetTab(res.metadata.sheetTitle);
        saveGoogleSheetTab(res.metadata.sheetTitle);
        setCustomers(res.customers);
        return res.customers.find((c) => isSameTaxCode(c.taxCode, taxCode)) ?? null;
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          clearCachedAccessToken();
          setAccessToken(null);
          setNeedsAuth(true);
        }
        setSheetSyncError(
          err instanceof Error
            ? err.message
            : 'Không kiểm tra được dữ liệu trùng lặp trên Google Sheet.'
        );
        return customers.find((c) => isSameTaxCode(c.taxCode, taxCode)) ?? null;
      } finally {
        setIsSyncingSheet(false);
      }
    }

    return customers.find((c) => isSameTaxCode(c.taxCode, taxCode)) ?? null;
  }

  async function handleSaveCustomer(
    input: Omit<SavedCustomer, 'id' | 'rowNumber'>,
    options?: { overwriteRowNumber?: number }
  ): Promise<SaveCustomerResult> {
    if (!accessToken || !sheetUrl) {
      const existingLocal = customers.find((c) => isSameTaxCode(c.taxCode, input.taxCode));
      if (existingLocal && !options?.overwriteRowNumber) {
        return {
          status: 'duplicate_blocked',
          existingCustomer: existingLocal,
        };
      }
      const localSaved = saveCustomerLocally(input);
      return {
        status: 'local_only',
        customer: localSaved,
        reason: !accessToken ? 'needs_auth' : 'needs_sheet',
      };
    }

    setIsSyncingSheet(true);
    setSheetSyncError(null);
    try {
      // Live check against Google Sheet right before writing so duplicates can never be inserted
      const liveSheet = await fetchCustomersFromSheet(
        sheetUrl,
        accessToken,
        selectedSheetTab || undefined
      );
      setSheetMeta(liveSheet.metadata);
      setSelectedSheetTab(liveSheet.metadata.sheetTitle);
      saveGoogleSheetTab(liveSheet.metadata.sheetTitle);
      setCustomers(liveSheet.customers);

      if (options?.overwriteRowNumber) {
        await updateCustomerRowInSheet({
          spreadsheetId: liveSheet.metadata.spreadsheetId,
          sheetId: liveSheet.metadata.sheetId,
          sheetTitle: liveSheet.metadata.sheetTitle,
          rowNumber: options.overwriteRowNumber,
          accessToken,
          row: {
            dateAdded: input.dateAdded,
            addedBy: input.addedBy,
            taxCode: input.taxCode,
            companyName: input.companyName,
            address: input.address,
            phone: input.phone,
            email: input.email,
          },
        });
        await syncFromGoogleSheet(sheetUrl, accessToken, liveSheet.metadata.sheetTitle);
        return {
          status: 'updated_sheet',
          rowNumber: options.overwriteRowNumber,
          sheetTitle: liveSheet.metadata.sheetTitle,
        };
      }

      const existingInSheet = liveSheet.customers.find((c) =>
        isSameTaxCode(c.taxCode, input.taxCode)
      );
      if (existingInSheet) {
        return {
          status: 'duplicate_blocked',
          existingCustomer: existingInSheet,
        };
      }

      const appended = await appendCustomerToSheet({
        spreadsheetUrlOrId: sheetUrl,
        accessToken,
        preferredSheetTitle: liveSheet.metadata.sheetTitle,
        row: {
          dateAdded: input.dateAdded,
          addedBy: input.addedBy,
          taxCode: input.taxCode,
          companyName: input.companyName,
          address: input.address,
          phone: input.phone,
          email: input.email,
        },
      });
      await syncFromGoogleSheet(sheetUrl, accessToken, appended.metadata.sheetTitle);
      return {
        status: 'appended_sheet',
        rowNumber: appended.appendedRowNumber,
        sheetTitle: appended.metadata.sheetTitle,
      };
    } catch (err) {
      if (err instanceof SheetsAuthError) {
        clearCachedAccessToken();
        setAccessToken(null);
        setNeedsAuth(true);
      }
      const message =
        err instanceof Error ? err.message : 'Không ghi được dữ liệu lên Google Sheet.';
      setSheetSyncError(message);
      return {
        status: 'error',
        message,
      };
    } finally {
      setIsSyncingSheet(false);
    }
  }

  async function handleDeleteCustomer(customer: SavedCustomer): Promise<boolean> {
    if (accessToken && sheetMeta && customer.id.startsWith('gs-')) {
      setIsSyncingSheet(true);
      setSheetSyncError(null);
      try {
        await deleteCustomerRowFromSheet({
          spreadsheetId: sheetMeta.spreadsheetId,
          sheetId: sheetMeta.sheetId,
          rowNumber: customer.rowNumber,
          accessToken,
        });
        await syncFromGoogleSheet(sheetUrl, accessToken, sheetMeta.sheetTitle);
        return true;
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          clearCachedAccessToken();
          setAccessToken(null);
          setNeedsAuth(true);
        }
        setSheetSyncError(
          err instanceof Error ? err.message : 'Không xóa được dòng trên Google Sheet.'
        );
        return false;
      } finally {
        setIsSyncingSheet(false);
      }
    }

    setCustomers((prev) => {
      const next = prev.filter((c) => c.id !== customer.id);
      saveCustomersToStorage(next);
      return next;
    });
    return true;
  }

  async function handleRefreshCustomers() {
    if (accessToken && sheetUrl) {
      await syncFromGoogleSheet();
    } else {
      setCustomers(loadSavedCustomers());
    }
  }

  function handleUpdateSeller(next: SellerProfile) {
    setSeller(next);
    saveSellerProfile(next);
  }

  function handleUseCustomerForQuote(customer: {
    id?: string;
    taxCode: string;
    companyName: string;
    address: string;
    phone: string;
    email: string;
  }) {
    setQuoteDraft((prev) => {
      const seq = getDailyQuoteSequence(formatIsoToYyMmDd(prev.quoteDate));
      return {
        ...prev,
        quoteNumber: buildQuotationCode(customer.companyName, prev.quoteDate, seq),
        customerId: customer.id ?? null,
        customerName: customer.companyName,
        customerTaxCode: customer.taxCode,
        customerAddress: customer.address,
        customerPhone: customer.phone || customer.email,
        customerEmail: customer.email,
      };
    });
    setActiveTab('quotation');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleJumpToCustomers() {
    setActiveTab('lookup');
    window.setTimeout(() => {
      customersSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  }

  async function handleExportQuotationPdf() {
    const targetEl = printSheetRef.current;
    if (!targetEl) {
      setPdfStatus({
        kind: 'error',
        text: 'Không tìm thấy khung xem trước báo giá để xuất PDF.',
      });
      return;
    }

    setIsExportingPdf(true);
    setPdfStatus(null);
    try {
      const fileName = await exportElementToA4Pdf(targetEl, quoteDraft.quoteNumber);
      setPdfStatus({
        kind: 'success',
        text: `Đã xuất và tải xuống file "${fileName}".`,
      });
    } catch (err) {
      setPdfStatus({
        kind: 'error',
        text:
          err instanceof Error
            ? `Không thể xuất PDF (${err.message}). Bạn có thể thử nút In trang.`
            : 'Không thể xuất PDF lúc này. Vui lòng thử lại.',
      });
    } finally {
      setIsExportingPdf(false);
    }
  }

  function handlePrintQuotationPage() {
    window.print();
    if (window.self !== window.top) {
      setPdfStatus({
        kind: 'info',
        text: 'Nếu trình duyệt xem trước chặn hộp thoại in của window.print(), bạn hãy bấm nút "Xuất PDF" để tải file PDF về máy rồi mở in.',
      });
    }
  }

  function handleTopBarAction() {
    if (activeTab === 'lookup') {
      downloadCustomersCsv(customers);
    } else {
      void handleExportQuotationPdf();
    }
  }

  function handleNewQuoteNumber() {
    setQuoteDraft((prev) => {
      const targetDate = prev.quoteDate || formatIsoToday();
      const nextSeq = incrementDailyQuoteSequence(formatIsoToYyMmDd(targetDate));
      return {
        ...prev,
        quoteDate: targetDate,
        quoteNumber: buildQuotationCode(prev.customerName, targetDate, nextSeq),
      };
    });
  }

  return (
    <div className="min-h-screen bg-[#F6FAFB] text-[#16232E]">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onJumpToCustomers={handleJumpToCustomers}
        onPrimaryAction={handleTopBarAction}
        customerCount={customers.length}
        isExportingPdf={isExportingPdf}
      />

      <main>
        {activeTab === 'lookup' ? (
          <TaxLookupTab
            customers={customers}
            googleUserEmail={googleUser?.email || null}
            needsAuth={needsAuth}
            isLoggingIn={isLoggingIn}
            sheetUrl={sheetUrl}
            sheetMeta={sheetMeta}
            isSyncingSheet={isSyncingSheet}
            sheetSyncError={sheetSyncError}
            onGoogleLogin={handleGoogleLogin}
            onGoogleLogout={handleGoogleLogout}
            onSaveSheetUrl={handleSaveSheetUrlConfig}
            onCreateNewSheet={handleCreateNewGoogleSheet}
            onSelectSheetTab={(tab) => {
              setSelectedSheetTab(tab);
              saveGoogleSheetTab(tab);
              if (accessToken && sheetUrl) {
                void syncFromGoogleSheet(sheetUrl, accessToken, tab);
              }
            }}
            onCheckExistingTaxCode={checkTaxCodeInSheet}
            onSaveCustomer={handleSaveCustomer}
            onDeleteCustomer={handleDeleteCustomer}
            onRefreshCustomers={handleRefreshCustomers}
            onUseCustomerForQuote={handleUseCustomerForQuote}
            customersSectionRef={customersSectionRef}
          />
        ) : (
          <QuotationTab
            customers={customers}
            seller={seller}
            onUpdateSeller={handleUpdateSeller}
            draft={quoteDraft}
            onUpdateDraft={setQuoteDraft}
            printSheetRef={printSheetRef}
            isExportingPdf={isExportingPdf}
            pdfStatus={pdfStatus}
            onExportPdf={() => void handleExportQuotationPdf()}
            onPrintPage={handlePrintQuotationPage}
            onNewQuoteNumber={handleNewQuoteNumber}
          />
        )}
      </main>
    </div>
  );
}
