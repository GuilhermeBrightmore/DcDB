// DcDB — Discord as a SQL-like Database
// Hierarchy: Schema (Discord Category) → Table (Text Channel) → Row (Message)
// Uses Discord REST API v10 via fetch — fully compatible with Vercel Serverless.

export interface TableColumn {
  name: string;
  type: 'string' | 'number' | 'boolean' | 'json';
  primary?: boolean;
}

export interface TableSchema {
  columns: TableColumn[];
}

export interface QueryCondition {
  field: string;
  operator: '=' | '!=' | '>' | '<' | '>=' | '<=' | 'contains';
  value: unknown;
}

export interface SchemaInfo {
  name: string;
  id: string;
}

export interface TableInfo {
  name: string;
  id: string;
  schema: TableSchema | null;
  parentId?: string; // Discord category (schema) ID
}

const DISCORD_MESSAGE_CONTENT_LIMIT = 2_000;
const DISCORD_CHANNEL_TOPIC_LIMIT = 1_024;

// ─── Core Client ──────────────────────────────────────────────────────────────

export class DiscordDB {
  private token: string;
  private guildId: string;
  private readonly apiBase = 'https://discord.com/api/v10';

  constructor(options: { token: string; guildId: string }) {
    this.token = options.token;
    this.guildId = options.guildId;
  }

  // ── Internal Discord REST helper ──────────────────────────────────────────

  async _request(path: string, options: RequestInit = {}): Promise<unknown> {
    const headers: Record<string, string> = {
      Authorization: `Bot ${this.token}`,
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string> | undefined),
    };

    const response = await fetch(`${this.apiBase}${path}`, { ...options, headers });

    if (response.status === 204) return null;

    const json = await response.json();

    if (!response.ok) {
      const msg = (json as Record<string, unknown>)?.message ?? response.statusText;
      throw new Error(`Discord API ${response.status}: ${msg}`);
    }

