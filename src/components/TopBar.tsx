import { Download, FileDown, Loader2 } from 'lucide-react';

export type ActiveTab = 'lookup' | 'quotation';

interface TopBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onJumpToCustomers: () => void;
  onPrimaryAction: () => void;
  customerCount: number;
  isExportingPdf?: boolean;
}

export function TopBar({
  activeTab,
  onSelectTab,
  onJumpToCustomers,
  onPrimaryAction,
  customerCount,
  isExportingPdf = false,
}: TopBarProps) {
  return (
    <header className="no-print sticky top-0 z-30 border-b border-[#DCE6EA] bg-[#FFFFFF]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-screen-2xl items-center justify-between gap-8 px-4 py-3.5 sm:px-7">
        {/* Zone 1: Single-element Brand Wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('lookup')}
          className="text-left text-lg font-bold tracking-tight text-[#16232E] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0F8C7D]"
        >
          Titan Team
        </button>

        {/* Zone 2: Clean Single-Line Text Navigation */}
        <nav aria-label="Điều hướng chính" className="flex items-center gap-6 overflow-x-auto">
          <button
            type="button"
            onClick={() => onSelectTab('lookup')}
            className={`relative py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0F8C7D] ${
              activeTab === 'lookup'
                ? 'text-[#0F8C7D]'
                : 'text-[#556877] hover:text-[#16232E]'
            }`}
          >
            Tra cứu MST
            {activeTab === 'lookup' && (
              <span className="absolute inset-x-0 -bottom-[15px] h-0.5 bg-[#0F8C7D]" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={onJumpToCustomers}
            className="py-1.5 text-sm font-medium text-[#556877] transition-colors hover:text-[#16232E] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0F8C7D]"
          >
            Danh sách lưu ({customerCount})
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('quotation')}
            className={`relative py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0F8C7D] ${
              activeTab === 'quotation'
                ? 'text-[#0F8C7D]'
                : 'text-[#556877] hover:text-[#16232E]'
            }`}
          >
            Báo giá
            {activeTab === 'quotation' && (
              <span className="absolute inset-x-0 -bottom-[15px] h-0.5 bg-[#0F8C7D]" aria-hidden="true" />
            )}
          </button>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            disabled={activeTab === 'quotation' && isExportingPdf}
            onClick={onPrimaryAction}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F8C7D] px-4 text-sm font-medium text-white transition-colors hover:bg-[#0C7568] disabled:opacity-65 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F8C7D]"
          >
            {activeTab === 'lookup' ? (
              <>
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Xuất CSV</span>
              </>
            ) : isExportingPdf ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
                <span>Đang xuất PDF…</span>
              </>
            ) : (
              <>
                <FileDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Xuất PDF</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
