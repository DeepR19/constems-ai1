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

const OPERATORS: { value: Operator; label: string; needsValue: boolean }[] = [
  { value: 'contains', label: 'Contains', needsValue: true },
  { value: 'not_contains', label: 'Does not contain', needsValue: true },
  { value: 'equals', label: 'Equals', needsValue: true },
  { value: 'not_equals', label: 'Not equals', needsValue: true },
  { value: 'starts_with', label: 'Starts with', needsValue: true },
  { value: 'ends_with', label: 'Ends with', needsValue: true },
  { value: 'greater_than', label: 'Greater than (>)', needsValue: true },
  { value: 'less_than', label: 'Less than (<)', needsValue: true },
  { value: 'is_empty', label: 'Is empty', needsValue: false },
  { value: 'is_not_empty', label: 'Is not empty', needsValue: false },
];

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
  const [currentPage, setCurrentPage] = useState(1);
  const rowsPerPage = 25;

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load and parse a specific CSV from the uploads folder
  const loadCSVFile = useCallback(async (filename: string) => {
    setIsLoadingTable(true);
    setError(null);
    setSelectedFile(filename);
    setFilters([]);
    setGlobalSearch('');
    setCurrentPage(1);

    try {
      const res = await fetch(`/api/files/${encodeURIComponent(filename)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to read file');

      setHeaders(data.headers || []);
      setRows(data.rows || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error loading CSV');
      setHeaders([]);
      setRows([]);
    } finally {
      setIsLoadingTable(false);
    }
  }, []);

  // Fetch stored file list (reusable after upload/delete)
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


  // Upload handler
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

  // Delete handler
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
        }
        fetchFiles(false);
      }
    } catch {
      setError('Failed to delete file.');
    }
  };

  // Dynamic Filter Management
  const addFilter = () => {
    if (headers.length === 0) return;
    const newRule: FilterRule = {
      id: crypto.randomUUID(),
      column: headers[0],
      operator: 'contains',
      value: '',
      enabled: true,
    };
    setFilters((prev) => [...prev, newRule]);
    setCurrentPage(1);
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

  const clearAllFilters = () => {
    setFilters([]);
    setGlobalSearch('');
    setCurrentPage(1);
  };

  // Evaluate single filter rule against a row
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

  // Apply active filters + global search
  const filteredRows = useMemo(() => {
    const activeRules = filters.filter((f) => {
      if (!f.enabled) return false;
      const opMeta = OPERATORS.find((o) => o.value === f.operator);
      if (opMeta?.needsValue && f.value.trim() === '') return false;
      return true;
    });

    return rows.filter((row) => {
      // 1. Global quick search
      if (globalSearch.trim() !== '') {
        const query = globalSearch.toLowerCase();
        const matchesGlobal = headers.some((h) =>
          (row[h] ?? '').toLowerCase().includes(query)
        );
        if (!matchesGlobal) return false;
      }

      // 2. Column filter rules
      if (activeRules.length === 0) return true;

      if (matchMode === 'AND') {
        return activeRules.every((rule) => evaluateRule(row, rule));
      } else {
        return activeRules.some((rule) => evaluateRule(row, rule));
      }
    });
  }, [rows, headers, filters, matchMode, globalSearch]);

  // Pagination slice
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

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Navbar */}
      <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="bg-indigo-600 text-white p-2 rounded-lg">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold leading-tight">CSV Studio</h1>
            <p className="text-xs text-slate-500">
              Upload, store locally, and dynamically filter CSV datasets
            </p>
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
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg transition cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            {isUploading ? 'Uploading...' : 'Upload CSV'}
          </button>
        </div>
      </header>

      {error && (
        <div className="bg-red-50 border-b border-red-200 text-red-700 px-6 py-2.5 text-sm flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => setError(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
        {/* Left Sidebar: Stored Files in /uploads */}
        <aside className="w-full md:w-72 bg-white border-b md:border-b-0 md:border-r border-slate-200 p-4 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Stored Files ({files.length})
            </h2>
          </div>

          {files.length === 0 ? (
            <div
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-slate-200 rounded-xl p-6 text-center cursor-pointer hover:border-indigo-400 transition"
            >
              <Upload className="w-6 h-6 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-700">No CSV files yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Click here to upload your first file
              </p>
            </div>
          ) : (
            <ul className="space-y-1.5 overflow-y-auto flex-1">
              {files.map((file) => {
                const isSelected = selectedFile === file.name;
                // Strip leading timestamp for cleaner display
                const displayName = file.name.replace(/^\d+-/, '');

                return (
                  <li
                    key={file.name}
                    onClick={() => loadCSVFile(file.name)}
                    className={`group flex items-center justify-between p-2.5 rounded-lg cursor-pointer text-sm transition ${isSelected
                      ? 'bg-indigo-50 text-indigo-700 font-medium border border-indigo-200'
                      : 'hover:bg-slate-100 text-slate-700 border border-transparent'
                      }`}
                  >
                    <div className="min-w-0 pr-2">
                      <p className="truncate" title={file.name}>
                        {displayName}
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {formatBytes(file.size)}
                      </p>
                    </div>
                    <button
                      onClick={(e) => handleDeleteFile(e, file.name)}
                      title="Delete file"
                      className="opacity-0 group-hover:opacity-100 p-1.5 text-slate-400 hover:text-red-600 rounded transition"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        {/* Right Content: Filter Builder + Data Table */}
        <main className="flex-1 p-6 overflow-y-auto flex flex-col gap-5">
          {!selectedFile ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center bg-white rounded-xl border border-slate-200 p-12">
              <FileSpreadsheet className="w-12 h-12 text-slate-300 mb-3" />
              <h3 className="text-base font-semibold text-slate-800">
                Select or Upload a CSV File
              </h3>
              <p className="text-sm text-slate-500 max-w-md mt-1">
                Uploaded files are saved in your project&apos;s <code className="bg-slate-100 px-1.5 py-0.5 rounded">/uploads</code> directory and can be inspected and filtered here anytime.
              </p>
            </div>
          ) : isLoadingTable ? (
            <div className="flex-1 flex items-center justify-center bg-white rounded-xl border border-slate-200">
              <p className="text-sm text-slate-500">Parsing CSV data...</p>
            </div>
          ) : (
            <>
              {/* Dynamic Filter Panel */}
              <section className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <Filter className="w-4 h-4 text-indigo-600" />
                    <h2 className="text-sm font-semibold">Filters</h2>
                    <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                      Showing {filteredRows.length} of {rows.length} rows
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {/* Global Quick Search */}
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={globalSearch}
                        onChange={(e) => {
                          setGlobalSearch(e.target.value);
                          setCurrentPage(1);
                        }}
                        placeholder="Quick search all columns..."
                        className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500 w-52"
                      />
                    </div>

                    {filters.length > 1 && (
                      <select
                        value={matchMode}
                        onChange={(e) => setMatchMode(e.target.value as 'AND' | 'OR')}
                        className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-slate-50 font-medium"
                      >
                        <option value="AND">Match ALL rules (AND)</option>
                        <option value="OR">Match ANY rule (OR)</option>
                      </select>
                    )}

                    <button
                      onClick={addFilter}
                      className="inline-flex items-center gap-1 text-xs font-medium bg-indigo-50 text-indigo-700 hover:bg-indigo-100 px-3 py-1.5 rounded-lg transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Filter
                    </button>

                    {(filters.length > 0 || globalSearch) && (
                      <button
                        onClick={clearAllFilters}
                        className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800 px-2 py-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reset
                      </button>
                    )}
                  </div>
                </div>

                {/* Active Filter Rows */}
                {filters.length === 0 ? (
                  <p className="text-xs text-slate-400 pt-3">
                    No column filters applied. Click <strong>Add Filter</strong> to narrow down results by specific columns.
                  </p>
                ) : (
                  <div className="space-y-2.5 pt-3">
                    {filters.map((rule, index) => {
                      const opConfig = OPERATORS.find(
                        (o) => o.value === rule.operator
                      );

                      return (
                        <div
                          key={rule.id}
                          className={`flex flex-wrap items-center gap-2 p-2 rounded-lg border ${rule.enabled
                            ? 'bg-slate-50 border-slate-200'
                            : 'bg-slate-50/50 border-slate-100 opacity-60'
                            }`}
                        >
                          <input
                            type="checkbox"
                            checked={rule.enabled}
                            onChange={(e) =>
                              updateFilter(rule.id, { enabled: e.target.checked })
                            }
                            title="Enable/disable filter"
                            className="rounded text-indigo-600"
                          />

                          <span className="text-xs font-medium text-slate-400 w-12">
                            {index === 0 ? 'Where' : matchMode}
                          </span>

                          {/* Column Selector */}
                          <select
                            value={rule.column}
                            onChange={(e) =>
                              updateFilter(rule.id, { column: e.target.value })
                            }
                            className="text-xs border border-slate-200 bg-white rounded-md px-2.5 py-1.5 font-medium"
                          >
                            {headers.map((header) => (
                              <option key={header} value={header}>
                                {header}
                              </option>
                            ))}
                          </select>

                          {/* Operator Selector */}
                          <select
                            value={rule.operator}
                            onChange={(e) =>
                              updateFilter(rule.id, {
                                operator: e.target.value as Operator,
                              })
                            }
                            className="text-xs border border-slate-200 bg-white rounded-md px-2.5 py-1.5"
                          >
                            {OPERATORS.map((op) => (
                              <option key={op.value} value={op.value}>
                                {op.label}
                              </option>
                            ))}
                          </select>

                          {/* Value Input */}
                          {opConfig?.needsValue && (
                            <input
                              type="text"
                              value={rule.value}
                              onChange={(e) =>
                                updateFilter(rule.id, { value: e.target.value })
                              }
                              placeholder="Enter filter value..."
                              className="text-xs border border-slate-200 bg-white rounded-md px-2.5 py-1.5 flex-1 min-w-[160px] focus:outline-none focus:border-indigo-500"
                            />
                          )}

                          <button
                            onClick={() => removeFilter(rule.id)}
                            title="Remove filter"
                            className="p-1 text-slate-400 hover:text-red-600 ml-auto cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Data Table */}
              <section className="bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col flex-1 shadow-xs">
                <div className="overflow-x-auto flex-1">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200">
                        <th className="py-2.5 px-3 text-xs font-semibold text-slate-400 w-12">
                          #
                        </th>
                        {headers.map((header) => (
                          <th
                            key={header}
                            className="py-2.5 px-4 text-xs font-semibold text-slate-700 whitespace-nowrap"
                          >
                            {header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {paginatedRows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={headers.length + 1}
                            className="py-12 text-center text-sm text-slate-400"
                          >
                            No rows match your current filters.
                          </td>
                        </tr>
                      ) : (
                        paginatedRows.map((row, rowIdx) => {
                          const globalRowNumber =
                            (currentPage - 1) * rowsPerPage + rowIdx + 1;
                          return (
                            <tr
                              key={globalRowNumber}
                              className="hover:bg-slate-50/80 transition"
                            >
                              <td className="py-2 px-3 text-xs text-slate-400 font-mono">
                                {globalRowNumber}
                              </td>
                              {headers.map((header) => (
                                <td
                                  key={header}
                                  className="py-2 px-4 text-slate-700 whitespace-nowrap max-w-xs truncate"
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
                  <div className="border-t border-slate-200 px-4 py-2.5 bg-slate-50 flex items-center justify-between text-xs text-slate-600">
                    <span>
                      Page <strong>{currentPage}</strong> of{' '}
                      <strong>{totalPages}</strong>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        disabled={currentPage === 1}
                        className="p-1.5 rounded border border-slate-200 bg-white disabled:opacity-40 hover:bg-slate-100 cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() =>
                          setCurrentPage((p) => Math.min(totalPages, p + 1))
                        }
                        disabled={currentPage === totalPages}
                        className="p-1.5 rounded border border-slate-200 bg-white disabled:opacity-40 hover:bg-slate-100 cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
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