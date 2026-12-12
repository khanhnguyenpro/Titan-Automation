import type { SavedCustomer } from '../types/business';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export const SHEET_HEADERS = [
  'Ngày thêm',
  'User thêm',
  'Mã số thuế',
  'Tên công ty',
  'Địa chỉ công ty',
  'Số điện thoại công ty',
  'Email công ty',
];

export interface SheetMetadata {
  spreadsheetId: string;
  spreadsheetTitle: string;
  sheetId: number;
  sheetTitle: string;
  allTabs: Array<{ sheetId: number; title: string }>;
}

export class SheetsAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SheetsAuthError';
  }
}

export function extractSpreadsheetId(urlOrId: string): string | null {
  const trimmed = urlOrId.trim();
  if (!trimmed) return null;
  const urlMatch = /\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/.exec(trimmed);
  if (urlMatch?.[1]) return urlMatch[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) return trimmed;
  return null;
}

export function extractSheetGid(url: string): number | null {
  const match = /[?#&]gid=(\d+)/.exec(url);
  if (!match?.[1]) return null;
  const gid = Number.parseInt(match[1], 10);
  return Number.isFinite(gid) ? gid : null;
}

async function sheetsFetch<T>(url: string, accessToken: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });

  if (response.status === 401) {
    throw new SheetsAuthError('Phiên đăng nhập Google đã hết hạn. Vui lòng đăng nhập lại.');
  }

  if (!response.ok) {
    let detail = `Lỗi Google Sheets (${response.status})`;
    try {
      const errBody = (await response.json()) as { error?: { message?: string } };
      if (errBody.error?.message) {
        detail = errBody.error.message;
      }
    } catch {
      // ignore json parse error
    }
    throw new Error(detail);
  }

  return (await response.json()) as T;
}

export async function getSpreadsheetMetadata(
  spreadsheetUrlOrId: string,
  accessToken: string,
  preferredSheetTitle?: string
): Promise<SheetMetadata> {
  const spreadsheetId = extractSpreadsheetId(spreadsheetUrlOrId);
  if (!spreadsheetId) {
    throw new Error('Link Google Sheet không hợp lệ. Hãy kiểm tra lại đường dẫn.');
  }

  interface RawMeta {
    properties?: { title?: string };
    sheets?: Array<{
      properties?: { sheetId?: number; title?: string };
    }>;
  }

  const meta = await sheetsFetch<RawMeta>(
    `${SHEETS_API_BASE}/${spreadsheetId}?fields=properties.title,sheets.properties(sheetId,title)`,
    accessToken
  );

  const allTabs = (meta.sheets || [])
    .map((s) => ({
      sheetId: s.properties?.sheetId ?? 0,
      title: s.properties?.title || 'Sheet1',
    }))
    .filter((s) => Boolean(s.title));

  if (allTabs.length === 0) {
    throw new Error('Không tìm thấy trang tính (tab) nào trong file Google Sheet này.');
  }

  const targetGid = extractSheetGid(spreadsheetUrlOrId);
  const chosen =
    (preferredSheetTitle && allTabs.find((t) => t.title === preferredSheetTitle)) ||
    (targetGid !== null ? allTabs.find((t) => t.sheetId === targetGid) : undefined) ||
    allTabs[0];

  return {
    spreadsheetId,
    spreadsheetTitle: meta.properties?.title || 'Google Sheet',
    sheetId: chosen.sheetId,
    sheetTitle: chosen.title,
    allTabs,
  };
}

function isHeaderRow(row: string[]): boolean {
  const joined = row.join(' ').toLowerCase();
  return (
    joined.includes('mã số thuế') ||
    joined.includes('tên công ty') ||
    joined.includes('ngày thêm') ||
    joined.includes('tax')
  );
}