    return json;
  }

  // ── Schema (Category) Operations ─────────────────────────────────────────

  /** List all schemas (Discord categories) in the guild. */
  async listSchemas(): Promise<SchemaInfo[]> {
    const channels = (await this._request(`/guilds/${this.guildId}/channels`)) as {
      type: number;
      name: string;
      id: string;
    }[];

    return channels
      .filter((c) => c.type === 4) // GUILD_CATEGORY
      .map((c) => ({ name: c.name, id: c.id }));
  }

  /** Create a new schema (Discord category). */
  async createSchema(schemaName: string): Promise<SchemaInfo> {
    const name = sanitizeName(schemaName);
    const result = (await this._request(`/guilds/${this.guildId}/channels`, {
      method: 'POST',
      body: JSON.stringify({
        name,
        type: 4, // GUILD_CATEGORY
      }),
    })) as { id: string; name: string };

    return { id: result.id, name: result.name };
  }

  /** Drop a schema (Discord category) and all tables (channels) inside it. */
  async dropSchema(schemaId: string): Promise<void> {
    // Delete all text channels belonging to this category first
    const tables = await this.listTables(schemaId);
    for (const t of tables) {
      await this._request(`/channels/${t.id}`, { method: 'DELETE' });
    }
    // Delete the category itself
    await this._request(`/channels/${schemaId}`, { method: 'DELETE' });
  }

  // ── Table (Channel) Operations ────────────────────────────────────────────

  /**
   * List all tables (text channels) in the guild.
   * Optionally filter by schemaId (Discord category).
   */
  async listTables(schemaId?: string): Promise<TableInfo[]> {
    const channels = (await this._request(`/guilds/${this.guildId}/channels`)) as {
      type: number;
      name: string;
      id: string;
      topic?: string;
      parent_id?: string;
    }[];

    return channels
      .filter((c) => c.type === 0 && (schemaId === undefined || c.parent_id === schemaId))
      .map((c) => ({
        name: c.name,
        id: c.id,
        schema: parseSchema(c.topic),
        parentId: c.parent_id,
      }));
  }

  /**
   * Create a new table (Discord text channel).
   * If a channel with the same name already exists in the schema, its schema topic will be updated.
   * @param schemaId optional Discord category ID
   */
  async createTable(
    tableName: string,
    tableSchema: TableSchema,
    schemaId?: string,
  ): Promise<unknown> {
    const name = sanitizeName(tableName);
    validateTableSchema(tableSchema);
    const topic = `DCDB_SCHEMA:${JSON.stringify(tableSchema)}`;
    assertLength(topic, DISCORD_CHANNEL_TOPIC_LIMIT, 'Table schema');

    // Check if it already exists in the same category — if so, just update the topic
    const existing = (await this.listTables(schemaId)).find((t) => t.name === name);
    if (existing) {
      return this._request(`/channels/${existing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ topic }),
      });
    }

    const body: Record<string, unknown> = { name, type: 0, topic };
    if (schemaId) body.parent_id = schemaId;

    return this._request(`/guilds/${this.guildId}/channels`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  /** Update only the schema (topic) of an existing table channel. */
  async updateTableSchema(
    tableName: string,
    tableSchema: TableSchema,
    tableId?: string,
  ): Promise<unknown> {
    validateTableSchema(tableSchema);
    const table = await this.getTableChannel(tableName, tableId);
    const topic = `DCDB_SCHEMA:${JSON.stringify(tableSchema)}`;
    assertLength(topic, DISCORD_CHANNEL_TOPIC_LIMIT, 'Table schema');
    return this._request(`/channels/${table.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ topic }),
    });
  }

  /** Drop a table (delete the Discord channel). */
  async dropTable(tableName: string): Promise<void> {
    const table = await this.getTableChannel(tableName);
    await this._request(`/channels/${table.id}`, { method: 'DELETE' });
  }

  /** Drop a table by channel ID directly. */
  async dropTableById(channelId: string): Promise<void> {
    const table = (await this.listTables()).find((candidate) => candidate.id === channelId);
    if (!table) throw new Error(`Table ID "${channelId}" not found.`);
    await this._request(`/channels/${table.id}`, { method: 'DELETE' });
  }

  // ── CRUD Query Builders ───────────────────────────────────────────────────

  select(tableName: string, columns?: string[], tableId?: string) {
    return new SelectQueryBuilder(this, tableName, columns, tableId);
  }

  insert(tableName: string, data: Record<string, unknown>, tableId?: string) {
    return new InsertQueryBuilder(this, tableName, data, tableId);
  }

  update(tableName: string, data: Record<string, unknown>, tableId?: string) {
    return new UpdateQueryBuilder(this, tableName, data, tableId);
  }

  delete(tableName: string, tableId?: string) {
    return new DeleteQueryBuilder(this, tableName, tableId);
  }

  // ── Internal Helpers ──────────────────────────────────────────────────────

  async getTableChannel(tableName: string, tableId?: string): Promise<TableInfo> {
    const tables = await this.listTables();
    const table = tableId
      ? tables.find((t) => t.id === tableId)
      : tables.find((t) => t.name === sanitizeName(tableName));
    if (!table) throw new Error(`Table "${tableName}" not found.`);
    if (tableId && table.name !== sanitizeName(tableName)) {
      throw new Error(`Table ID "${tableId}" does not belong to "${tableName}".`);
    }
    if (!tableId && tables.filter((t) => t.name === table.name).length > 1) {
      throw new Error(`Table "${tableName}" is ambiguous. Specify its table ID.`);
    }
    return table;
  }

  async fetchAllRows(channelId: string): Promise<{ id: string; data: Record<string, unknown> }[]> {
    const rows: { id: string; data: Record<string, unknown> }[] = [];
    let before: string | undefined;

    do {
      const query = before ? `?limit=100&before=${before}` : '?limit=100';
      const messages = (await this._request(
        `/channels/${channelId}/messages${query}`,
      )) as { id: string; content: string }[];

      for (const msg of messages) {
        try {
          const parsed = JSON.parse(msg.content) as Record<string, unknown>;
          rows.push({ id: msg.id, data: { ...parsed, _discord_message_id: msg.id } });
        } catch {
          // Skip messages not created by DcDB.
        }
      }

      before = messages.at(-1)?.id;
      if (messages.length < 100) break;
    } while (before);

    return rows;
  }
}

