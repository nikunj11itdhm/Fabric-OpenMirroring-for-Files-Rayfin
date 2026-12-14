import {
  ArrowUpRight,
  Check,
  Cloud,
  Database,
  FileSpreadsheet,
  LoaderCircle,
  LogOut,
  RefreshCw,
  ShieldCheck,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';

import { FABRIC_LINKS, FABRIC_RESOURCES } from '@/config/fabric';
import { useAuth } from '@/hooks/AuthContext';
import {
  parseWorkbook,
  sanitizeTableName,
  type ParsedWorkbook,
} from '@/lib/workbook';
import {
  archiveOriginalFile,
  getMirrorTableStatuses,
  publishSheet,
  type MirrorTableStatus,
} from '@/services/oneLake';
import {
  acquireStorageToken,
  disconnectStorageAccount,
  initializeStorageAuth,
} from '@/services/storageAuth';

type WorkState = 'idle' | 'parsing' | 'publishing' | 'complete' | 'error';

interface PublishProgress {
  completed: number;
  total: number;
  message: string;
}

function shortId(value: string): string {
  return `${value.slice(0, 8)}...${value.slice(-4)}`;
}

function formatBytes(value: number): string {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function statusLabel(status: MirrorTableStatus): string {
  return (
    status.status ??
    String(status.replicationStatus ?? status.state ?? 'Processing')
  );
}

export function HomePage() {
  const { signOut, user } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [workbook, setWorkbook] = useState<ParsedWorkbook | null>(null);
  const [activeSheet, setActiveSheet] = useState(0);
  const [tableNames, setTableNames] = useState<Record<number, string>>({});
  const [keyColumns, setKeyColumns] = useState<Record<number, string[]>>({});
  const [schemaName, setSchemaName] = useState('dbo');
  const [token, setToken] = useState<string | null>(null);
  const [authConnecting, setAuthConnecting] = useState(false);
  const [workState, setWorkState] = useState<WorkState>('idle');
  const [progress, setProgress] = useState<PublishProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [archivePath, setArchivePath] = useState<string | null>(null);
  const [statuses, setStatuses] = useState<MirrorTableStatus[]>([]);
  const [statusLoading, setStatusLoading] = useState(false);

  const selectedSheet = workbook?.sheets[activeSheet];
  const selectedKeys = keyColumns[activeSheet] ?? [];
  const previewRows = selectedSheet?.rows.slice(0, 7) ?? [];

  const progressPercent = useMemo(() => {
    if (!progress || progress.total === 0) return 0;
    return Math.round((progress.completed / progress.total) * 100);
  }, [progress]);

  useEffect(() => {
    void initializeStorageAuth().catch((caught) => {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Unable to initialize OneLake authentication.'
      );
    });
  }, []);

  const handleFile = useCallback(async (file?: File) => {
    if (!file) return;
    const extension = file.name.split('.').pop()?.toLowerCase();
    if (!extension || !['xlsx', 'xls', 'csv'].includes(extension)) {
      setError('Choose an Excel workbook (.xlsx, .xls) or CSV file.');
      return;
    }

    setWorkState('parsing');
    setError(null);
    setArchivePath(null);
    setStatuses([]);

    try {
      const parsed = await parseWorkbook(file);
      setWorkbook(parsed);
      setActiveSheet(0);
      setTableNames(
        Object.fromEntries(
          parsed.sheets.map((sheet, index) => [index, sheet.tableName])
        )
      );
      setKeyColumns({});
      setWorkState('idle');
    } catch (caught) {
      setWorkState('error');
      setError(
        caught instanceof Error ? caught.message : 'Unable to read the file.'
      );
    }
  }, []);

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    void handleFile(event.target.files?.[0]);
    event.target.value = '';
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    void handleFile(event.dataTransfer.files[0]);
  };

  const connectOneLake = async (): Promise<string> => {
    setError(null);
    setAuthConnecting(true);
    try {
      const accessToken = await acquireStorageToken({
        interactive: true,
        loginHint: user?.email,
      });
      setToken(accessToken);
      return accessToken;
    } finally {
      setAuthConnecting(false);
    }
  };

  const toggleKey = (column: string) => {
    setKeyColumns((current) => {
      const keys = current[activeSheet] ?? [];
      return {
        ...current,
        [activeSheet]: keys.includes(column)
          ? keys.filter((key) => key !== column)
          : [...keys, column],
      };
    });
  };

  const refreshStatus = async (accessToken = token) => {
    if (!accessToken) {
      setError('Connect to OneLake before checking replication status.');
      return;
    }

    setStatusLoading(true);
    setError(null);
    try {
      setStatuses(await getMirrorTableStatuses(accessToken));
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Unable to load replication status.'
      );
    } finally {
      setStatusLoading(false);
    }
  };

  const publish = async () => {
    if (!workbook) return;

    setWorkState('publishing');
    setError(null);
    setProgress({
      completed: 0,
      total: workbook.sheets.length + 1,
      message: 'Connecting to OneLake',
    });

    try {
      const accessToken = token ?? (await connectOneLake());
      setProgress((current) =>
        current ? { ...current, message: 'Archiving original in Lakehouse' } : null
      );
      const storedPath = await archiveOriginalFile(accessToken, workbook.file);
      setArchivePath(storedPath);
      setProgress({
        completed: 1,
        total: workbook.sheets.length + 1,
        message: 'Original file archived',
      });

      for (let index = 0; index < workbook.sheets.length; index += 1) {
        const sheet = workbook.sheets[index];
        const tableName = sanitizeTableName(tableNames[index] || sheet.tableName);
        setProgress({
          completed: index + 1,
          total: workbook.sheets.length + 1,
          message: `Publishing ${tableName}`,
        });
        await publishSheet(
          accessToken,
          sheet,
          tableName,
          sanitizeTableName(schemaName || 'dbo'),
          keyColumns[index] ?? []
        );
      }

      setProgress({
        completed: workbook.sheets.length + 1,
        total: workbook.sheets.length + 1,
        message: 'Files queued for Open Mirroring',
      });
      setWorkState('complete');
      await refreshStatus(accessToken);
    } catch (caught) {
      setWorkState('error');
      setError(
        caught instanceof Error ? caught.message : 'Publishing failed.'
      );
    }
  };

  const clearFile = () => {
    setWorkbook(null);
    setProgress(null);
    setError(null);
    setArchivePath(null);
    setStatuses([]);
    setWorkState('idle');
  };

  const disconnect = () => {
    disconnectStorageAccount();
    setToken(null);
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card/85 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-6 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="brand-mark" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
            <div>
              <p className="font-heading text-xl font-semibold tracking-tight">
                OpenMirroring
              </p>
              <p className="text-xs text-muted-foreground">Fabric file bridge</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-medium">{user?.name}</p>
              <p className="text-xs text-muted-foreground">{user?.email}</p>
            </div>
            <button
              type="button"
              onClick={() => void signOut()}
              className="icon-button"
              aria-label="Sign out"
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-6 py-8">
        <section className="mb-8 grid gap-6 xl:grid-cols-[1.4fr_0.6fr]">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-accent/25 bg-accent/10 px-3 py-1 text-xs font-semibold text-accent">
              <ShieldCheck size={14} />
              Delegated access · secrets never stored
            </div>
            <h1 className="font-heading max-w-3xl text-4xl font-semibold leading-tight tracking-[-0.035em] md:text-5xl">
              Land files once. Mirror every table.
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-7 text-muted-foreground">
              Upload Excel or CSV files, archive the original in your Lakehouse,
              then publish every worksheet into Open Mirroring as a queryable
              Fabric table.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
            <a
              className="resource-link"
              href={FABRIC_LINKS.mirroredDatabase}
              target="_blank"
              rel="noreferrer"
            >
              <Database size={18} />
              <span>
                <strong>Mirrored database</strong>
                <small>{shortId(FABRIC_RESOURCES.mirroredDatabaseId)}</small>
              </span>
              <ArrowUpRight size={16} />
            </a>
            <a
              className="resource-link"
              href={FABRIC_LINKS.lakehouse}
              target="_blank"
              rel="noreferrer"
            >
              <Cloud size={18} />
              <span>
                <strong>Lakehouse archive</strong>
                <small>{shortId(FABRIC_RESOURCES.lakehouseId)}</small>
              </span>
              <ArrowUpRight size={16} />
            </a>
          </div>
        </section>

        <section className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
          <aside className="space-y-6">
            <div className="panel p-5">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <p className="eyebrow">01 · Source</p>
                  <h2 className="font-heading text-xl font-semibold">Choose a file</h2>
                </div>
                {workbook && (
                  <button
                    type="button"
                    onClick={clearFile}
                    className="icon-button"
                    aria-label="Remove selected file"
                  >
                    <X size={17} />
                  </button>
                )}
              </div>

              {!workbook ? (
                <div
                  className="drop-zone"
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={onDrop}
                >
                  {workState === 'parsing' ? (
                    <LoaderCircle className="animate-spin text-accent" size={30} />
                  ) : (
                    <UploadCloud className="text-accent" size={32} />
                  )}
                  <p className="mt-3 font-medium">Drop a workbook here</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    XLSX, XLS, or CSV
                  </p>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="secondary-button mt-5"
                  >
                    Browse files
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={onFileChange}
                    className="sr-only"
                  />
                </div>
              ) : (
                <div className="rounded-2xl border border-border bg-muted/50 p-4">
                  <div className="flex items-start gap-3">
                    <div className="rounded-xl bg-accent/12 p-2 text-accent">
                      <FileSpreadsheet size={22} />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">
                        {workbook.file.name}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {formatBytes(workbook.file.size)} · {workbook.sheets.length}{' '}
                        table{workbook.sheets.length === 1 ? '' : 's'}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="panel p-5">
              <p className="eyebrow">02 · Destination</p>
              <h2 className="font-heading text-xl font-semibold">Publishing setup</h2>

              <label className="mt-5 block text-xs font-semibold text-muted-foreground">
                Schema
                <input
                  value={schemaName}
                  onChange={(event) => setSchemaName(event.target.value)}
                  className="field mt-2"
                  placeholder="dbo"
                />
              </label>

              <div className="mt-5 rounded-2xl border border-border p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">OneLake access</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {token ? 'Connected for this session' : 'Storage consent required'}
                    </p>
                  </div>
                  <span
                    className={`status-dot ${token ? 'status-dot-ready' : ''}`}
                    aria-label={token ? 'Connected' : 'Not connected'}
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    token ? disconnect() : void connectOneLake().catch((caught) =>
                      setError(
                        caught instanceof Error
                          ? caught.message
                          : 'OneLake connection failed.'
                      )
                    )
                  }
                  disabled={authConnecting || workState === 'publishing'}
                  className="secondary-button mt-4 w-full"
                >
                  {authConnecting
                    ? 'Connecting...'
                    : token
                      ? 'Disconnect'
                      : 'Connect OneLake'}
                </button>
              </div>

              <button
                type="button"
                onClick={() => void publish()}
                disabled={
                  !workbook ||
                  authConnecting ||
                  workState === 'publishing'
                }
                className="primary-button mt-5 w-full"
              >
                {workState === 'publishing' ? (
                  <LoaderCircle className="animate-spin" size={18} />
                ) : (
                  <UploadCloud size={18} />
                )}
                {workState === 'publishing' ? 'Publishing...' : 'Archive & mirror'}
              </button>
            </div>
          </aside>

          <div className="min-w-0 space-y-6">
            <div className="panel overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border px-6 py-5">
                <div>
                  <p className="eyebrow">03 · Prepare</p>
                  <h2 className="font-heading text-xl font-semibold">Table preview</h2>
                </div>
                {selectedSheet && (
                  <div className="text-right text-xs text-muted-foreground">
                    <strong className="block text-sm text-foreground">
                      {selectedSheet.rows.length.toLocaleString()} rows
                    </strong>
                    {selectedSheet.headers.length} columns
                  </div>
                )}
              </div>

              {!selectedSheet ? (
                <div className="flex min-h-[420px] flex-col items-center justify-center px-6 text-center">
                  <div className="rounded-3xl border border-border bg-muted p-5 text-muted-foreground">
                    <FileSpreadsheet size={36} />
                  </div>
                  <p className="mt-5 font-heading text-xl font-semibold">
                    Your tables will appear here
                  </p>
                  <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
                    Select a file to inspect worksheets, rename target tables,
                    and choose keys for safe upserts.
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex gap-2 overflow-x-auto border-b border-border px-6 pt-4">
                    {workbook?.sheets.map((sheet, index) => (
                      <button
                        key={`${sheet.name}-${index}`}
                        type="button"
                        onClick={() => setActiveSheet(index)}
                        className={`sheet-tab ${activeSheet === index ? 'sheet-tab-active' : ''}`}
                      >
                        {sheet.name}
                        <span>{sheet.rows.length}</span>
                      </button>
                    ))}
                  </div>

                  <div className="grid gap-5 border-b border-border bg-muted/35 px-6 py-5 md:grid-cols-[minmax(0,280px)_1fr]">
                    <label className="text-xs font-semibold text-muted-foreground">
                      Target table
                      <input
                        className="field mt-2"
                        value={tableNames[activeSheet] ?? selectedSheet.tableName}
                        onChange={(event) =>
                          setTableNames((current) => ({
                            ...current,
                            [activeSheet]: event.target.value,
                          }))
                        }
                      />
                    </label>
                    <div>
                      <p className="text-xs font-semibold text-muted-foreground">
                        Key columns
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {selectedSheet.headers.map((header) => {
                          const selected = selectedKeys.includes(header);
                          return (
                            <button
                              key={header}
                              type="button"
                              onClick={() => toggleKey(header)}
                              className={`key-chip ${selected ? 'key-chip-active' : ''}`}
                            >
                              {selected && <Check size={13} />}
                              {header}
                            </button>
                          );
                        })}
                      </div>
                      <p className="mt-2 text-xs text-muted-foreground">
                        Select keys to publish rows as upserts. No keys means append-only inserts.
                      </p>
                    </div>
                  </div>

                  <div className="overflow-auto">
                    <table className="min-w-full border-collapse text-left text-sm">
                      <thead className="bg-card">
                        <tr>
                          <th className="table-cell table-row-number">#</th>
                          {selectedSheet.headers.map((header) => (
                            <th key={header} className="table-cell font-semibold">
                              {header}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {previewRows.map((row, rowIndex) => (
                          <tr key={rowIndex} className="border-t border-border">
                            <td className="table-cell table-row-number">{rowIndex + 1}</td>
                            {selectedSheet.headers.map((header, columnIndex) => (
                              <td
                                key={`${header}-${columnIndex}`}
                                className="table-cell max-w-[280px] truncate"
                                title={String(row[columnIndex] ?? '')}
                              >
                                {row[columnIndex] instanceof Date
                                  ? row[columnIndex].toLocaleString()
                                  : String(row[columnIndex] ?? '')}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>

            {(progress || error) && (
              <div className={`panel p-5 ${error ? 'border-danger/40' : ''}`}>
                {error ? (
                  <div className="flex gap-3 text-danger">
                    <X className="mt-0.5 shrink-0" size={18} />
                    <div>
                      <p className="font-semibold">Publishing stopped</p>
                      <p className="mt-1 text-sm text-muted-foreground">{error}</p>
                    </div>
                  </div>
                ) : progress ? (
                  <>
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold">{progress.message}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {progress.completed} of {progress.total} steps complete
                        </p>
                      </div>
                      <span className="font-heading text-2xl font-semibold text-accent">
                        {progressPercent}%
                      </span>
                    </div>
                    <div className="mt-4 h-2 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-accent transition-all"
                        style={{ width: `${progressPercent}%` }}
                      />
                    </div>
                    {archivePath && (
                      <p className="mt-3 break-all text-xs text-muted-foreground">
                        Archived: {archivePath}
                      </p>
                    )}
                  </>
                ) : null}
              </div>
            )}

            <div className="panel overflow-hidden">
              <div className="flex items-center justify-between gap-4 border-b border-border px-6 py-5">
                <div>
                  <p className="eyebrow">04 · Observe</p>
                  <h2 className="font-heading text-xl font-semibold">
                    Replication status
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => void refreshStatus()}
                  disabled={statusLoading}
                  className="secondary-button"
                >
                  <RefreshCw
                    size={16}
                    className={statusLoading ? 'animate-spin' : ''}
                  />
                  Refresh
                </button>
              </div>

              {statuses.length === 0 ? (
                <div className="px-6 py-10 text-center text-sm text-muted-foreground">
                  Replication details appear after Fabric starts processing the LandingZone.
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {statuses.map((status, index) => (
                    <div
                      key={`${status.sourceSchemaName}-${status.sourceTableName}-${index}`}
                      className="grid gap-3 px-6 py-4 sm:grid-cols-[1fr_auto] sm:items-center"
                    >
                      <div>
                        <p className="font-medium">
                          {status.sourceSchemaName
                            ? `${status.sourceSchemaName}.`
                            : ''}
                          {status.sourceTableName ?? 'Unknown table'}
                        </p>
                        {status.errorMessage && (
                          <p className="mt-1 text-xs text-danger">
                            {status.errorMessage}
                          </p>
                        )}
                      </div>
                      <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold">
                        {statusLabel(status)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