export async function fetchCustomersFromSheet(
  spreadsheetUrlOrId: string,
  accessToken: string,
  preferredSheetTitle?: string
): Promise<{ metadata: SheetMetadata; customers: SavedCustomer[]; hasHeader: boolean }> {
  const metadata = await getSpreadsheetMetadata(
    spreadsheetUrlOrId,
    accessToken,
    preferredSheetTitle
  );
  const range = `${metadata.sheetTitle}!A1:G1000`;

  interface RawValues {
    values?: string[][];
  }

  const data = await sheetsFetch<RawValues>(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(range)}`,
    accessToken
  );

  const rawRows = data.values || [];
  if (rawRows.length === 0) {
    return { metadata, customers: [], hasHeader: false };
  }

  const hasHeader = isHeaderRow(rawRows[0]);
  const startIdx = hasHeader ? 1 : 0;

  const customers: SavedCustomer[] = [];
  for (let i = startIdx; i < rawRows.length; i++) {
    const row = rawRows[i];
    if (!row || row.every((cell) => !String(cell || '').trim())) continue;
    customers.push({
      id: `gs-${metadata.sheetId}-${i + 1}`,
      rowNumber: i + 1,
      dateAdded: (row[0] || '').trim(),
      addedBy: (row[1] || '').trim(),
      taxCode: (row[2] || '').trim(),
      companyName: (row[3] || '').trim(),
      address: (row[4] || '').trim(),
      phone: (row[5] || '').trim(),
      email: (row[6] || '').trim(),
    });
  }

  // Show newest rows first
  customers.reverse();
  return { metadata, customers, hasHeader };
}

async function formatTaxAndPhoneColumnsAsText(
  spreadsheetId: string,
  sheetId: number,
  accessToken: string
): Promise<void> {
  try {
    await sheetsFetch(`${SHEETS_API_BASE}/${spreadsheetId}:batchUpdate`, accessToken, {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            repeatCell: {
              range: {
                sheetId,
                startColumnIndex: 2,
                endColumnIndex: 3,
              },
              cell: {
                userEnteredFormat: {
                  numberFormat: {
                    type: 'TEXT',
                  },
                },
              },
              fields: 'userEnteredFormat.numberFormat',
            },
          },
          {
            repeatCell: {
              range: {
                sheetId,
                startColumnIndex: 5,
                endColumnIndex: 6,
              },
              cell: {
                userEnteredFormat: {
                  numberFormat: {
                    type: 'TEXT',
                  },
                },
              },
              fields: 'userEnteredFormat.numberFormat',
            },
          },
        ],
      }),
    });
  } catch {
    // Non-fatal: valueInputOption=RAW already preserves leading zeros
  }
}

export async function appendCustomerToSheet(params: {
  spreadsheetUrlOrId: string;
  accessToken: string;
  preferredSheetTitle?: string;
  row: {
    dateAdded: string;
    addedBy: string;
    taxCode: string;
    companyName: string;
    address: string;
    phone: string;
    email: string;
  };
}): Promise<{ metadata: SheetMetadata; appendedRowNumber: number }> {
  const { metadata, hasHeader, customers } = await fetchCustomersFromSheet(
    params.spreadsheetUrlOrId,
    params.accessToken,
    params.preferredSheetTitle
  );

  // Format Tax Code (col C) and Phone (col F) as Plain Text so leading zeros are preserved
  await formatTaxAndPhoneColumnsAsText(metadata.spreadsheetId, metadata.sheetId, params.accessToken);

  // If sheet is completely empty, write header row first
  if (!hasHeader && customers.length === 0) {
    await sheetsFetch(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
        `${metadata.sheetTitle}!A1:G1`
      )}?valueInputOption=RAW`,
      params.accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [SHEET_HEADERS] }),
      }
    );
  }

  const rowValues = [
    params.row.dateAdded,
    params.row.addedBy,
    params.row.taxCode,
    params.row.companyName,
    params.row.address,
    params.row.phone,
    params.row.email,
  ];

  interface AppendResponse {
    updates?: {
      updatedRange?: string;
    };
  }

  const appendRes = await sheetsFetch<AppendResponse>(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
      `${metadata.sheetTitle}!A:G`
    )}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    params.accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ values: [rowValues] }),
    }
  );

  const rangeMatch = /(\d+)$/.exec(appendRes.updates?.updatedRange || '');
  const appendedRowNumber = rangeMatch ? Number.parseInt(rangeMatch[1], 10) : customers.length + 2;

  return { metadata, appendedRowNumber };
}

export async function updateCustomerRowInSheet(params: {
  spreadsheetId: string;
  sheetId?: number;
  sheetTitle: string;
  rowNumber: number;
  accessToken: string;
  row: {
    dateAdded: string;
    addedBy: string;
    taxCode: string;
    companyName: string;
    address: string;
    phone: string;
    email: string;
  };
}): Promise<void> {
  if (typeof params.sheetId === 'number') {
    await formatTaxAndPhoneColumnsAsText(params.spreadsheetId, params.sheetId, params.accessToken);
  }

  const range = `${params.sheetTitle}!A${params.rowNumber}:G${params.rowNumber}`;
  await sheetsFetch(
    `${SHEETS_API_BASE}/${params.spreadsheetId}/values/${encodeURIComponent(
      range
    )}?valueInputOption=RAW`,
    params.accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({
        values: [
          [
            params.row.dateAdded,
            params.row.addedBy,
            params.row.taxCode,
            params.row.companyName,
            params.row.address,
            params.row.phone,
            params.row.email,
          ],
        ],
      }),
    }
  );
}

export async function deleteCustomerRowFromSheet(params: {
  spreadsheetId: string;
  sheetId: number;
  rowNumber: number;
  accessToken: string;
}): Promise<void> {
  await sheetsFetch(`${SHEETS_API_BASE}/${params.spreadsheetId}:batchUpdate`, params.accessToken, {
    method: 'POST',
    body: JSON.stringify({
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId: params.sheetId,
              dimension: 'ROWS',
              startIndex: params.rowNumber - 1,
              endIndex: params.rowNumber,
            },
          },
        },
      ],
    }),
  });
}

export async function createCustomerSpreadsheet(accessToken: string): Promise<{
  spreadsheetId: string;
  spreadsheetUrl: string;
  sheetTitle: string;
}> {
  interface CreateRes {
    spreadsheetId: string;
    spreadsheetUrl: string;
    sheets?: Array<{ properties?: { sheetId?: number } }>;
  }

  const created = await sheetsFetch<CreateRes>(SHEETS_API_BASE, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: {
        title: 'Danh sách khách hàng - Titan Materials',
      },
      sheets: [
        {
          properties: {
            title: 'Khách hàng',
          },
        },
      ],
    }),
  });

  const createdSheetId = created.sheets?.[0]?.properties?.sheetId ?? 0;
  await formatTaxAndPhoneColumnsAsText(created.spreadsheetId, createdSheetId, accessToken);

  await sheetsFetch(
    `${SHEETS_API_BASE}/${created.spreadsheetId}/values/${encodeURIComponent(
      'Khách hàng!A1:G1'
    )}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: [SHEET_HEADERS] }),
    }
  );

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl,
    sheetTitle: 'Khách hàng',
  };
}