// ─── Utilities ─────────────────────────────────────────────────────────────────

function sanitizeName(name: string) {
  const sanitized = name.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-');
  if (!sanitized) throw new Error('Name must include at least one letter, number, hyphen, or underscore.');
  if (sanitized.length > 100) throw new Error('Name must be 100 characters or fewer.');
  return sanitized;
}

function parseSchema(topic?: string | null): TableSchema | null {
  if (!topic?.startsWith('DCDB_SCHEMA:')) return null;
  try {
    return JSON.parse(topic.replace('DCDB_SCHEMA:', '')) as TableSchema;
  } catch {
    return null;
  }
}

function matchesConditions(
  row: Record<string, unknown>,
  conditions: QueryCondition[],
): boolean {
  for (const cond of conditions) {
    const val = row[cond.field];
    switch (cond.operator) {
      case '=':   if (val != cond.value) return false; break;
      case '!=':  if (val == cond.value) return false; break;
      case '>':   if ((val as number) <= (cond.value as number)) return false; break;
      case '<':   if ((val as number) >= (cond.value as number)) return false; break;
      case '>=':  if ((val as number) < (cond.value as number)) return false; break;
      case '<=':  if ((val as number) > (cond.value as number)) return false; break;
      case 'contains':
        if (
          typeof val !== 'string' ||
          !val.toLowerCase().includes(String(cond.value).toLowerCase())
        )
          return false;
        break;
    }
  }
  return true;
}

function validateTableSchema(schema: TableSchema) {
  if (!Array.isArray(schema.columns) || schema.columns.length === 0) {
    throw new Error('A table schema must contain at least one column.');
  }

  const names = new Set<string>();
  let primaryCount = 0;
  for (const column of schema.columns) {
    if (!column || typeof column.name !== 'string' || !column.name.trim()) {
      throw new Error('Every column needs a name.');
    }
    if (!['string', 'number', 'boolean', 'json'].includes(column.type)) {
      throw new Error(`Column "${column.name}" has an unsupported type.`);
    }
    if (names.has(column.name)) throw new Error(`Column "${column.name}" is duplicated.`);
    names.add(column.name);
    if (column.primary) primaryCount += 1;
  }
  if (primaryCount > 1) throw new Error('A table can have only one primary key.');
}

function validateRow(table: TableInfo, data: Record<string, unknown>, allowPrimaryKey = true) {
  if (!table.schema) return;

  const columns = new Map(table.schema.columns.map((column) => [column.name, column]));
  for (const [name, value] of Object.entries(data)) {
    const column = columns.get(name);
    if (!column) throw new Error(`Column "${name}" does not exist in table "${table.name}".`);
    if (!allowPrimaryKey && column.primary) {
      throw new Error('Primary keys cannot be changed.');
    }
    const valid =
      (column.type === 'string' && typeof value === 'string') ||
      (column.type === 'number' && typeof value === 'number' && Number.isFinite(value)) ||
      (column.type === 'boolean' && typeof value === 'boolean') ||
      (column.type === 'json' && value !== undefined);
    if (!valid) throw new Error(`Column "${name}" must be a ${column.type}.`);
  }
}

function assertLength(value: string, limit: number, label: string) {
  if (value.length > limit) {
    throw new Error(`${label} exceeds Discord's ${limit}-character limit.`);
  }
}

// ─── Query Builders ────────────────────────────────────────────────────────────

class SelectQueryBuilder {
  private conditions: QueryCondition[] = [];

  constructor(
    private db: DiscordDB,
    private tableName: string,
    private columns?: string[],
    private tableId?: string,
  ) {}

  where(field: string, operator: QueryCondition['operator'], value: unknown) {
    this.conditions.push({ field, operator, value });
    return this;
  }

  async execute(): Promise<Record<string, unknown>[]> {
    const table = await this.db.getTableChannel(this.tableName, this.tableId);
    const rows = await this.db.fetchAllRows(table.id);

    const filtered = rows
      .map((r) => r.data)
      .filter((row) => matchesConditions(row, this.conditions));

    if (this.columns && this.columns.length > 0) {
      return filtered.map((row) => {
        const out: Record<string, unknown> = {};
        for (const col of this.columns!) out[col] = row[col];
        return out;
      });
    }

    return filtered;
  }
}

