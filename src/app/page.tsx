'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Database,
  Plus,
  Trash2,
  Settings,
  Terminal,
  Table as TableIcon,
  Play,
  LogOut,
  Cpu,
  RefreshCw,
  Info,
  X,
  FileCode,
  Edit2,
  FolderOpen,
  Folder,
  ChevronRight,
  ChevronDown,
  AlertCircle,
} from 'lucide-react';
import type { TableSchema, TableColumn, SchemaInfo, TableInfo } from '@/lib/discord-db';

type ToastType = 'success' | 'error' | 'info';
type DocumentationLanguage = 'typescript' | 'javascript' | 'python' | 'curl';

interface SchemaGroup {
  schema: SchemaInfo | null; // null = uncategorized
  tables: TableInfo[];
}

const documentation: Record<
  DocumentationLanguage,
  { label: string; title: string; description: string; setup: string; examples: { title: string; code: string }[] }
> = {
  typescript: {
    label: 'TypeScript',
    title: 'TypeScript SDK',
    description: 'Use the typed DiscordDB client included in this project for fluent queries.',
    setup: "import { DiscordDB } from './src/lib/discord-db';",
    examples: [
      {
        title: 'Connect and query',
        code: `const db = new DiscordDB({
  token: process.env.DISCORD_BOT_TOKEN!,
  guildId: process.env.DISCORD_GUILD_ID!,
});

const adults = await db.select('users')
  .where('age', '>=', 18)
  .execute();`,
      },
      {
        title: 'Insert a record',
        code: `const user = await db.insert('users', {
  name: 'Alice',
  age: 25,
  admin: false,
}).execute();`,
      },
    ],
  },
  javascript: {
    label: 'JavaScript',
    title: 'JavaScript / Node.js',
    description: 'Call the HTTP API with the built-in fetch available in Node.js 18 or newer.',
    setup: 'Node.js 18+ (or install a fetch-compatible HTTP client).',
    examples: [
      {
        title: 'Query records',
        code: `const response = await fetch('https://YOUR-DCDB-URL/api/db', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-discord-token': process.env.DISCORD_BOT_TOKEN,
    'x-guild-id': process.env.DISCORD_GUILD_ID,
  },
  body: JSON.stringify({
    action: 'select',
    table: 'users',
    conditions: [{ field: 'age', operator: '>=', value: 18 }],
  }),
});

const { data } = await response.json();`,
      },
      {
        title: 'Insert a record',
        code: `await fetch('https://YOUR-DCDB-URL/api/db', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-discord-token': process.env.DISCORD_BOT_TOKEN,
    'x-guild-id': process.env.DISCORD_GUILD_ID,
  },
  body: JSON.stringify({
    action: 'insert',
    table: 'users',
    data: { name: 'Alice', age: 25 },
  }),
});`,
      },
    ],
  },
  python: {
    label: 'Python',
    title: 'Python',
    description: 'Use the requests package to access the same HTTP API from Python.',
    setup: 'pip install requests',
    examples: [
      {
        title: 'Query records',
        code: `import os
import requests

response = requests.post(
    'https://YOUR-DCDB-URL/api/db',
    headers={
        'x-discord-token': os.environ['DISCORD_BOT_TOKEN'],
        'x-guild-id': os.environ['DISCORD_GUILD_ID'],
    },
    json={
        'action': 'select',
        'table': 'users',
        'conditions': [{'field': 'age', 'operator': '>=', 'value': 18}],
    },
)
response.raise_for_status()
adults = response.json()['data']`,
      },
      {
        title: 'Insert a record',
        code: `requests.post(
    'https://YOUR-DCDB-URL/api/db',
    headers={
        'x-discord-token': os.environ['DISCORD_BOT_TOKEN'],
        'x-guild-id': os.environ['DISCORD_GUILD_ID'],
    },
    json={
        'action': 'insert',
        'table': 'users',
        'data': {'name': 'Alice', 'age': 25},
    },
).raise_for_status()`,
      },
    ],
  },
  curl: {
    label: 'cURL',
    title: 'cURL / REST',
    description: 'Use the REST API from scripts, CI pipelines, or any HTTP-capable language.',
    setup: 'Endpoint: POST https://YOUR-DCDB-URL/api/db',
    examples: [
      {
        title: 'Query records',
        code: `curl -X POST https://YOUR-DCDB-URL/api/db \\
  -H "Content-Type: application/json" \\
  -H "x-discord-token: $DISCORD_BOT_TOKEN" \\
  -H "x-guild-id: $DISCORD_GUILD_ID" \\
  -d '{
    "action": "select",
    "table": "users",
    "conditions": [{"field": "age", "operator": ">=", "value": 18}]
  }'`,
      },
      {
        title: 'Insert a record',
        code: `curl -X POST https://YOUR-DCDB-URL/api/db \\
  -H "Content-Type: application/json" \\
  -H "x-discord-token: $DISCORD_BOT_TOKEN" \\
  -H "x-guild-id: $DISCORD_GUILD_ID" \\
  -d '{
    "action": "insert",
    "table": "users",
    "data": {"name": "Alice", "age": 25}
  }'`,
      },
    ],
  },
};

// ─── API helper ──────────────────────────────────────────────────────────────

async function dbFetch(
  action: string,
  payload: Record<string, unknown>,
  token: string,
  guildId: string,
) {
  const res = await fetch('/api/db', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-discord-token': token,
      'x-guild-id': guildId,
    },
    body: JSON.stringify({ action, ...payload }),
  });
  return res.json() as Promise<Record<string, unknown>>;
}

// ─── Component ───────────────────────────────────────────────────────────────

