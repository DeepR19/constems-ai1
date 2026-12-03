'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Upload,
  FileSpreadsheet,
  Trash2,
  Plus,
  X,
  Filter,
  Search,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Calendar,
  ListFilter,
  ChevronDown,
} from 'lucide-react';

interface StoredFile {
  name: string;
  size: number;
  uploadedAt: string;
}

type Operator =
  | 'contains'
  | 'not_contains'
  | 'equals'
  | 'not_equals'
  | 'starts_with'
  | 'ends_with'
  | 'greater_than'
  | 'less_than'
  | 'is_empty'
  | 'is_not_empty';

interface FilterRule {
  id: string;
  column: string;
  operator: Operator;
  value: string;
  enabled: boolean;
}

type DatePresetId =
  | 'today'
  | 'last_7_days'
  | 'last_30_days'
  | 'this_month'
  | 'last_month'
  | 'this_year';

interface DateRangeFilter {
  enabled: boolean;
  column: string;
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD
  activePreset: DatePresetId | null;
}

const OPERATORS: { value: Operator; label: string; needsValue: boolean }[] = [
  { value: 'contains', label: 'Contains', needsValue: true },
  { value: 'not_contains', label: 'Does not contain', needsValue: true },
  { value: 'equals', label: 'Equals', needsValue: true },
  { value: 'not_equals', label: 'Not equals', needsValue: true },
  { value: 'starts_with', label: 'Starts with', needsValue: true },
  { value: 'ends_with', label: 'Ends with', needsValue: true },
  { value: 'greater_than', label: 'Greater than', needsValue: true },
  { value: 'less_than', label: 'Less than', needsValue: true },
  { value: 'is_empty', label: 'Is empty', needsValue: false },
  { value: 'is_not_empty', label: 'Is not empty', needsValue: false },
];

const DATE_PRESETS: { id: DatePresetId; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'last_7_days', label: 'Last 7d' },
  { id: 'last_30_days', label: 'Last 30d' },
  { id: 'this_month', label: 'This month' },
  { id: 'last_month', label: 'Last month' },
  { id: 'this_year', label: 'This year' },
];

const DATE_COLUMN_PATTERN =
  /(?:^|[_\s-]|(?<=[a-z]))(date|time|created|updated|timestamp|day|month|year|dob)(?:$|[_\s-]|(?=[A-Z]))/i;

function isDateColumnName(header: string): boolean {
  return DATE_COLUMN_PATTERN.test(header.trim());
}

function formatLocalDateInput(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getPresetRange(
  preset: DatePresetId,
  now = new Date()
): { from: string; to: string } {
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  switch (preset) {
    case 'today': {
      const iso = formatLocalDateInput(todayStart);
      return { from: iso, to: iso };
    }
    case 'last_7_days': {
      const start = new Date(todayStart);
      start.setDate(todayStart.getDate() - 6);
      return {
        from: formatLocalDateInput(start),
        to: formatLocalDateInput(todayStart),
      };
    }
    case 'last_30_days': {
      const start = new Date(todayStart);
      start.setDate(todayStart.getDate() - 29);
      return {
        from: formatLocalDateInput(start),
        to: formatLocalDateInput(todayStart),
      };
    }
    case 'this_month': {
      const start = new Date(todayStart.getFullYear(), todayStart.getMonth(), 1);
      const end = new Date(todayStart.getFullYear(), todayStart.getMonth() + 1, 0);
      return {
        from: formatLocalDateInput(start),
        to: formatLocalDateInput(end),
      };
    }
    case 'last_month': {
      const start = new Date(todayStart.getFullYear(), todayStart.getMonth() - 1, 1);
      const end = new Date(todayStart.getFullYear(), todayStart.getMonth(), 0);
      return {
        from: formatLocalDateInput(start),
        to: formatLocalDateInput(end),
      };
    }
    case 'this_year': {
      const start = new Date(todayStart.getFullYear(), 0, 1);
      const end = new Date(todayStart.getFullYear(), 11, 31);
      return {
        from: formatLocalDateInput(start),
        to: formatLocalDateInput(end),
      };
    }
  }
}

function parseDateInputStartMs(dateStr: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const d = new Date(year, month, day, 0, 0, 0, 0);
  if (
    d.getFullYear() !== year ||
    d.getMonth() !== month ||
    d.getDate() !== day
  ) {
    return null;
  }
  return d.getTime();
}

function parseDateInputEndMs(dateStr: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const d = new Date(year, month, day, 23, 59, 59, 999);
  if (
    d.getFullYear() !== year ||
    d.getMonth() !== month ||
    d.getDate() !== day
  ) {
    return null;
  }
  return d.getTime();
}

function parseCellDateMs(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const isoDateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoDateOnly) {
    return parseDateInputStartMs(trimmed);
  }

  const parsed = Date.parse(trimmed);
  return Number.isNaN(parsed) ? null : parsed;
}