class InsertQueryBuilder {
  constructor(
    private db: DiscordDB,
    private tableName: string,
    private data: Record<string, unknown>,
    private tableId?: string,
  ) {}

  async execute(): Promise<Record<string, unknown>> {
    const table = await this.db.getTableChannel(this.tableName, this.tableId);

    const primaryCol = table.schema?.columns.find((c) => c.primary);
    const data = { ...this.data };
    const primaryKey = primaryCol?.name ?? 'id';
    const suppliedPrimaryKey = data[primaryKey];
    if (suppliedPrimaryKey === '') delete data[primaryKey];
    const existingRows = await this.db.fetchAllRows(table.id);
    const newId = data[primaryKey] ?? generateSequentialId(existingRows, primaryKey, primaryCol?.type);
    const payload: Record<string, unknown> = { [primaryKey]: newId, ...data };
    validateRow(table, payload);

    const pkValue = payload[primaryKey];
    const duplicate = existingRows.find((row) => row.data[primaryKey] == pkValue);
    if (duplicate) {
      throw new Error(
        `Duplicate entry: a row with ${primaryKey} = "${pkValue}" already exists in table "${this.tableName}". Use UPDATE to modify it.`,
      );
    }
    const content = JSON.stringify(payload);
    assertLength(content, DISCORD_MESSAGE_CONTENT_LIMIT, 'Row data');

    const message = (await this.db._request(`/channels/${table.id}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content }),
    })) as { id: string };

    return { ...payload, _discord_message_id: message.id };
  }
}

class UpdateQueryBuilder {
  private conditions: QueryCondition[] = [];

  constructor(
    private db: DiscordDB,
    private tableName: string,
    private data: Record<string, unknown>,
    private tableId?: string,
  ) {}

  where(field: string, operator: QueryCondition['operator'], value: unknown) {
    this.conditions.push({ field, operator, value });
    return this;
  }

  async execute(): Promise<number> {
    const table = await this.db.getTableChannel(this.tableName, this.tableId);
    validateRow(table, this.data, false);
    const rows = await this.db.fetchAllRows(table.id);
    const toUpdate = rows.filter((r) => matchesConditions(r.data, this.conditions));

    for (const row of toUpdate) {
      const updated = { ...row.data, ...this.data };
      delete updated._discord_message_id;
      assertLength(JSON.stringify(updated), DISCORD_MESSAGE_CONTENT_LIMIT, 'Row data');

      await this.db._request(`/channels/${table.id}/messages/${row.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ content: JSON.stringify(updated) }),
      });
    }

    return toUpdate.length;
  }
}

class DeleteQueryBuilder {
  private conditions: QueryCondition[] = [];

  constructor(
    private db: DiscordDB,
    private tableName: string,
    private tableId?: string,
  ) {}

  where(field: string, operator: QueryCondition['operator'], value: unknown) {
    this.conditions.push({ field, operator, value });
    return this;
  }

  async execute(): Promise<number> {
    const table = await this.db.getTableChannel(this.tableName, this.tableId);
    const rows = await this.db.fetchAllRows(table.id);
    const toDelete = rows.filter((r) => matchesConditions(r.data, this.conditions));

    for (const row of toDelete) {
      await this.db._request(`/channels/${table.id}/messages/${row.id}`, {
        method: 'DELETE',
      });
    }

    return toDelete.length;
  }
}

// ─── Helpers ───────────────────────────────────────────────────────────────────

function generateSequentialId(
  rows: { id: string; data: Record<string, unknown> }[],
  primaryKey: string,
  type: TableColumn['type'] | undefined,
): number | string {
  const highestId = rows.reduce((highest, row) => {
    const value = Number(row.data[primaryKey]);
    return Number.isSafeInteger(value) && value > highest ? value : highest;
  }, 0);
  const nextId = highestId + 1;
  return type === 'string' ? String(nextId) : nextId;
}