export default function Home() {
  // Connection
  const [token, setToken] = useState('');
  const [guildId, setGuildId] = useState('');
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);

  // DB Structure
  const [schemas, setSchemas] = useState<SchemaInfo[]>([]);
  const [tables, setTables] = useState<TableInfo[]>([]);
  const [expandedSchemas, setExpandedSchemas] = useState<Set<string>>(new Set());

  // Selected state
  const [selectedTable, setSelectedTable] = useState<TableInfo | null>(null);
  const [tableRows, setTableRows] = useState<Record<string, unknown>[]>([]);
  const [isLoadingRows, setIsLoadingRows] = useState(false);

  // Views
  const [activeTab, setActiveTab] = useState<'browse' | 'schema' | 'query' | 'sdk'>('browse');
  const [documentationLanguage, setDocumentationLanguage] = useState<DocumentationLanguage>('typescript');

  // SQL query editor
  const [sqlQuery, setSqlQuery] = useState('');
  const [queryResult, setQueryResult] = useState<unknown>(null);
  const [isExecutingQuery, setIsExecutingQuery] = useState(false);

  // Toasts
  const [toast, setToast] = useState<{ message: string; type: ToastType } | null>(null);

  // Modals
  const [showCreateSchemaModal, setShowCreateSchemaModal] = useState(false);
  const [newSchemaName, setNewSchemaName] = useState('');

  const [showCreateTableModal, setShowCreateTableModal] = useState(false);
  const [newTableName, setNewTableName] = useState('');
  const [newTableSchemaId, setNewTableSchemaId] = useState<string>('');
  const [newTableColumns, setNewTableColumns] = useState<TableColumn[]>([
    { name: 'id', type: 'number', primary: true },
  ]);

  const [showAddRowModal, setShowAddRowModal] = useState(false);
  const [addRowData, setAddRowData] = useState<Record<string, unknown>>({});
  const [editingRow, setEditingRow] = useState<Record<string, unknown> | null>(null);
  const [rowSaving, setRowSaving] = useState(false);

  const [showAddColumnModal, setShowAddColumnModal] = useState(false);
  const [newColName, setNewColName] = useState('');
  const [newColType, setNewColType] = useState<TableColumn['type']>('string');

  // ── Toast helper ───────────────────────────────────────────────────────────

  const showToast = useCallback((message: string, type: ToastType = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  }, []);

  // ── Load saved credentials ─────────────────────────────────────────────────

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const t = localStorage.getItem('dcdb_token');
      const g = localStorage.getItem('dcdb_guild_id');
      if (t) setToken(t);
      if (g) setGuildId(g);
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  // ── Refresh DB structure ───────────────────────────────────────────────────

  const refreshAll = useCallback(async () => {
    const [schemasRes, tablesRes] = await Promise.all([
      dbFetch('listSchemas', {}, token, guildId),
      dbFetch('listTables', {}, token, guildId),
    ]);
    if (schemasRes.success) setSchemas(schemasRes.data as SchemaInfo[]);
    if (tablesRes.success) {
      const newTables = tablesRes.data as TableInfo[];
      setTables(newTables);
      // Re-sync selected table schema
      if (selectedTable) {
        const updated = newTables.find((t) => t.id === selectedTable.id);
        if (updated) setSelectedTable(updated);
      }
    }
  }, [token, guildId, selectedTable]);

  // ── Connect ────────────────────────────────────────────────────────────────

  const handleConnect = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!token || !guildId) {
      showToast('Fill in both Bot Token and Guild ID.', 'error');
      return;
    }
    setIsConnecting(true);
    try {
      const [schemasRes, tablesRes] = await Promise.all([
        dbFetch('listSchemas', {}, token, guildId),
        dbFetch('listTables', {}, token, guildId),
      ]);

      if (!schemasRes.success && !tablesRes.success) {
        showToast(
          (schemasRes.error as string) || 'Failed to connect. Check your credentials.',
          'error',
        );
        return;
      }

      setSchemas((schemasRes.data as SchemaInfo[]) ?? []);
      setTables((tablesRes.data as TableInfo[]) ?? []);
      setIsConnected(true);
      localStorage.setItem('dcdb_token', token);
      localStorage.setItem('dcdb_guild_id', guildId);
      showToast('Connected successfully!');
    } catch {
      showToast('Connection error. Check your network.', 'error');
    } finally {
      setIsConnecting(false);
    }
  };

  const handleDisconnect = () => {
    setIsConnected(false);
    setToken('');
    setGuildId('');
    setSchemas([]);
    setTables([]);
    setSelectedTable(null);
    localStorage.removeItem('dcdb_token');
    localStorage.removeItem('dcdb_guild_id');
    showToast('Disconnected.', 'info');
  };

  // ── Select table ───────────────────────────────────────────────────────────

  const handleSelectTable = async (table: TableInfo) => {
    setSelectedTable(table);
    setTableRows([]);
    setActiveTab('browse');
    setIsLoadingRows(true);
    try {
      const res = await dbFetch(
        'select',
        { table: table.name, tableId: table.id },
        token,
        guildId,
      );
      if (res.success) {
        setTableRows(res.data as Record<string, unknown>[]);
      } else {
        showToast((res.error as string) || 'Failed to fetch rows.', 'error');
      }
    } finally {
      setIsLoadingRows(false);
    }
  };

  // ── Schema (category) ops ─────────────────────────────────────────────────

  const handleCreateSchema = async () => {
    if (!newSchemaName) { showToast('Schema name is required.', 'error'); return; }
    const res = await dbFetch('createSchema', { schemaName: newSchemaName }, token, guildId);
    if (res.success) {
      showToast(`Schema "${newSchemaName}" created.`);
      setShowCreateSchemaModal(false);
      setNewSchemaName('');
      await refreshAll();
    } else {
      showToast((res.error as string) || 'Failed to create schema.', 'error');
    }
  };

  const handleDropSchema = async (schema: SchemaInfo) => {
    if (
      !confirm(
        `Drop schema "${schema.name}"? This will delete the Discord category AND all tables inside it!`,
      )
    )
      return;
    const res = await dbFetch('dropSchema', { schemaId: schema.id }, token, guildId);
    if (res.success) {
      showToast(`Schema "${schema.name}" dropped.`);
      if (selectedTable?.parentId === schema.id) {
        setSelectedTable(null);
        setTableRows([]);
      }
      await refreshAll();
    } else {
      showToast((res.error as string) || 'Failed to drop schema.', 'error');
    }
  };

  // ── Table (channel) ops ────────────────────────────────────────────────────

  const handleCreateTable = async () => {
    if (!newTableName) { showToast('Table name is required.', 'error'); return; }
    const payload: Record<string, unknown> = {
      table: newTableName,
      schema: { columns: newTableColumns },
    };
    if (newTableSchemaId) payload.schemaId = newTableSchemaId;

    const res = await dbFetch('createTable', payload, token, guildId);
    if (res.success) {
      showToast(`Table "${newTableName}" created.`);
      setShowCreateTableModal(false);
      setNewTableName('');
      setNewTableColumns([{ name: 'id', type: 'number', primary: true }]);
      setNewTableSchemaId('');
      await refreshAll();
    } else {
      showToast((res.error as string) || 'Failed to create table.', 'error');
    }
  };

  const handleDropTable = async (table: TableInfo) => {
    if (
      !confirm(`Drop table "${table.name}"? All its rows (messages) will be permanently deleted!`)
    )
      return;
    const res = await dbFetch('dropTable', { tableId: table.id }, token, guildId);
    if (res.success) {
      showToast(`Table "${table.name}" dropped.`);
      if (selectedTable?.id === table.id) {
        setSelectedTable(null);
        setTableRows([]);
      }
      await refreshAll();
    } else {
      showToast((res.error as string) || 'Failed to drop table.', 'error');
    }
  };

  // ── Row ops ────────────────────────────────────────────────────────────────

  const handleSaveRow = async () => {
    if (!selectedTable) return;
    setRowSaving(true);
    try {
      const isEditing = !!editingRow;
      const data = { ...addRowData };
      delete data._discord_message_id;
      if (isEditing) {
        const primaryCol = selectedTable.schema?.columns.find((c) => c.primary);
        const pkValue = editingRow![primaryCol?.name ?? 'id'];
        delete data[primaryCol?.name ?? 'id'];
        const res = await dbFetch(
          'update',
          {
            table: selectedTable.name,
            tableId: selectedTable.id,
            data,
            conditions: [{ field: primaryCol?.name ?? 'id', operator: '=', value: pkValue }],
          },
          token,
          guildId,
        );
        if (res.success) {
          showToast('Row updated.');
        } else {
          showToast((res.error as string) || 'Update failed.', 'error');
          return;
        }
      } else {
        const res = await dbFetch(
          'insert',
          { table: selectedTable.name, tableId: selectedTable.id, data },
          token,
          guildId,
        );
        if (res.success) {
          showToast('Row inserted.');
        } else {
          showToast((res.error as string) || 'Insert failed.', 'error');
          return;
        }
      }
      setShowAddRowModal(false);
      setAddRowData({});
      setEditingRow(null);
      await handleSelectTable(selectedTable);
    } finally {
      setRowSaving(false);
    }
  };

  const handleDeleteRow = async (row: Record<string, unknown>) => {
    if (!selectedTable || !confirm('Delete this row?')) return;
    const primaryCol = selectedTable.schema?.columns.find((c) => c.primary);
    const pkValue = row[primaryCol?.name ?? 'id'];
    const res = await dbFetch(
      'delete',
      {
        table: selectedTable.name,
        tableId: selectedTable.id,
        conditions: [{ field: primaryCol?.name ?? 'id', operator: '=', value: pkValue }],
      },
      token,
      guildId,
    );
    if (res.success) {
      showToast('Row deleted.');
      await handleSelectTable(selectedTable);
    } else {
      showToast((res.error as string) || 'Delete failed.', 'error');
    }
  };

  // ── Column ops ────────────────────────────────────────────────────────────

  const patchSchema = async (newSchema: TableSchema) => {
    if (!selectedTable) return false;
    const res = await dbFetch(
      'updateSchema',
      { table: selectedTable.name, tableId: selectedTable.id, schema: newSchema },
      token,
      guildId,
    );
    if (res.success) {
      await refreshAll();
      return true;
    }
    showToast((res.error as string) || 'Schema update failed.', 'error');
    return false;
  };

  const handleAddColumn = async () => {
    if (!selectedTable || !newColName) return;
    const currentCols = selectedTable.schema?.columns ?? [];
    if (currentCols.some((c) => c.name === newColName)) {
      showToast('Column already exists.', 'error');
      return;
    }
    const ok = await patchSchema({
      columns: [...currentCols, { name: newColName, type: newColType }],
    });
    if (ok) {
      showToast(`Column "${newColName}" added.`);
      setShowAddColumnModal(false);
      setNewColName('');
    }
  };

  const handleDropColumn = async (colName: string) => {
    if (!selectedTable || !confirm(`Drop column "${colName}"?`)) return;
    const filtered = (selectedTable.schema?.columns ?? []).filter((c) => c.name !== colName);
    const ok = await patchSchema({ columns: filtered });
    if (ok) showToast(`Column "${colName}" dropped.`);
  };

  // ── SQL query editor ──────────────────────────────────────────────────────

  const handleRunQuery = async () => {
    setIsExecutingQuery(true);
    setQueryResult(null);
    try {
      const query = sqlQuery.trim();
      const lower = query.toLowerCase();
      let action = '';
      let table = '';
      let conditions: unknown[] = [];
      let data: Record<string, unknown> | null = null;
      let columns: string[] | undefined;

      if (lower.startsWith('select')) {
        action = 'select';
        const m = query.match(/select\s+(.+?)\s+from\s+([a-z0-9_-]+)(?:\s+where\s+(.+))?$/i);
        if (!m) throw new Error('Syntax: SELECT * FROM table [WHERE field op value]');
        columns = m[1].trim() === '*' ? undefined : m[1].split(',').map((column) => column.trim());
        if (columns?.some((column) => !column)) throw new Error('SELECT columns cannot be empty.');
        table = m[2];
        if (m[3]) conditions = [parseWhere(m[3])];
      } else if (lower.startsWith('insert into')) {
        action = 'insert';
        const m = query.match(/insert\s+into\s+([a-z0-9_-]+)\s*\((.+?)\)\s*values\s*\((.+?)\)$/i);
        if (!m) throw new Error("Syntax: INSERT INTO table (col1, col2) VALUES ('v1', v2)");
        table = m[1];
        const cols = m[2].split(',').map((s) => s.trim());
        const vals = m[3].split(',').map(parseValue);
        data = Object.fromEntries(cols.map((c, i) => [c, vals[i]]));
      } else if (lower.startsWith('update')) {
        action = 'update';
        const m = query.match(/update\s+([a-z0-9_-]+)\s+set\s+(\w+)\s*=\s*(.+?)(?:\s+where\s+(.+))?$/i);
        if (!m) throw new Error("Syntax: UPDATE table SET col = value [WHERE field op val]");
        table = m[1];
        data = { [m[2]]: parseValue(m[3].trim()) };
        if (m[4]) conditions = [parseWhere(m[4])];
      } else if (lower.startsWith('delete from')) {
        action = 'delete';
        const m = query.match(/delete\s+from\s+([a-z0-9_-]+)(?:\s+where\s+(.+))?$/i);
        if (!m) throw new Error('Syntax: DELETE FROM table [WHERE field op value]');
        table = m[1];
        if (m[2]) conditions = [parseWhere(m[2])];
      } else {
        throw new Error('Unsupported. Use SELECT, INSERT INTO, UPDATE, or DELETE FROM.');
      }

      const payload: Record<string, unknown> = { table, conditions };
      if (data) payload.data = data;
      if (columns) payload.columns = columns;
      const res = await dbFetch(action, payload, token, guildId);
      setQueryResult(res);
      if (res.success) { showToast('Query executed.'); await refreshAll(); }
      else showToast((res.error as string) || 'Query failed.', 'error');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error';
      setQueryResult({ error: msg });
      showToast(msg, 'error');
    } finally {
      setIsExecutingQuery(false);
    }
  };

  // ── Grouped sidebar data ──────────────────────────────────────────────────

  const schemaGroups: SchemaGroup[] = [
    ...schemas.map((s) => ({
      schema: s,
      tables: tables.filter((t) => t.parentId === s.id),
    })),
    {
      schema: null,
      tables: tables.filter((t) => !t.parentId || !schemas.some((s) => s.id === t.parentId)),
    },
  ].filter((g) => g.schema !== null || g.tables.length > 0);

  const toggleSchema = (id: string) => {
    setExpandedSchemas((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      {/* Toast */}
      {toast && (
        <div
          className={`fixed top-4 right-4 z-50 px-4 py-3 rounded-xl shadow-2xl flex items-center gap-3 border text-sm animate-fade-in-up ${
            toast.type === 'success'
              ? 'bg-emerald-950/90 border-emerald-600 text-emerald-300'
              : toast.type === 'error'
              ? 'bg-rose-950/90 border-rose-600 text-rose-300'
              : 'bg-slate-900 border-blue-600 text-blue-300'
          }`}
        >
          {toast.type === 'error' && <AlertCircle className="w-4 h-4 shrink-0" />}
          {toast.message}
        </div>
      )}

      {/* Header */}
      <header className="border-b border-slate-800 bg-slate-900/60 backdrop-blur-md px-6 py-3.5 flex items-center justify-between sticky top-0 z-30">
        <div className="flex items-center gap-3">
          <div className="bg-indigo-600 p-2 rounded-lg shadow-lg shadow-indigo-600/30">
            <Database className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-white flex items-center gap-2">
              DcDB
              <span className="text-[10px] bg-indigo-500/20 text-indigo-400 border border-indigo-500/30 px-2 py-0.5 rounded-full font-mono">
                Discord SQL Engine
              </span>
            </h1>
          </div>
        </div>

        {isConnected && (
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 bg-slate-800/80 px-3 py-1.5 rounded-lg border border-slate-700 text-xs font-mono text-slate-300">
              <span className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
              {guildId}
            </div>
            <button
              onClick={handleDisconnect}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-400 hover:text-rose-300 bg-rose-950/20 hover:bg-rose-950/40 border border-rose-900/50 hover:border-rose-700 rounded-lg transition-all cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" /> Disconnect
            </button>
          </div>
        )}
      </header>

      {!isConnected ? (
        /* ── Login ─────────────────────────────────────────────────────────── */
        <div className="flex-1 flex items-center justify-center p-6 relative overflow-hidden bg-grid-pattern">
          <div className="absolute inset-0 bg-gradient-to-br from-indigo-950/20 via-slate-950 to-violet-950/20" />
          <div className="absolute top-1/4 left-1/4 w-80 h-80 bg-indigo-600/8 rounded-full filter blur-[100px]" />
          <div className="absolute bottom-1/4 right-1/4 w-80 h-80 bg-violet-600/8 rounded-full filter blur-[100px]" />

          <div className="w-full max-w-md bg-slate-900/80 border border-slate-800 p-8 rounded-2xl shadow-2xl relative z-10 backdrop-blur-md animate-fade-in-up">
            <div className="flex flex-col items-center mb-8">
              <div className="bg-indigo-600/10 text-indigo-400 p-4 rounded-2xl border border-indigo-500/20 mb-4">
                <Cpu className="w-10 h-10" />
              </div>
              <h2 className="text-2xl font-bold text-white text-center">Connect to Discord DB</h2>
              <p className="text-sm text-slate-400 text-center mt-2 max-w-xs">
                Your Discord Server becomes a relational database. Schemas = Categories, Tables = Channels.
              </p>
            </div>

            <form onSubmit={handleConnect} className="space-y-5">
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                  Discord Bot Token
                </label>
                <input
                  type="password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="MTIx..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-indigo-500 transition-colors"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                  Guild (Server) ID
                </label>
                <input
                  type="text"
                  value={guildId}
                  onChange={(e) => setGuildId(e.target.value)}
                  placeholder="119429..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-indigo-500 transition-colors font-mono"
                />
              </div>
              <button
                type="submit"
                disabled={isConnecting}
                className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white font-semibold py-3 rounded-xl transition-all shadow-lg shadow-indigo-600/20 flex items-center justify-center gap-2 cursor-pointer"
              >
                {isConnecting ? (
                  <><RefreshCw className="w-4 h-4 animate-spin" /> Connecting...</>
                ) : (
                  <><Play className="w-4 h-4 fill-current" /> Initialize Connection</>
                )}
              </button>
            </form>

            <div className="mt-6 border-t border-slate-800 pt-5 text-xs text-slate-500 space-y-1.5">
              <p className="flex items-start gap-1.5"><Info className="w-3.5 h-3.5 mt-0.5 text-indigo-400 shrink-0" /> Create a Discord App at developer.discord.com</p>
              <p className="flex items-start gap-1.5"><Info className="w-3.5 h-3.5 mt-0.5 text-indigo-400 shrink-0" /> Bot needs: Manage Channels, Send Messages, Read Message History, Manage Messages</p>
              <p className="flex items-start gap-1.5"><Info className="w-3.5 h-3.5 mt-0.5 text-indigo-400 shrink-0" /> Dedicate a full server for the database</p>
            </div>
          </div>
        </div>
      ) : (
        /* ── Dashboard ──────────────────────────────────────────────────────── */
        <div className="flex-1 flex overflow-hidden">
          {/* Sidebar */}
          <aside className="w-72 border-r border-slate-800 bg-slate-950/60 flex flex-col">
            {/* Sidebar header */}
            <div className="p-3 border-b border-slate-800/60 flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                Schemas &amp; Tables
              </span>
              <div className="flex gap-1.5">
                <button
                  onClick={refreshAll}
                  className="p-1.5 text-slate-500 hover:text-slate-300 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                  title="Refresh"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setShowCreateSchemaModal(true)}
                  className="p-1.5 text-slate-500 hover:text-violet-400 hover:bg-violet-950/30 rounded-lg transition-colors cursor-pointer"
                  title="New Schema (Category)"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setShowCreateTableModal(true)}
                  className="p-1.5 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-white transition-colors cursor-pointer"
                  title="New Table (Channel)"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Schema tree */}
            <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
              {schemaGroups.length === 0 ? (
                <div className="text-center py-8 text-slate-600 text-xs px-4">
                  No schemas or tables yet.<br />Create a schema (category) first.
                </div>
              ) : (
                schemaGroups.map((group) => {
                  const schemaKey = group.schema?.id ?? '__uncategorized__';
                  const isExpanded = group.schema === null || expandedSchemas.has(schemaKey);

                  return (
                    <div key={schemaKey}>
                      {/* Schema row */}
                      <div className="flex items-center justify-between group rounded-lg hover:bg-slate-900 px-2 py-1.5 transition-colors">
                        <button
                          onClick={() => group.schema && toggleSchema(schemaKey)}
                          className="flex items-center gap-1.5 text-left flex-1 min-w-0 cursor-pointer"
                        >
                          {group.schema ? (
                            isExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            )
                          ) : (
                            <span className="w-3.5" />
                          )}
                          {group.schema ? (
                            <FolderOpen className="w-4 h-4 text-violet-400 shrink-0" />
                          ) : (
                            <Folder className="w-4 h-4 text-slate-500 shrink-0" />
                          )}
                          <span className="text-xs font-semibold text-slate-300 truncate">
                            {group.schema?.name ?? 'Uncategorized'}
                          </span>
                          <span className="text-[10px] text-slate-600 ml-auto shrink-0">
                            {group.tables.length}
                          </span>
                        </button>
                        {group.schema && (
                          <button
                            onClick={() => handleDropSchema(group.schema!)}
                            className="opacity-0 group-hover:opacity-100 p-0.5 text-rose-600 hover:text-rose-400 hover:bg-rose-950/30 rounded transition-all cursor-pointer shrink-0 ml-1"
                            title="Drop Schema"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>

                      {/* Tables inside schema */}
                      {isExpanded && (
                        <div className="ml-5 border-l border-slate-800/70 pl-2 mt-0.5 space-y-0.5">
                          {group.tables.length === 0 ? (
                            <p className="text-[10px] text-slate-600 px-2 py-1 italic">empty</p>
                          ) : (
                            group.tables.map((t) => (
                              <div key={t.id} className="flex items-center group rounded-lg hover:bg-slate-900 transition-colors">
                                <button
                                  onClick={() => handleSelectTable(t)}
                                  className={`flex items-center gap-2 px-2 py-1.5 text-xs flex-1 min-w-0 text-left cursor-pointer rounded-lg transition-colors ${
                                    selectedTable?.id === t.id
                                      ? 'text-indigo-400 font-semibold'
                                      : 'text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  <TableIcon className="w-3.5 h-3.5 shrink-0 text-indigo-500/70" />
                                  <span className="truncate">{t.name}</span>
                                </button>
                                <button
                                  onClick={() => handleDropTable(t)}
                                  className="opacity-0 group-hover:opacity-100 p-1 text-rose-600 hover:text-rose-400 hover:bg-rose-950/20 rounded transition-all cursor-pointer shrink-0 mr-1"
                                  title="Drop Table"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Bottom nav */}
            <div className="p-3 border-t border-slate-800/80 space-y-1.5">
              <button
                onClick={() => { setActiveTab('query'); setSelectedTable(null); }}
                className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold uppercase tracking-wider border cursor-pointer transition-colors ${
                  activeTab === 'query' && !selectedTable
                    ? 'bg-emerald-600/10 text-emerald-400 border-emerald-500/30'
                    : 'border-slate-800 text-slate-500 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                <Terminal className="w-3.5 h-3.5" /> SQL Query Editor
              </button>
              <button
                onClick={() => { setActiveTab('sdk'); setSelectedTable(null); }}
                className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold uppercase tracking-wider border cursor-pointer transition-colors ${
                  activeTab === 'sdk' && !selectedTable
                    ? 'bg-amber-600/10 text-amber-400 border-amber-500/30'
                    : 'border-slate-800 text-slate-500 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                  <FileCode className="w-3.5 h-3.5" /> Client Docs
              </button>
            </div>
          </aside>

          {/* Main */}
          <section className="flex-1 flex flex-col overflow-hidden">
            {selectedTable ? (
              <div className="flex-1 flex flex-col overflow-hidden">
                {/* Table header */}
                <div className="px-6 py-4 border-b border-slate-800/60 bg-slate-950/20 flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-bold text-white flex items-center gap-2">
                      {selectedTable.name}
                      <span className="text-xs bg-slate-800 text-slate-400 font-mono px-2 py-0.5 rounded border border-slate-700">
                        {tableRows.length} rows
                      </span>
                      {schemas.find((s) => s.id === selectedTable.parentId) && (
                        <span className="text-xs bg-violet-900/30 text-violet-400 border border-violet-700/40 px-2 py-0.5 rounded font-medium">
                          {schemas.find((s) => s.id === selectedTable.parentId)?.name}
                        </span>
                      )}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5 font-mono">#{selectedTable.id}</p>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="flex bg-slate-900 rounded-xl p-1 border border-slate-800">
                      {(['browse', 'schema'] as const).map((tab) => (
                        <button
                          key={tab}
                          onClick={() => setActiveTab(tab)}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-lg capitalize transition-colors cursor-pointer ${
                            activeTab === tab ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {tab === 'browse' ? 'Browse Rows' : 'Schema'}
                        </button>
                      ))}
                    </div>
                    <button
                      onClick={() => handleSelectTable(selectedTable)}
                      className="p-2 bg-slate-800 hover:bg-slate-700 rounded-xl text-slate-300 transition-colors cursor-pointer"
                      title="Refresh rows"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-hidden flex flex-col">
                  {/* ── Browse rows ── */}
                  {activeTab === 'browse' && (
                    <div className="flex-1 overflow-hidden flex flex-col p-5">
                      <div className="flex items-center justify-between mb-4">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Records</h3>
                        <button
                          onClick={() => {
                            const initial: Record<string, unknown> = {};
                            selectedTable.schema?.columns.forEach((c) => {
                              if (c.primary) return;
                              initial[c.name] = c.type === 'number' ? 0 : c.type === 'boolean' ? false : '';
                            });
                            setAddRowData(initial);
                            setEditingRow(null);
                            setShowAddRowModal(true);
                          }}
                          className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold py-2 px-3.5 rounded-xl flex items-center gap-1.5 cursor-pointer transition-all"
                        >
                          <Plus className="w-4 h-4" /> Insert Row
                        </button>
                      </div>

                      {isLoadingRows ? (
                        <div className="flex-1 flex flex-col items-center justify-center gap-3 text-slate-500">
                          <RefreshCw className="w-8 h-8 animate-spin text-indigo-400" />
                          <span className="text-sm">Loading from Discord channel history…</span>
                        </div>
                      ) : tableRows.length === 0 ? (
                        <div className="flex-1 border border-dashed border-slate-800 rounded-2xl flex flex-col items-center justify-center p-8 bg-slate-900/20">
                          <Database className="w-12 h-12 text-slate-700 mb-3" />
                          <p className="text-slate-400 text-sm font-medium">Table is empty</p>
                          <p className="text-xs text-slate-500 text-center max-w-sm mt-1">
                            Insert a row — it becomes a JSON message in the Discord channel.
                          </p>
                        </div>
                      ) : (
                        <div className="flex-1 overflow-auto border border-slate-800 rounded-xl bg-slate-950/60">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className="bg-slate-900 border-b border-slate-800">
                                {selectedTable.schema?.columns.map((col) => (
                                  <th key={col.name} className="px-4 py-3 text-xs font-bold uppercase text-slate-300 font-mono tracking-wider whitespace-nowrap">
                                    {col.name}
                                    {col.primary && (
                                      <span className="ml-1.5 text-[9px] bg-amber-500/20 text-amber-400 px-1.5 py-0.5 rounded font-sans uppercase">PK</span>
                                    )}
                                  </th>
                                ))}
                                <th className="px-4 py-3 text-right text-xs text-slate-500">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-900">
                              {tableRows.map((row, idx) => (
                                <tr key={idx} className="hover:bg-slate-900/50 transition-colors">
                                  {selectedTable.schema?.columns.map((col) => (
                                    <td key={col.name} className="px-4 py-3 text-sm font-mono text-slate-300 max-w-xs">
                                      <span className="block truncate">
                                        {col.type === 'json'
                                          ? JSON.stringify(row[col.name])
                                          : String(row[col.name] !== undefined ? row[col.name] : '')}
                                      </span>
                                    </td>
                                  ))}
                                  <td className="px-4 py-3 text-right">
                                    <div className="flex items-center justify-end gap-1.5">
                                      <button
                                        onClick={() => {
                                          setEditingRow(row);
                                          setAddRowData({ ...row });
                                          setShowAddRowModal(true);
                                        }}
                                        className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                                      >
                                        <Edit2 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        onClick={() => handleDeleteRow(row)}
                                        className="p-1.5 text-rose-500 hover:bg-rose-950/30 rounded-lg transition-colors cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}

                  {/* ── Schema view ── */}
                  {activeTab === 'schema' && (
                    <div className="flex-1 overflow-y-auto p-5 space-y-5">
                      <div className="flex items-center justify-between pb-4 border-b border-slate-800">
                        <div>
                          <h3 className="text-sm font-semibold text-slate-300">Column Definitions</h3>
                          <p className="text-xs text-slate-500 mt-0.5">Saved in the Discord channel topic as JSON.</p>
                        </div>
                        <button
                          onClick={() => setShowAddColumnModal(true)}
                          className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold py-2 px-3.5 rounded-xl flex items-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-4 h-4" /> Add Column
                        </button>
                      </div>

                      <div className="grid md:grid-cols-2 gap-5">
                        <div className="space-y-2">
                          {selectedTable.schema?.columns.map((col) => (
                            <div key={col.name} className="flex items-center justify-between bg-slate-900/60 border border-slate-800 p-3 rounded-xl">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="font-mono text-sm font-bold text-slate-100 truncate">{col.name}</span>
                                <span className="text-[10px] bg-slate-800 text-indigo-400 font-mono px-2 py-0.5 rounded border border-slate-700 uppercase shrink-0">
                                  {col.type}
                                </span>
                                {col.primary && (
                                  <span className="text-[9px] bg-amber-500/20 text-amber-400 border border-amber-500/30 px-1.5 py-0.5 rounded uppercase font-medium shrink-0">
                                    PK
                                  </span>
                                )}
                              </div>
                              {!col.primary && (
                                <button
                                  onClick={() => handleDropColumn(col.name)}
                                  className="text-slate-600 hover:text-rose-400 p-1 hover:bg-rose-950/20 rounded-lg transition-colors cursor-pointer shrink-0 ml-2"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>

                        <div className="border border-slate-800 bg-slate-900/20 rounded-2xl p-5 space-y-3">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                            <Settings className="w-4 h-4 text-indigo-400" /> Technical Info
                          </h4>
                          <div className="space-y-2.5 text-xs font-mono">
                            {[
                              ['Guild ID', guildId],
                              ['Channel ID', selectedTable.id],
                              ['Table Name', selectedTable.name],
                              ['Schema (Category)', schemas.find((s) => s.id === selectedTable.parentId)?.name ?? '(none)'],
                            ].map(([label, val]) => (
                              <div key={label} className="flex justify-between py-1.5 border-b border-slate-850">
                                <span className="text-slate-500">{label}</span>
                                <span className="text-slate-300 truncate ml-4 max-w-[160px]">{val}</span>
                              </div>
                            ))}
                          </div>
                          <div className="mt-3 p-3 bg-slate-950 border border-slate-800 rounded-xl">
                            <p className="text-[10px] text-indigo-400 font-mono mb-1">Discord Topic:</p>
                            <code className="text-[10px] text-slate-500 break-all select-all">
                              DCDB_SCHEMA:{JSON.stringify(selectedTable.schema)}
                            </code>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : activeTab === 'query' ? (
              /* ── SQL Query Editor ── */
              <div className="flex-1 flex flex-col p-5 overflow-hidden">
                <div className="mb-4">
                  <h2 className="text-lg font-bold text-white flex items-center gap-2">
                    <Terminal className="w-5 h-5 text-emerald-400" /> SQL Query Editor
                  </h2>
                </div>
                <div className="grid lg:grid-cols-3 gap-5 flex-1 overflow-hidden">
                  <div className="lg:col-span-2 flex flex-col gap-4 overflow-hidden">
                    <div className="flex-1 bg-slate-950 border border-slate-800 rounded-2xl flex flex-col overflow-hidden">
                      <div className="px-4 py-2 border-b border-slate-900 flex justify-between items-center bg-slate-900/40">
                        <span className="text-xs font-mono text-slate-500 uppercase tracking-wider">Console</span>
                        <button
                          onClick={handleRunQuery}
                          disabled={isExecutingQuery}
                          className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold py-1.5 px-3 rounded-lg flex items-center gap-1 cursor-pointer"
                        >
                          {isExecutingQuery ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                          Run
                        </button>
                      </div>
                      <textarea
                        value={sqlQuery}
                        onChange={(e) => setSqlQuery(e.target.value)}
                        placeholder={"SELECT * FROM users WHERE age > 20\n\n-- INSERT INTO users (name, age) VALUES ('Alice', 25)\n-- UPDATE users SET age = 26 WHERE name = 'Alice'\n-- DELETE FROM users WHERE age < 18"}
                        className="flex-1 bg-transparent text-slate-100 p-5 font-mono text-sm placeholder-slate-700 outline-none resize-none"
                      />
                    </div>
                    <div className="h-52 bg-slate-950 border border-slate-800 rounded-2xl flex flex-col overflow-hidden">
                      <div className="px-4 py-2 border-b border-slate-900 bg-slate-900/40">
                        <span className="text-xs font-mono text-slate-500 uppercase tracking-wider">Output</span>
                      </div>
                      <div className="flex-1 p-4 overflow-auto font-mono text-xs text-slate-300">
                        {queryResult
                          ? <pre className="whitespace-pre-wrap">{JSON.stringify(queryResult, null, 2)}</pre>
                          : <span className="text-slate-600">Run a query to see output.</span>}
                      </div>
                    </div>
                  </div>

                  <div className="border border-slate-800 bg-slate-950/40 rounded-2xl p-5 space-y-4 overflow-y-auto">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                      <Info className="w-4 h-4 text-indigo-400" /> Syntax Reference
                    </h4>
                    {[
                      ['SELECT', "SELECT * FROM users WHERE age > 20"],
                      ['INSERT', "INSERT INTO users (name, age) VALUES ('Alice', 25)"],
                      ['UPDATE', "UPDATE users SET age = 26 WHERE name = 'Alice'"],
                      ['DELETE', "DELETE FROM users WHERE age < 18"],
                    ].map(([label, ex]) => (
                      <div key={label}>
                        <span className="text-white text-xs font-semibold block mb-1">{label}</span>
                        <code className="text-indigo-300 text-[11px] block bg-slate-900 p-2.5 rounded-xl font-mono">{ex}</code>
                      </div>
                    ))}
                    <div className="border-t border-slate-800 pt-3 text-xs font-mono text-slate-500">
                      <span className="text-slate-300 font-sans font-semibold block mb-1">Operators</span>
                      = &nbsp; != &nbsp; &gt; &nbsp; &lt; &nbsp; &gt;= &nbsp; &lt;= &nbsp; contains
                    </div>
                  </div>
                </div>
              </div>
            ) : activeTab === 'sdk' ? (
              /* ── Client Documentation ── */
              <div className="flex-1 overflow-y-auto p-5 max-w-4xl space-y-5">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <FileCode className="w-5 h-5 text-amber-400" /> Client Documentation
                </h2>
                <p className="text-sm text-slate-400">
                  Connect with the native TypeScript SDK or the HTTP API from any language. Keep bot credentials in server-side environment variables.
                </p>
                <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-4">
                  {(Object.keys(documentation) as DocumentationLanguage[]).map((language) => (
                    <button
                      key={language}
                      onClick={() => setDocumentationLanguage(language)}
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                        documentationLanguage === language
                          ? 'border-amber-400/50 bg-amber-400/10 text-amber-300'
                          : 'border-slate-800 bg-slate-900/50 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                      }`}
                    >
                      {documentation[language].label}
                    </button>
                  ))}
                </div>
                <div className="bg-slate-950 border border-slate-800 rounded-2xl p-5">
                  <h3 className="text-sm font-bold text-white">{documentation[documentationLanguage].title}</h3>
                  <p className="mt-1 text-xs text-slate-500">{documentation[documentationLanguage].description}</p>
                  <div className="mt-4 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">Setup</span>
                    <pre className="mt-2 overflow-x-auto font-mono text-xs text-slate-300">{documentation[documentationLanguage].setup}</pre>
                  </div>
                </div>
                {documentation[documentationLanguage].examples.map((example) => (
                  <div key={example.title} className="bg-slate-950 border border-slate-800 rounded-2xl p-5">
                    <span className="text-xs font-bold text-amber-400 uppercase tracking-wider font-mono block mb-3">{example.title}</span>
                    <pre className="text-xs text-slate-300 bg-slate-900/60 p-4 rounded-xl overflow-x-auto font-mono">{example.code}</pre>
                  </div>
                ))}
                <div className="border border-indigo-500/20 bg-indigo-500/5 rounded-2xl p-4 text-xs text-slate-400">
                  Actions: <code className="text-indigo-300">select</code>, <code className="text-indigo-300">insert</code>, <code className="text-indigo-300">update</code>, <code className="text-indigo-300">delete</code>, table operations, and schema operations. Use <code className="text-indigo-300">tableId</code> when duplicate table names exist across schemas.
                </div>
              </div>
            ) : (
              <div className="flex-1 flex items-center justify-center text-slate-600">
                <div className="text-center">
                  <Database className="w-12 h-12 mx-auto mb-3 opacity-30" />
                  <p>Select a table from the sidebar</p>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ── MODALS ─────────────────────────────────────────────────────────── */}

      {/* Create Schema Modal */}
      {showCreateSchemaModal && (
        <Modal title="Create Schema (Category)" onClose={() => setShowCreateSchemaModal(false)}>
          <div>
            <label className="field-label">Schema Name</label>
            <input
              className="field-input"
              value={newSchemaName}
              onChange={(e) => setNewSchemaName(e.target.value)}
              placeholder="e.g. auth, analytics, shop"
              onKeyDown={(e) => e.key === 'Enter' && handleCreateSchema()}
            />
            <p className="text-xs text-slate-500 mt-1.5">Creates a Discord Category channel. Tables inside become text channels within it.</p>
          </div>
          <ModalActions
            onCancel={() => setShowCreateSchemaModal(false)}
            onConfirm={handleCreateSchema}
            confirmLabel="Create Schema"
          />
        </Modal>
      )}

      {/* Create Table Modal */}
      {showCreateTableModal && (
        <Modal title="Create Table (Channel)" onClose={() => setShowCreateTableModal(false)} wide>
          <div className="space-y-4">
            <div>
              <label className="field-label">Table Name</label>
              <input
                className="field-input"
                value={newTableName}
                onChange={(e) => setNewTableName(e.target.value)}
                placeholder="e.g. users, products, orders"
              />
            </div>
            <div>
              <label className="field-label">Schema (Category) — optional</label>
              <select
                className="field-input"
                value={newTableSchemaId}
                onChange={(e) => setNewTableSchemaId(e.target.value)}
              >
                <option value="">No schema (uncategorized)</option>
                {schemas.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="field-label mb-0">Columns</label>
                <button
                  onClick={() => setNewTableColumns([...newTableColumns, { name: '', type: 'string' }])}
                  className="text-[11px] bg-slate-800 hover:bg-slate-700 text-indigo-400 border border-slate-700 px-2 py-1 rounded-lg cursor-pointer flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" /> Add
                </button>
              </div>
              <div className="space-y-2">
                {newTableColumns.map((col, idx) => (
                  <div key={idx} className="flex gap-2 items-center">
                    <input
                      className="field-input flex-1 min-w-0 text-xs"
                      value={col.name}
                      disabled={col.primary}
                      onChange={(e) => {
                        const updated = [...newTableColumns];
                        updated[idx] = { ...updated[idx], name: e.target.value };
                        setNewTableColumns(updated);
                      }}
                      placeholder="column name"
                    />
                    <select
                      className="field-input column-type-input text-xs"
                      value={col.type}
                      disabled={col.primary}
                      onChange={(e) => {
                        const updated = [...newTableColumns];
                        updated[idx] = { ...updated[idx], type: e.target.value as TableColumn['type'] };
                        setNewTableColumns(updated);
                      }}
                    >
                      <option value="string">String</option>
                      <option value="number">Number</option>
                      <option value="boolean">Boolean</option>
                      <option value="json">JSON</option>
                    </select>
                    {col.primary ? (
                      <span className="text-[9px] bg-amber-500/20 text-amber-400 border border-amber-500/30 px-2 py-2 rounded-lg font-bold uppercase">PK</span>
                    ) : (
                      <button
                        onClick={() => setNewTableColumns(newTableColumns.filter((_, i) => i !== idx))}
                        className="p-2 text-slate-500 hover:text-rose-400 hover:bg-rose-950/20 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
          <ModalActions onCancel={() => setShowCreateTableModal(false)} onConfirm={handleCreateTable} confirmLabel="Create Table" />
        </Modal>
      )}

      {/* Insert / Edit Row Modal */}
      {showAddRowModal && selectedTable && (
        <Modal
          title={editingRow ? 'Edit Record' : 'Insert Record'}
          onClose={() => { setShowAddRowModal(false); setEditingRow(null); }}
        >
          <div className="space-y-4">
            {selectedTable.schema?.columns.map((col) => (
              <div key={col.name}>
                <label className="field-label">
                  {col.name}
                  {col.primary && <span className="text-amber-500 text-[10px] font-sans ml-1">(PK — unique)</span>}
                </label>
                {col.type === 'boolean' ? (
                  <select
                    className="field-input"
                    value={String(addRowData[col.name] ?? false)}
                    onChange={(e) => setAddRowData({ ...addRowData, [col.name]: e.target.value === 'true' })}
                  >
                    <option value="false">False</option>
                    <option value="true">True</option>
                  </select>
                ) : col.type === 'json' ? (
                  <textarea
                    className="field-input font-mono h-20 resize-none"
                    value={typeof addRowData[col.name] === 'object' ? JSON.stringify(addRowData[col.name], null, 2) : String(addRowData[col.name] ?? '{}')}
                    onChange={(e) => {
                      try { setAddRowData({ ...addRowData, [col.name]: JSON.parse(e.target.value) }); }
                      catch { setAddRowData({ ...addRowData, [col.name]: e.target.value }); }
                    }}
                  />
                ) : (
                    <input
                      type={col.type === 'number' ? 'number' : 'text'}
                      className="field-input"
                      value={String(addRowData[col.name] ?? '')}
                      placeholder={col.primary && !editingRow ? 'Generated automatically' : undefined}
                      disabled={col.primary}
                    onChange={(e) =>
                      setAddRowData({
                        ...addRowData,
                        [col.name]: col.type === 'number' ? Number(e.target.value) : e.target.value,
                      })
                    }
                  />
                )}
              </div>
            ))}
          </div>
          <ModalActions
            onCancel={() => { setShowAddRowModal(false); setEditingRow(null); }}
            onConfirm={handleSaveRow}
            confirmLabel={rowSaving ? 'Saving…' : editingRow ? 'Update Record' : 'Insert Record'}
            disabled={rowSaving}
          />
        </Modal>
      )}

      {/* Add Column Modal */}
      {showAddColumnModal && (
        <Modal title="Add Column" onClose={() => setShowAddColumnModal(false)}>
          <div className="space-y-4">
            <div>
              <label className="field-label">Column Name</label>
              <input
                className="field-input"
                value={newColName}
                onChange={(e) => setNewColName(e.target.value)}
                placeholder="e.g. created_at, status, email"
                onKeyDown={(e) => e.key === 'Enter' && handleAddColumn()}
              />
            </div>
            <div>
              <label className="field-label">Data Type</label>
              <select
                className="field-input"
                value={newColType}
                onChange={(e) => setNewColType(e.target.value as TableColumn['type'])}
              >
                <option value="string">String</option>
                <option value="number">Number</option>
                <option value="boolean">Boolean</option>
                <option value="json">JSON</option>
              </select>
            </div>
          </div>
          <ModalActions
            onCancel={() => setShowAddColumnModal(false)}
            onConfirm={handleAddColumn}
            confirmLabel="Add Column"
          />
        </Modal>
      )}
    </main>
  );
}

// ─── Reusable Modal Shell ──────────────────────────────────────────────────────

function Modal({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  return (
    <div className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-50 backdrop-blur-sm">
      <div
        className={`bg-slate-900 border border-slate-800 p-6 rounded-2xl flex flex-col max-h-[85vh] w-full ${wide ? 'max-w-xl' : 'max-w-md'}`}
      >
        <div className="flex justify-between items-center mb-5">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider">{title}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-white p-1 hover:bg-slate-800 rounded-lg cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto space-y-4">{children}</div>
      </div>
    </div>
  );
}

function ModalActions({
  onCancel,
  onConfirm,
  confirmLabel,
  disabled = false,
}: {
  onCancel: () => void;
  onConfirm: () => void;
  confirmLabel: string;
  disabled?: boolean;
}) {
  return (
    <div className="border-t border-slate-800 pt-4 mt-5 flex justify-end gap-3">
      <button onClick={onCancel} className="text-slate-300 hover:text-white bg-slate-850 hover:bg-slate-800 font-medium py-2 px-4 rounded-xl text-xs transition-colors cursor-pointer">
        Cancel
      </button>
      <button
        onClick={onConfirm}
        disabled={disabled}
        className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white font-bold py-2 px-5 rounded-xl text-xs transition-all cursor-pointer"
      >
        {confirmLabel}
      </button>
    </div>
  );
}

// ─── SQL helpers ───────────────────────────────────────────────────────────────

function parseWhere(str: string) {
  const m = str.match(/(\w+)\s*(=|!=|>=|<=|>|<|contains)\s*(.+)/i);
  if (!m) throw new Error(`Invalid WHERE: "${str}"`);
  return { field: m[1].trim(), operator: m[2].trim(), value: parseValue(m[3].trim()) };
}

function parseValue(raw: string): unknown {
  const s = raw.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'")))
    return s.slice(1, -1);
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (!isNaN(Number(s))) return Number(s);
  return s;
}