export default function CSVExplorerPage() {
  const [files, setFiles] = useState<StoredFile[]>([]);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, string>[]>([]);

  const [isUploading, setIsUploading] = useState(false);
  const [isLoadingTable, setIsLoadingTable] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filtering & Pagination States
  const [filters, setFilters] = useState<FilterRule[]>([]);
  const [matchMode, setMatchMode] = useState<'AND' | 'OR'>('AND');
  const [globalSearch, setGlobalSearch] = useState('');
  const [dateRange, setDateRange] = useState<DateRangeFilter>({
    enabled: true,
    column: '',
    from: '',
    to: '',
    activePreset: null,
  });
  const [currentPage, setCurrentPage] = useState(1);
  const rowsPerPage = 25;

  // Popover open state ('filters' | 'date' | null)
  const [openPopover, setOpenPopover] = useState<'filters' | 'date' | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const filterPopoverRef = useRef<HTMLDivElement>(null);
  const datePopoverRef = useRef<HTMLDivElement>(null);

  // Close popovers on outside click or Escape, and support '/' shortcut to focus search
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (
        openPopover === 'filters' &&
        filterPopoverRef.current &&
        !filterPopoverRef.current.contains(target)
      ) {
        setOpenPopover(null);
      }
      if (
        openPopover === 'date' &&
        datePopoverRef.current &&
        !datePopoverRef.current.contains(target)
      ) {
        setOpenPopover(null);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpenPopover(null);
        return;
      }

      const activeTag = (document.activeElement?.tagName ?? '').toLowerCase();
      const isTyping =
        activeTag === 'input' ||
        activeTag === 'select' ||
        activeTag === 'textarea';

      if (event.key === '/' && !isTyping && selectedFile) {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openPopover, selectedFile]);

  const dateColumns = useMemo(
    () => headers.filter((header) => isDateColumnName(header)),
    [headers]
  );

  const activeDateColumn = useMemo(() => {
    if (dateColumns.length === 0) return '';
    return dateColumns.includes(dateRange.column)
      ? dateRange.column
      : dateColumns[0];
  }, [dateColumns, dateRange.column]);

  const loadCSVFile = useCallback(async (filename: string) => {
    setIsLoadingTable(true);
    setError(null);
    setSelectedFile(filename);
    setFilters([]);
    setGlobalSearch('');
    setOpenPopover(null);
    setCurrentPage(1);

    try {
      const res = await fetch(`/api/files/${encodeURIComponent(filename)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to read file');

      const nextHeaders: string[] = data.headers || [];
      const detectedDateCols = nextHeaders.filter(isDateColumnName);

      setHeaders(nextHeaders);
      setRows(data.rows || []);
      setDateRange({
        enabled: true,
        column: detectedDateCols[0] ?? '',
        from: '',
        to: '',
        activePreset: null,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error loading CSV');
      setHeaders([]);
      setRows([]);
    } finally {
      setIsLoadingTable(false);
    }
  }, []);

  const fetchFiles = useCallback(
    async (autoSelectFirst = false) => {
      try {
        const res = await fetch('/api/files');
        const data = await res.json();
        if (data.files) {
          setFiles(data.files);
          if (autoSelectFirst && data.files.length > 0) {
            await loadCSVFile(data.files[0].name);
          }
        }
      } catch {
        setError('Could not load file list.');
      }
    },
    [loadCSVFile]
  );

  useEffect(() => {
    let cancelled = false;

    async function initFiles() {
      try {
        const res = await fetch('/api/files');
        const data = await res.json();
        if (cancelled || !data.files) return;

        setFiles(data.files);
        if (data.files.length > 0) {
          await loadCSVFile(data.files[0].name);
        }
      } catch {
        if (!cancelled) {
          setError('Could not load file list.');
        }
      }
    }

    void initFiles();

    return () => {
      cancelled = true;
    };
  }, [loadCSVFile]);

  const handleFileUpload = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setError('Please select a valid .csv file.');
      return;
    }

    setIsUploading(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch('/api/files', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');

      await fetchFiles(false);
      await loadCSVFile(data.filename);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDeleteFile = async (e: React.MouseEvent, filename: string) => {
    e.stopPropagation();
    try {
      const res = await fetch(`/api/files/${encodeURIComponent(filename)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        if (selectedFile === filename) {
          setSelectedFile(null);
          setHeaders([]);
          setRows([]);
          setFilters([]);
          setOpenPopover(null);
        }
        fetchFiles(false);
      }
    } catch {
      setError('Failed to delete file.');
    }
  };

  const addFilterForColumn = (columnName?: string, openAfter = false) => {
    if (headers.length === 0) return;
    const targetColumn =
      columnName && headers.includes(columnName) ? columnName : headers[0];

    const newRule: FilterRule = {
      id: crypto.randomUUID(),
      column: targetColumn,
      operator: 'contains',
      value: '',
      enabled: true,
    };
    setFilters((prev) => [...prev, newRule]);
    setCurrentPage(1);
    if (openAfter) {
      setOpenPopover('filters');
    }
  };

  const toggleFilterPopover = () => {
    setOpenPopover((prev) => {
      const next = prev === 'filters' ? null : 'filters';
      if (next === 'filters' && filters.length === 0 && headers.length > 0) {
        setFilters([
          {
            id: crypto.randomUUID(),
            column: headers[0],
            operator: 'contains',
            value: '',
            enabled: true,
          },
        ]);
      }
      return next;
    });
  };

  const updateFilter = (id: string, patch: Partial<FilterRule>) => {
    setFilters((prev) =>
      prev.map((f) => (f.id === id ? { ...f, ...patch } : f))
    );
    setCurrentPage(1);
  };

  const removeFilter = (id: string) => {
    setFilters((prev) => prev.filter((f) => f.id !== id));
    setCurrentPage(1);
  };

  const handleApplyPreset = (preset: DatePresetId) => {
    if (dateColumns.length === 0) return;

    setDateRange((prev) => {
      if (prev.activePreset === preset) {
        return { ...prev, from: '', to: '', activePreset: null };
      }
      const { from, to } = getPresetRange(preset);
      return {
        ...prev,
        enabled: true,
        column: activeDateColumn || dateColumns[0],
        from,
        to,
        activePreset: preset,
      };
    });
    setCurrentPage(1);
  };

  const clearDateRange = () => {
    setDateRange((prev) => ({
      ...prev,
      from: '',
      to: '',
      activePreset: null,
    }));
    setCurrentPage(1);
  };

  const clearAllFilters = () => {
    setFilters([]);
    setGlobalSearch('');
    clearDateRange();
    setCurrentPage(1);
  };

  const evaluateRule = (row: Record<string, string>, rule: FilterRule): boolean => {
    const rawCell = (row[rule.column] ?? '').toString();
    const cellLower = rawCell.toLowerCase();
    const targetLower = rule.value.toLowerCase();

    switch (rule.operator) {
      case 'contains':
        return cellLower.includes(targetLower);
      case 'not_contains':
        return !cellLower.includes(targetLower);
      case 'equals':
        return cellLower === targetLower;
      case 'not_equals':
        return cellLower !== targetLower;
      case 'starts_with':
        return cellLower.startsWith(targetLower);
      case 'ends_with':
        return cellLower.endsWith(targetLower);
      case 'is_empty':
        return rawCell.trim() === '';
      case 'is_not_empty':
        return rawCell.trim() !== '';
      case 'greater_than': {
        const numCell = parseFloat(rawCell);
        const numTarget = parseFloat(rule.value);
        if (!isNaN(numCell) && !isNaN(numTarget)) return numCell > numTarget;
        return rawCell > rule.value;
      }
      case 'less_than': {
        const numCell = parseFloat(rawCell);
        const numTarget = parseFloat(rule.value);
        if (!isNaN(numCell) && !isNaN(numTarget)) return numCell < numTarget;
        return rawCell < rule.value;
      }
      default:
        return true;
    }
  };

  const activeColumnRules = useMemo(
    () =>
      filters.filter((f) => {
        if (!f.enabled) return false;
        const opMeta = OPERATORS.find((o) => o.value === f.operator);
        if (opMeta?.needsValue && f.value.trim() === '') return false;
        return true;
      }),
    [filters]
  );

  const hasDateRangeBounds =
    dateColumns.length > 0 &&
    dateRange.enabled &&
    Boolean(activeDateColumn) &&
    (dateRange.from.trim() !== '' || dateRange.to.trim() !== '');

  const dateButtonLabel = useMemo(() => {
    if (!hasDateRangeBounds) return 'Date';
    if (dateRange.activePreset) {
      const preset = DATE_PRESETS.find((p) => p.id === dateRange.activePreset);
      if (preset) return preset.label;
    }
    if (dateRange.from && dateRange.to) {
      return `${dateRange.from} -> ${dateRange.to}`;
    }
    if (dateRange.from) return `From ${dateRange.from}`;
    return `Until ${dateRange.to}`;
  }, [hasDateRangeBounds, dateRange.activePreset, dateRange.from, dateRange.to]);

  const filteredRows = useMemo(() => {
    const fromMs = dateRange.from ? parseDateInputStartMs(dateRange.from) : null;
    const toMs = dateRange.to ? parseDateInputEndMs(dateRange.to) : null;
    const dateFilterActive =
      dateColumns.length > 0 &&
      dateRange.enabled &&
      Boolean(activeDateColumn) &&
      (fromMs !== null || toMs !== null);

    return rows.filter((row) => {
      // 1. Global quick search
      if (globalSearch.trim() !== '') {
        const query = globalSearch.toLowerCase();
        const matchesGlobal = headers.some((h) =>
          (row[h] ?? '').toLowerCase().includes(query)
        );
        if (!matchesGlobal) return false;
      }

      // 2. Date range filter
      if (dateFilterActive) {
        const cellMs = parseCellDateMs(row[activeDateColumn] ?? '');
        if (cellMs === null) return false;
        if (fromMs !== null && cellMs < fromMs) return false;
        if (toMs !== null && cellMs > toMs) return false;
      }

      // 3. Column filter rules
      if (activeColumnRules.length === 0) return true;

      if (matchMode === 'AND') {
        return activeColumnRules.every((rule) => evaluateRule(row, rule));
      } else {
        return activeColumnRules.some((rule) => evaluateRule(row, rule));
      }
    });
  }, [
    rows,
    headers,
    activeColumnRules,
    matchMode,
    globalSearch,
    dateColumns.length,
    dateRange.enabled,
    dateRange.from,
    dateRange.to,
    activeDateColumn,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / rowsPerPage));
  const paginatedRows = useMemo(() => {
    const start = (currentPage - 1) * rowsPerPage;
    return filteredRows.slice(start, start + rowsPerPage);
  }, [filteredRows, currentPage]);

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const hasAnyFilterState =
    activeColumnRules.length > 0 ||
    globalSearch.trim() !== '' ||
    hasDateRangeBounds;

  const filteredColumnSet = useMemo(() => {
    const set = new Set<string>();
    activeColumnRules.forEach((f) => set.add(f.column));
    if (hasDateRangeBounds && activeDateColumn) {
      set.add(activeDateColumn);
    }
    return set;
  }, [activeColumnRules, hasDateRangeBounds, activeDateColumn]);

  const fromDateRef = useRef<HTMLInputElement>(null);
  const toDateRef = useRef<HTMLInputElement>(null);

  const openDatePicker = (input: HTMLInputElement | null) => {
    if (!input) return;
    input.focus();
    if (typeof input.showPicker === 'function') {
      try {
        input.showPicker();
      } catch {
        // Fallback if browser blocks programmatic showPicker
      }
    }
  };


  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col selection:bg-zinc-800 selection:text-zinc-100">
      {/* Top App Header */}
      <header className="h-13 bg-zinc-900/90 border-b border-zinc-800 px-5 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-7 h-7 rounded bg-zinc-800 border border-zinc-700/80 flex items-center justify-center text-zinc-200">
            <FileSpreadsheet className="w-4 h-4" />
          </div>
          <div className="flex items-baseline gap-2.5 min-w-0">
            <h1 className="text-sm font-medium tracking-tight text-zinc-100">
              CSV Studio
            </h1>
            <span className="text-xs text-zinc-500 font-mono hidden sm:inline truncate">
              ./uploads
            </span>
          </div>
        </div>

        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFileUpload(file);
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            className="inline-flex items-center gap-1.5 bg-zinc-100 hover:bg-white disabled:opacity-40 text-zinc-950 text-xs font-medium px-3 py-1.5 rounded-md transition cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            {isUploading ? 'Uploading...' : 'Upload CSV'}
          </button>
        </div>
      </header>

      {error && (
        <div className="bg-red-950/60 border-b border-red-900/70 text-red-300 px-5 py-2 text-xs flex items-center justify-between">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-red-400 hover:text-red-200 p-0.5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0">
        {/* Left Sidebar: Stored Files in /uploads */}
        <aside className="w-full md:w-60 bg-zinc-900/50 border-b md:border-b-0 md:border-r border-zinc-800 flex flex-col shrink-0">
          <div className="px-4 py-2.5 border-b border-zinc-800/80 flex items-center justify-between">
            <h2 className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              Files
            </h2>
            <span className="text-[11px] font-mono text-zinc-500 tabular-nums">
              {files.length}
            </span>
          </div>

          <div className="p-2 flex-1 overflow-y-auto">
            {files.length === 0 ? (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full border border-dashed border-zinc-800 hover:border-zinc-700 bg-zinc-900/40 rounded-md p-5 text-center transition cursor-pointer"
              >
                <Upload className="w-4 h-4 text-zinc-500 mx-auto mb-1.5" />
                <p className="text-xs font-medium text-zinc-300">No CSV files</p>
                <p className="text-[11px] text-zinc-500 mt-0.5">
                  Select a file to inspect
                </p>
              </button>
            ) : (
              <ul className="space-y-0.5">
                {files.map((file) => {
                  const isSelected = selectedFile === file.name;
                  const displayName = file.name.replace(/^\d+-/, '');

                  return (
                    <li key={file.name}>
                      <div
                        onClick={() => loadCSVFile(file.name)}
                        className={`group flex items-center justify-between px-2.5 py-2 rounded-md cursor-pointer text-xs transition ${isSelected
                          ? 'bg-zinc-800 text-zinc-100 font-medium'
                          : 'text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-200'
                          }`}
                      >
                        <div className="min-w-0 pr-2">
                          <p
                            className="truncate font-mono text-[12px]"
                            title={file.name}
                          >
                            {displayName}
                          </p>
                          <p className="text-[11px] text-zinc-500 tabular-nums mt-0.5">
                            {formatBytes(file.size)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => handleDeleteFile(e, file.name)}
                          title="Delete file"
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 text-zinc-500 hover:text-red-400 rounded transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>

        {/* Right Content: Compact Popover Action Header + Data Table */}
        <main className="flex-1 p-4 md:p-5 overflow-y-auto flex flex-col gap-3 min-w-0">
          {!selectedFile ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center bg-zinc-900/40 rounded-lg border border-zinc-800 p-10">
              <FileSpreadsheet className="w-8 h-8 text-zinc-600 mb-2.5" />
              <h3 className="text-sm font-medium text-zinc-200">
                No file selected
              </h3>
              <p className="text-xs text-zinc-500 max-w-sm mt-1 leading-relaxed">
                Upload a CSV file or pick one from the sidebar. Files are read directly from{' '}
                <code className="font-mono text-zinc-400 bg-zinc-800/90 px-1 py-0.5 rounded">
                  uploads/
                </code>
                .
              </p>
            </div>
          ) : isLoadingTable ? (
            <div className="flex-1 flex items-center justify-center bg-zinc-900/40 rounded-lg border border-zinc-800">
              <p className="text-xs font-mono text-zinc-400">Reading CSV...</p>
            </div>
          ) : (
            <>
              {/* Compact Table Header Bar: Left Popovers / Right Search & Status */}
              <div className="bg-zinc-900/70 border border-zinc-800 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2.5">
                {/* LEFT: Filter Popover + Date Popover */}
                <div className="flex flex-wrap items-center gap-2">
                  {/* 1. Column Filter Popover */}
                  <div className="relative" ref={filterPopoverRef}>
                    <button
                      type="button"
                      onClick={toggleFilterPopover}
                      aria-expanded={openPopover === 'filters'}
                      className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-md border transition cursor-pointer ${openPopover === 'filters' || activeColumnRules.length > 0
                        ? 'bg-zinc-800 text-zinc-100 border-zinc-700'
                        : 'bg-zinc-950/80 text-zinc-300 border-zinc-800 hover:bg-zinc-800/70 hover:text-zinc-100'
                        }`}
                    >
                      <Filter className="w-3.5 h-3.5 text-zinc-400" />
                      <span>Filters</span>
                      {activeColumnRules.length > 0 && (
                        <span className="ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 tabular-nums">
                          {activeColumnRules.length}
                        </span>
                      )}
                      <ChevronDown
                        className={`w-3 h-3 text-zinc-500 transition-transform ${openPopover === 'filters' ? 'rotate-180' : ''
                          }`}
                      />
                    </button>

                    {openPopover === 'filters' && (
                      <div className="absolute left-0 top-full mt-1.5 w-[min(92vw,620px)] bg-zinc-900 border border-zinc-700/90 rounded-lg shadow-2xl shadow-black/70 z-30 overflow-hidden">
                        {/* Popover Header */}
                        <div className="px-3.5 py-2.5 bg-zinc-950/70 border-b border-zinc-800 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-medium text-zinc-200">
                              Column Filters
                            </span>
                            {filters.length > 1 && (
                              <div
                                className="inline-flex rounded border border-zinc-800 bg-zinc-900 p-0.5 text-[10px] font-mono"
                                role="group"
                                aria-label="Match logic"
                              >
                                <button
                                  type="button"
                                  onClick={() => setMatchMode('AND')}
                                  className={`px-1.5 py-0.5 rounded-xs cursor-pointer ${matchMode === 'AND'
                                    ? 'bg-zinc-700 text-zinc-100'
                                    : 'text-zinc-500 hover:text-zinc-300'
                                    }`}
                                >
                                  AND
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setMatchMode('OR')}
                                  className={`px-1.5 py-0.5 rounded-xs cursor-pointer ${matchMode === 'OR'
                                    ? 'bg-zinc-700 text-zinc-100'
                                    : 'text-zinc-500 hover:text-zinc-300'
                                    }`}
                                >
                                  OR
                                </button>
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            {filters.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setFilters([]);
                                  setCurrentPage(1);
                                }}
                                className="text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
                              >
                                Clear all
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setOpenPopover(null)}
                              aria-label="Close filters popover"
                              className="p-1 text-zinc-500 hover:text-zinc-200 rounded cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Popover Body */}
                        <div className="p-3 max-h-72 overflow-y-auto space-y-2">
                          {filters.length === 0 ? (
                            <p className="text-xs text-zinc-500 py-3 text-center">
                              No filter rules yet. Add a rule to narrow rows by column.
                            </p>
                          ) : (
                            filters.map((rule, index) => {
                              const opConfig = OPERATORS.find(
                                (o) => o.value === rule.operator
                              );

                              return (
                                <div
                                  key={rule.id}
                                  className={`flex flex-wrap sm:flex-nowrap items-center gap-1.5 p-2 rounded-md border ${rule.enabled
                                    ? 'bg-zinc-950/90 border-zinc-800'
                                    : 'bg-zinc-950/35 border-zinc-800/50 opacity-55'
                                    }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={rule.enabled}
                                    onChange={(e) =>
                                      updateFilter(rule.id, {
                                        enabled: e.target.checked,
                                      })
                                    }
                                    title="Toggle rule"
                                    className="accent-zinc-200 rounded cursor-pointer shrink-0"
                                  />

                                  <span className="text-[10px] font-mono uppercase text-zinc-500 w-10 shrink-0 select-none">
                                    {index === 0 ? 'Where' : matchMode}
                                  </span>

                                  <select
                                    value={rule.column}
                                    onChange={(e) =>
                                      updateFilter(rule.id, {
                                        column: e.target.value,
                                      })
                                    }
                                    aria-label="Column"
                                    className="text-xs font-mono bg-zinc-900 text-zinc-200 border border-zinc-800 rounded px-2 py-1 max-w-[150px] focus:outline-none focus:border-zinc-600"
                                  >
                                    {headers.map((header) => (
                                      <option key={header} value={header}>
                                        {header}
                                      </option>
                                    ))}
                                  </select>

                                  <select
                                    value={rule.operator}
                                    onChange={(e) =>
                                      updateFilter(rule.id, {
                                        operator: e.target.value as Operator,
                                      })
                                    }
                                    aria-label="Operator"
                                    className="text-xs bg-zinc-900 text-zinc-300 border border-zinc-800 rounded px-2 py-1 focus:outline-none focus:border-zinc-600"
                                  >
                                    {OPERATORS.map((op) => (
                                      <option key={op.value} value={op.value}>
                                        {op.label}
                                      </option>
                                    ))}
                                  </select>

                                  {opConfig?.needsValue && (
                                    <input
                                      type="text"
                                      value={rule.value}
                                      onChange={(e) =>
                                        updateFilter(rule.id, {
                                          value: e.target.value,
                                        })
                                      }
                                      placeholder="Value..."
                                      className="text-xs bg-zinc-900 text-zinc-100 placeholder:text-zinc-600 border border-zinc-800 rounded px-2.5 py-1 flex-1 min-w-[120px] focus:outline-none focus:border-zinc-600"
                                    />
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => removeFilter(rule.id)}
                                    title="Remove rule"
                                    className="p-1 text-zinc-500 hover:text-red-400 ml-auto rounded cursor-pointer shrink-0"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              );
                            })
                          )}
                        </div>

                        {/* Popover Footer */}
                        <div className="px-3.5 py-2 bg-zinc-950/60 border-t border-zinc-800 flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() => addFilterForColumn()}
                            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-200 hover:text-white bg-zinc-800 hover:bg-zinc-700 border border-zinc-700/70 px-2.5 py-1 rounded-md transition cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Add condition
                          </button>

                          <button
                            type="button"
                            onClick={() => setOpenPopover(null)}
                            className="text-xs font-medium bg-zinc-100 hover:bg-white text-zinc-950 px-3 py-1 rounded-md transition cursor-pointer"
                          >
                            Done
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 2. Date Range Popover — Only shown when a date column exists */}
                  {dateColumns.length > 0 && (
                    <div className="relative" ref={datePopoverRef}>
                      <button
                        type="button"
                        onClick={() =>
                          setOpenPopover((prev) =>
                            prev === 'date' ? null : 'date'
                          )
                        }
                        aria-expanded={openPopover === 'date'}
                        className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-md border transition cursor-pointer ${openPopover === 'date' || hasDateRangeBounds
                          ? 'bg-zinc-800 text-zinc-100 border-zinc-700'
                          : 'bg-zinc-950/80 text-zinc-300 border-zinc-800 hover:bg-zinc-800/70 hover:text-zinc-100'
                          }`}
                      >
                        <Calendar
                          className={`w-3.5 h-3.5 ${hasDateRangeBounds
                            ? 'text-emerald-400'
                            : 'text-zinc-400'
                            }`}
                        />
                        <span className="font-mono text-[11px]">
                          {dateButtonLabel}
                        </span>
                        <ChevronDown
                          className={`w-3 h-3 text-zinc-500 transition-transform ${openPopover === 'date' ? 'rotate-180' : ''
                            }`}
                        />
                      </button>

                      {openPopover === 'date' && (
                        <div className="absolute left-0 top-full mt-1.5 w-[min(92vw,380px)] bg-zinc-900 border border-zinc-700/90 rounded-lg shadow-2xl shadow-black/70 z-30 overflow-hidden">
                          {/* Popover Header */}
                          <div className="px-3.5 py-2.5 bg-zinc-950/70 border-b border-zinc-800 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={dateRange.enabled}
                                onChange={(e) => {
                                  setDateRange((prev) => ({
                                    ...prev,
                                    enabled: e.target.checked,
                                  }));
                                  setCurrentPage(1);
                                }}
                                title="Enable date filter"
                                className="accent-zinc-200 rounded cursor-pointer"
                              />
                              <span className="text-xs font-medium text-zinc-200">
                                Date Range
                              </span>
                            </div>

                            <div className="flex items-center gap-2">
                              {(dateRange.from || dateRange.to) && (
                                <button
                                  type="button"
                                  onClick={clearDateRange}
                                  className="text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
                                >
                                  Clear
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setOpenPopover(null)}
                                aria-label="Close date popover"
                                className="p-1 text-zinc-500 hover:text-zinc-200 rounded cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Popover Body */}
                          <div className="p-3.5 space-y-3">
                            {/* Target Date Column */}
                            <div className="space-y-1">
                              <label className="block text-[11px] font-mono uppercase tracking-wide text-zinc-500">
                                Column
                              </label>
                              {dateColumns.length === 1 ? (
                                <div className="text-xs font-mono text-zinc-200 bg-zinc-950 border border-zinc-800 rounded px-2.5 py-1.5">
                                  {activeDateColumn}
                                </div>
                              ) : (
                                <select
                                  value={activeDateColumn}
                                  onChange={(e) => {
                                    setDateRange((prev) => ({
                                      ...prev,
                                      column: e.target.value,
                                    }));
                                    setCurrentPage(1);
                                  }}
                                  className="w-full text-xs font-mono bg-zinc-950 text-zinc-200 border border-zinc-800 rounded px-2.5 py-1.5 focus:outline-none focus:border-zinc-600"
                                >
                                  {dateColumns.map((header) => (
                                    <option key={header} value={header}>
                                      {header}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>

                            {/* Quick Presets */}
                            <div className="space-y-1.5">
                              <span className="block text-[11px] font-mono uppercase tracking-wide text-zinc-500">
                                Quick Select
                              </span>
                              <div className="grid grid-cols-3 gap-1.5">
                                {DATE_PRESETS.map((preset) => {
                                  const isActive =
                                    dateRange.activePreset === preset.id;
                                  return (
                                    <button
                                      key={preset.id}
                                      type="button"
                                      onClick={() =>
                                        handleApplyPreset(preset.id)
                                      }
                                      className={`px-2 py-1.5 rounded text-[11px] border text-center transition cursor-pointer ${isActive
                                        ? 'bg-zinc-100 text-zinc-950 border-zinc-100 font-medium'
                                        : 'bg-zinc-950/90 text-zinc-300 border-zinc-800 hover:border-zinc-700 hover:text-white'
                                        }`}
                                    >
                                      {preset.label}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            {/* Custom From / To Inputs with Calendar Trigger */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 border-t border-zinc-800/80">
                              <div className="space-y-1">
                                <label
                                  htmlFor="date-from-input"
                                  className="block text-[11px] font-mono text-zinc-500"
                                >
                                  From
                                </label>
                                <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 rounded px-2 py-1 focus-within:border-zinc-600">
                                  <input
                                    ref={fromDateRef}
                                    id="date-from-input"
                                    type="date"
                                    value={dateRange.from}
                                    onChange={(e) => {
                                      setDateRange((prev) => ({
                                        ...prev,
                                        column: activeDateColumn,
                                        from: e.target.value,
                                        activePreset: null,
                                      }));
                                      setCurrentPage(1);
                                    }}
                                    className="w-full text-xs font-mono bg-transparent text-zinc-100 [color-scheme:dark] focus:outline-none"
                                    onClick={() => openDatePicker(fromDateRef.current)}
                                  />
                                </div>
                              </div>

                              <div className="space-y-1">
                                <label
                                  htmlFor="date-to-input"
                                  className="block text-[11px] font-mono text-zinc-500"
                                >
                                  To
                                </label> 
                                <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 rounded px-2 py-1 focus-within:border-zinc-600">
                                  <input
                                    ref={toDateRef}
                                    id="date-to-input"
                                    type="date"
                                    value={dateRange.to}
                                    onChange={(e) => {
                                      setDateRange((prev) => ({
                                        ...prev,
                                        column: activeDateColumn,
                                        to: e.target.value,
                                        activePreset: null,
                                      }));
                                      setCurrentPage(1);
                                    }}
                                    className="w-full text-xs font-mono bg-transparent text-zinc-100 [color-scheme:dark] focus:outline-none"
                                    onClick={() => openDatePicker(toDateRef.current)}
                                  />
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Quick Reset Button when filters are active */}
                  {hasAnyFilterState && (
                    <button
                      type="button"
                      onClick={clearAllFilters}
                      className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-100 px-2 py-1.5 rounded-md hover:bg-zinc-800/60 transition cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset</span>
                    </button>
                  )}
                </div>

                {/* RIGHT: Global Search + Row Count */}
                <div className="flex items-center gap-2.5 ml-auto">
                  <span className="text-[11px] font-mono text-zinc-400 tabular-nums hidden sm:inline">
                    {filteredRows.length.toLocaleString()} /{' '}
                    {rows.length.toLocaleString()} rows
                  </span>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={globalSearch}
                      onChange={(e) => {
                        setGlobalSearch(e.target.value);
                        setCurrentPage(1);
                      }}
                      placeholder="Search columns..."
                      className="pl-8 pr-8 py-1.5 text-xs bg-zinc-950 text-zinc-100 placeholder:text-zinc-500 border border-zinc-800 rounded-md focus:outline-none focus:border-zinc-600 w-52 sm:w-60 transition"
                    />
                    {globalSearch ? (
                      <button
                        type="button"
                        onClick={() => {
                          setGlobalSearch('');
                          setCurrentPage(1);
                        }}
                        title="Clear search"
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    ) : (
                      <kbd className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-mono text-zinc-600 border border-zinc-800 rounded px-1 pointer-events-none">
                        /
                      </kbd>
                    )}
                  </div>
                </div>
              </div>

              {/* Data Table */}
              <section className="bg-zinc-900/50 rounded-lg border border-zinc-800 overflow-hidden flex flex-col flex-1 min-h-0">
                <div className="overflow-x-auto flex-1">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-zinc-900 border-b border-zinc-800">
                        <th className="py-2.5 px-3 font-mono text-[11px] font-normal text-zinc-500 w-12">
                          #
                        </th>
                        {headers.map((header) => {
                          const isFiltered = filteredColumnSet.has(header);
                          return (
                            <th
                              key={header}
                              className="group py-2 px-3.5 text-[11px] font-medium uppercase tracking-wider text-zinc-400 whitespace-nowrap"
                            >
                              <div className="inline-flex items-center gap-1.5">
                                <span
                                  className={
                                    isFiltered ? 'text-zinc-100' : undefined
                                  }
                                >
                                  {header}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    addFilterForColumn(header, true)
                                  }
                                  title={`Filter by ${header}`}
                                  className={`p-0.5 rounded transition cursor-pointer ${isFiltered
                                    ? 'text-emerald-400 opacity-100'
                                    : 'text-zinc-500 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-zinc-200'
                                    }`}
                                >
                                  <ListFilter className="w-3 h-3" />
                                </button>
                              </div>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70">
                      {paginatedRows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={headers.length + 1}
                            className="py-12 text-center text-xs text-zinc-500"
                          >
                            <p>No rows match the active filters.</p>
                            {hasAnyFilterState && (
                              <button
                                type="button"
                                onClick={clearAllFilters}
                                className="mt-2 inline-flex items-center gap-1 text-xs text-zinc-300 hover:text-white underline underline-offset-4 cursor-pointer"
                              >
                                Clear all filters
                              </button>
                            )}
                          </td>
                        </tr>
                      ) : (
                        paginatedRows.map((row, rowIdx) => {
                          const globalRowNumber =
                            (currentPage - 1) * rowsPerPage + rowIdx + 1;
                          return (
                            <tr
                              key={globalRowNumber}
                              className="hover:bg-zinc-800/40 transition-colors"
                            >
                              <td className="py-2 px-3 text-[11px] text-zinc-500 font-mono tabular-nums select-none">
                                {globalRowNumber}
                              </td>
                              {headers.map((header) => (
                                <td
                                  key={header}
                                  className="py-2 px-3.5 text-zinc-200 whitespace-nowrap max-w-xs truncate font-mono text-[12px]"
                                  title={row[header]}
                                >
                                  {row[header]}
                                </td>
                              ))}
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Footer */}
                {filteredRows.length > 0 && (
                  <div className="border-t border-zinc-800 px-4 py-2 bg-zinc-900/90 flex items-center justify-between text-xs text-zinc-400">
                    <span className="tabular-nums">
                      Page{' '}
                      <strong className="text-zinc-200 font-medium">
                        {currentPage}
                      </strong>{' '}
                      of{' '}
                      <strong className="text-zinc-200 font-medium">
                        {totalPages}
                      </strong>
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        disabled={currentPage === 1}
                        className="p-1 rounded border border-zinc-800 bg-zinc-950 text-zinc-300 disabled:opacity-35 hover:bg-zinc-800 cursor-pointer"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setCurrentPage((p) => Math.min(totalPages, p + 1))
                        }
                        disabled={currentPage === totalPages}
                        className="p-1 rounded border border-zinc-800 bg-zinc-950 text-zinc-300 disabled:opacity-35 hover:bg-zinc-800 cursor-pointer"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </section>
            </>
          )}
        </main>
      </div>
    </div>
  );
}