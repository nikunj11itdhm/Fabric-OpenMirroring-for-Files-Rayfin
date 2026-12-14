import { FABRIC_RESOURCES } from '@/config/fabric';
import type { ParsedSheet } from '@/lib/workbook';
import { sheetToMirrorCsv } from '@/lib/workbook';

const STORAGE_API_VERSION = '2023-11-03';
const LAKEHOUSE_UPLOAD_FOLDER = 'Files/OpenMirroringUploads';

export interface MirrorTableStatus {
  sourceSchemaName?: string;
  sourceTableName?: string;
  status?: string;
  processedRows?: number;
  lastProcessedChangeTime?: string;
  errorMessage?: string;
  [key: string]: unknown;
}

function encodePath(path: string): string {
  return path
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function blobUrl(itemPath: string): string {
  return `https://onelake.blob.fabric.microsoft.com/${FABRIC_RESOURCES.workspaceId}/${encodePath(itemPath)}`;
}

function storageHeaders(token: string): Record<string, string> {
  return {
    Authorization: ['Bearer', token].join(' '),
    'x-ms-version': STORAGE_API_VERSION,
  };
}

async function readError(response: Response): Promise<string> {
  const body = await response.text();
  return body
    ? `${response.status} ${body}`
    : `${response.status} ${response.statusText}`;
}

async function putBlob(
  token: string,
  path: string,
  body: Blob | string,
  contentType: string,
  createOnly = false
): Promise<Response> {
  return fetch(blobUrl(path), {
    method: 'PUT',
    headers: {
      ...storageHeaders(token),
      'Content-Type': contentType,
      'x-ms-blob-type': 'BlockBlob',
      ...(createOnly ? { 'If-None-Match': '*' } : {}),
    },
    body,
  });
}

async function getBlob(token: string, path: string): Promise<Response> {
  return fetch(blobUrl(path), { headers: storageHeaders(token) });
}

async function listBlobNames(
  token: string,
  prefix: string
): Promise<string[]> {
  const names: string[] = [];
  let marker = '';

  do {
    const query = new URLSearchParams({
      restype: 'container',
      comp: 'list',
      prefix,
      ...(marker ? { marker } : {}),
    });
    const response = await fetch(
      `https://onelake.blob.fabric.microsoft.com/${FABRIC_RESOURCES.workspaceId}?${query}`,
      { headers: storageHeaders(token) }
    );

    if (!response.ok) {
      throw new Error(
        `Unable to inspect the LandingZone: ${await readError(response)}`
      );
    }

    const document = new DOMParser().parseFromString(
      await response.text(),
      'application/xml'
    );
    if (document.querySelector('parsererror')) {
      throw new Error('OneLake returned an invalid blob-list response.');
    }

    names.push(
      ...Array.from(document.querySelectorAll('Blobs > Blob > Name')).map(
        (node) => node.textContent ?? ''
      )
    );
    marker = document.querySelector('NextMarker')?.textContent ?? '';
  } while (marker);

  return names;
}

export async function archiveOriginalFile(
  token: string,
  file: File
): Promise<string> {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safeName = file.name.replace(/[\\/:*?"<>|]/g, '_');
  const path = `${FABRIC_RESOURCES.lakehouseId}/${LAKEHOUSE_UPLOAD_FOLDER}/${timestamp}-${safeName}`;
  const response = await putBlob(
    token,
    path,
    file,
    file.type || 'application/octet-stream',
    true
  );

  if (!response.ok) {
    throw new Error(`Lakehouse upload failed: ${await readError(response)}`);
  }

  return path;
}

function metadataFor(keyColumns: string[]): string {
  return JSON.stringify(
    {
      keyColumns,
      FileFormat: 'DelimitedText',
      FileExtension: 'csv',
      FileFormatTypeProperties: {
        FirstRowAsHeader: true,
        RowSeparator: '\n',
        ColumnSeparator: ',',
        QuoteCharacter: '"',
        EscapeCharacter: '"',
        NullValue: '',
        Encoding: 'UTF-8',
      },
    },
    null,
    2
  );
}

async function ensureTableMetadata(
  token: string,
  tablePath: string,
  keyColumns: string[]
): Promise<void> {
  const path = `${FABRIC_RESOURCES.mirroredDatabaseId}/Files/${tablePath}/_metadata.json`;
  const existing = await getBlob(token, path);

  if (existing.ok) {
    const metadata = (await existing.json()) as { keyColumns?: string[] };
    const existingKeys = metadata.keyColumns ?? [];
    if (JSON.stringify(existingKeys) !== JSON.stringify(keyColumns)) {
      throw new Error(
        `Table metadata already exists with key columns [${existingKeys.join(', ')}]. Open Mirroring does not allow keys to be changed after table creation.`
      );
    }
    return;
  }

  if (existing.status !== 404) {
    throw new Error(
      `Unable to read table metadata: ${await readError(existing)}`
    );
  }

  const created = await putBlob(
    token,
    path,
    metadataFor(keyColumns),
    'application/json',
    true
  );
  if (!created.ok && created.status !== 409 && created.status !== 412) {
    throw new Error(
      `Unable to create table metadata: ${await readError(created)}`
    );
  }
}

async function nextSequence(
  token: string,
  tablePath: string
): Promise<number> {
  const names = await listBlobNames(
    token,
    `${FABRIC_RESOURCES.mirroredDatabaseId}/Files/${tablePath}/`
  );
  const sequences = names
    .map((name) => name.match(/(?:^|\/)(\d{20})\.csv$/)?.[1])
    .filter((value): value is string => Boolean(value))
    .map(Number);
  return sequences.length === 0 ? 1 : Math.max(...sequences) + 1;
}

export async function publishSheet(
  token: string,
  sheet: ParsedSheet,
  tableName: string,
  schemaName: string,
  keyColumns: string[]
): Promise<string> {
  const schemaPath = schemaName ? `${schemaName}.schema/` : '';
  const tablePath = `LandingZone/${schemaPath}${tableName}`;
  await ensureTableMetadata(token, tablePath, keyColumns);

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const sequence = await nextSequence(token, tablePath);
    const fileName = `${String(sequence).padStart(20, '0')}.csv`;
    const path = `${FABRIC_RESOURCES.mirroredDatabaseId}/Files/${tablePath}/${fileName}`;
    const response = await putBlob(
      token,
      path,
      await sheetToMirrorCsv(sheet, keyColumns),
      'text/csv;charset=utf-8',
      true
    );

    if (response.ok) return fileName;
    if (response.status !== 409 && response.status !== 412) {
      throw new Error(`Mirroring upload failed: ${await readError(response)}`);
    }
  }

  throw new Error('Could not reserve the next Open Mirroring file sequence.');
}

export async function getMirrorTableStatuses(
  token: string
): Promise<MirrorTableStatus[]> {
  const path = `${FABRIC_RESOURCES.mirroredDatabaseId}/Files/Monitoring/tables.json`;
  const response = await getBlob(token, path);
  if (response.status === 404) return [];
  if (!response.ok) {
    throw new Error(
      `Unable to read replication status: ${await readError(response)}`
    );
  }

  const result = (await response.json()) as { tables?: MirrorTableStatus[] };
  return result.tables ?? [];
}
