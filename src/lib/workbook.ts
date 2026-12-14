export type CellValue = string | number | boolean | Date | null;

export interface ParsedSheet {
  name: string;
  tableName: string;
  headers: string[];
  rows: CellValue[][];
}

export interface ParsedWorkbook {
  file: File;
  sheets: ParsedSheet[];
}

const INVALID_TABLE_CHARACTER = /[^A-Za-z0-9_]/g;

export function sanitizeTableName(value: string): string {
  const normalized = value
    .trim()
    .replace(/\s+/g, '_')
    .replace(INVALID_TABLE_CHARACTER, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  const prefixed = /^[A-Za-z]/.test(normalized) ? normalized : `Table_${normalized}`;
  return (prefixed || 'UploadedTable').slice(0, 128);
}

function normalizeHeaders(values: CellValue[]): string[] {
  const seen = new Map<string, number>();

  return values.map((value, index) => {
    const base = String(value ?? '').trim() || `Column_${index + 1}`;
    const count = seen.get(base.toLowerCase()) ?? 0;
    seen.set(base.toLowerCase(), count + 1);
    return count === 0 ? base : `${base}_${count + 1}`;
  });
}

export async function parseWorkbook(file: File): Promise<ParsedWorkbook> {
  const XLSX = await import('xlsx');
  const workbook = XLSX.read(await file.arrayBuffer(), {
    type: 'array',
    cellDates: true,
  });

  const sheets = workbook.SheetNames.map((name) => {
    const worksheet = workbook.Sheets[name];
    const matrix = XLSX.utils.sheet_to_json<CellValue[]>(worksheet, {
      header: 1,
      raw: true,
      defval: null,
      blankrows: false,
    });

    if (matrix.length === 0) {
      return {
        name,
        tableName: sanitizeTableName(name),
        headers: [],
        rows: [],
      };
    }

    const headers = normalizeHeaders(matrix[0]);
    const rows = matrix
      .slice(1)
      .filter((row) => row.some((value) => value !== null && value !== ''))
      .map((row) => headers.map((_, index) => row[index] ?? null));

    return {
      name,
      tableName: sanitizeTableName(name),
      headers,
      rows,
    };
  }).filter((sheet) => sheet.headers.length > 0);

  if (sheets.length === 0) {
    throw new Error('The selected file does not contain a non-empty worksheet.');
  }

  return { file, sheets };
}

export async function sheetToMirrorCsv(
  sheet: ParsedSheet,
  keyColumns: string[]
): Promise<Blob> {
  const XLSX = await import('xlsx');
  const rowMarker = keyColumns.length > 0 ? 4 : 0;
  const matrix = [
    [...sheet.headers, '__rowMarker__'],
    ...sheet.rows.map((row) => [...row, rowMarker]),
  ];
  const worksheet = XLSX.utils.aoa_to_sheet(matrix, { cellDates: true });
  const csv = XLSX.utils.sheet_to_csv(worksheet, {
    FS: ',',
    RS: '\n',
    forceQuotes: true,
  });

  return new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
}
