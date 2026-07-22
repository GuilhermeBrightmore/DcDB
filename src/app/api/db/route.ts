import { NextRequest, NextResponse } from 'next/server';
import { DiscordDB } from '@/lib/discord-db';
import type { TableSchema, QueryCondition } from '@/lib/discord-db';

export const runtime = 'nodejs';

const CONDITION_OPERATORS = new Set<QueryCondition['operator']>([
  '=',
  '!=',
  '>',
  '<',
  '>=',
  '<=',
  'contains',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isTableSchema(value: unknown): value is TableSchema {
  if (!isRecord(value) || !Array.isArray(value.columns) || value.columns.length === 0) return false;

  const names = new Set<string>();
  let primaryCount = 0;
  return value.columns.every((column) => {
    if (!isRecord(column) || !isNonEmptyString(column.name)) return false;
    if (!['string', 'number', 'boolean', 'json'].includes(column.type as string)) return false;
    if (names.has(column.name)) return false;
    names.add(column.name);
    if (column.primary === true) primaryCount += 1;
    return column.primary === undefined || typeof column.primary === 'boolean';
  }) && primaryCount <= 1;
}

function isConditions(value: unknown): value is QueryCondition[] {
  return (
    Array.isArray(value) &&
    value.every(
      (condition) =>
        isRecord(condition) &&
        isNonEmptyString(condition.field) &&
        typeof condition.operator === 'string' &&
        CONDITION_OPERATORS.has(condition.operator as QueryCondition['operator']) &&
        'value' in condition,
    )
  );
}

function badRequest(error: string) {
  return NextResponse.json({ error }, { status: 400 });
}

export async function POST(req: NextRequest) {
  try {
    const parsedBody: unknown = await req.json().catch(() => null);
    if (!isRecord(parsedBody)) return badRequest('Request body must be a JSON object.');
    const body = parsedBody;

    const tokenHeader = req.headers.get('x-discord-token');
    const guildHeader = req.headers.get('x-guild-id');
    const token = isNonEmptyString(tokenHeader) ? tokenHeader : body.token;
    const guildId = isNonEmptyString(guildHeader) ? guildHeader : body.guildId;

    if (!isNonEmptyString(token) || !isNonEmptyString(guildId)) {
      return NextResponse.json(
        {
          error:
            'Missing credentials. Provide x-discord-token and x-guild-id headers (or body fields).',
        },
        { status: 400 },
      );
    }

    const db = new DiscordDB({ token, guildId });

    const action = body.action;
    const table = isNonEmptyString(body.table) ? body.table : undefined;
    const tableId = isNonEmptyString(body.tableId) ? body.tableId : undefined;
    const tableSchema = isTableSchema(body.schema) ? body.schema : undefined;
    const schemaId = isNonEmptyString(body.schemaId) ? body.schemaId : undefined;
    const schemaName = isNonEmptyString(body.schemaName) ? body.schemaName : undefined;
    const data = isRecord(body.data) ? body.data : undefined;
    const columns = Array.isArray(body.columns) && body.columns.every(isNonEmptyString)
      ? body.columns
      : undefined;
    const conditions = isConditions(body.conditions) ? body.conditions : undefined;

    if (!isNonEmptyString(action)) {
      return NextResponse.json({ error: 'Missing required field: action.' }, { status: 400 });
    }
    if (body.schema !== undefined && !tableSchema) return badRequest('schema must contain valid columns.');
    if (body.data !== undefined && !data) return badRequest('data must be a JSON object.');
    if (body.columns !== undefined && !columns) return badRequest('columns must be an array of names.');
    if (body.conditions !== undefined && !conditions) return badRequest('conditions must be a valid condition array.');

    switch (action) {
      // ── Schema (Category) ─────────────────────────────────────────────────

      case 'listSchemas': {
        const schemas = await db.listSchemas();
        return NextResponse.json({ success: true, data: schemas });
      }

      case 'createSchema': {
        if (!schemaName) {
          return NextResponse.json(
            { error: 'createSchema requires: schemaName (string).' },
            { status: 400 },
          );
        }
        const created = await db.createSchema(schemaName);
        return NextResponse.json({ success: true, data: created });
      }

      case 'dropSchema': {
        if (!schemaId) {
          return NextResponse.json(
            { error: 'dropSchema requires: schemaId (string).' },
            { status: 400 },
          );
        }
        await db.dropSchema(schemaId);
        return NextResponse.json({ success: true, message: `Schema "${schemaId}" dropped.` });
      }

      // ── Table (Channel) ───────────────────────────────────────────────────

      case 'listTables': {
        // schemaId is optional — omit to list all tables across all schemas
        const tables = await db.listTables(schemaId);
        return NextResponse.json({ success: true, data: tables });
      }

      case 'createTable': {
        if (!table || !tableSchema) {
          return NextResponse.json(
            { error: 'createTable requires: table (string), schema (object).' },
            { status: 400 },
          );
        }
        const created = await db.createTable(table, tableSchema, schemaId);
        return NextResponse.json({ success: true, data: created });
      }

      case 'updateSchema': {
        if (!table || !tableSchema) {
          return NextResponse.json(
            { error: 'updateSchema requires: table (string), schema (object).' },
            { status: 400 },
          );
        }
        const updated = await db.updateTableSchema(table, tableSchema, tableId);
        return NextResponse.json({ success: true, data: updated });
      }

      case 'dropTable': {
        if (!table && !tableId) {
          return NextResponse.json(
            { error: 'dropTable requires: table (string) or tableId (string).' },
            { status: 400 },
          );
        }
        if (tableId) {
          await db.dropTableById(tableId);
        } else {
          await db.dropTable(table!);
        }
        return NextResponse.json({ success: true, message: `Table dropped.` });
      }

      // ── CRUD ──────────────────────────────────────────────────────────────

      case 'select': {
        if (!table) {
          return NextResponse.json(
            { error: 'select requires: table (string).' },
            { status: 400 },
          );
        }
        let q = db.select(table, columns, tableId);
        if (conditions?.length) {
          for (const c of conditions) q = q.where(c.field, c.operator, c.value);
        }
        const rows = await q.execute();
        return NextResponse.json({ success: true, data: rows });
      }

      case 'insert': {
        if (!table || !data) {
          return NextResponse.json(
            { error: 'insert requires: table (string), data (object).' },
            { status: 400 },
          );
        }
        const inserted = await db.insert(table, data, tableId).execute();
        return NextResponse.json({ success: true, data: inserted });
      }

      case 'update': {
        if (!table || !data || Object.keys(data).length === 0) {
          return NextResponse.json(
            { error: 'update requires: table (string), data (object).' },
            { status: 400 },
          );
        }
        let q = db.update(table, data, tableId);
        if (conditions?.length) {
          for (const c of conditions) q = q.where(c.field, c.operator, c.value);
        }
        const updatedCount = await q.execute();
        return NextResponse.json({ success: true, updatedCount });
      }

      case 'delete': {
        if (!table) {
          return NextResponse.json(
            { error: 'delete requires: table (string).' },
            { status: 400 },
          );
        }
        let q = db.delete(table, tableId);
        if (conditions?.length) {
          for (const c of conditions) q = q.where(c.field, c.operator, c.value);
        }
        const deletedCount = await q.execute();
        return NextResponse.json({ success: true, deletedCount });
      }

      default:
        return NextResponse.json(
          {
            error: `Unknown action: "${action}". Valid: listSchemas, createSchema, dropSchema, listTables, createTable, updateSchema, dropTable, select, insert, update, delete.`,
          },
          { status: 400 },
        );
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unexpected server error.';
    console.error('[DcDB API Error]', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
