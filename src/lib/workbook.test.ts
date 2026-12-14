import { describe, expect, it } from 'vitest';

import {
  sanitizeTableName,
  sheetToMirrorCsv,
  type ParsedSheet,
} from './workbook';

const sheet: ParsedSheet = {
  name: 'Orders',
  tableName: 'Orders',
  headers: ['Order ID', 'Amount'],
  rows: [
    ['A-1', 12.5],
    ['A-2', 18],
  ],
};

function readBlob(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

describe('sanitizeTableName', () => {
  it('creates a valid stable Fabric table name', () => {
    expect(sanitizeTableName(' 2026 Sales / North ')).toBe(
      'Table_2026_Sales_North'
    );
  });
});

describe('sheetToMirrorCsv', () => {
  it('adds an upsert marker as the final column when keys are selected', async () => {
    const csv = await sheetToMirrorCsv(sheet, ['Order ID']);
    const text = await readBlob(csv);

    expect(text).toContain('"Order ID","Amount","__rowMarker__"');
    expect(text).toContain('"A-1","12.5","4"');
  });

  it('uses insert markers for append-only tables', async () => {
    const csv = await sheetToMirrorCsv(sheet, []);
    const text = await readBlob(csv);

    expect(text).toContain('"A-2","18","0"');
  });
});
