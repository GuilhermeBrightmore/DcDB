# DcDB — Discord as a SQL Database

> Turn any dedicated Discord Server into a fully queryable, serverless SQL-style database.

[![Vercel Deploy](https://vercel.com/button)](https://vercel.com/new)

---

## How It Works

| Concept         | Discord Equivalent         |
|-----------------|---------------------------|
| Database        | Discord Guild (Server)     |
| Table           | Text Channel               |
| Schema          | Discord Category           |
| Table schema    | Channel Topic (JSON)       |
| Row / Record    | Message (JSON payload)     |
| Primary Key     | Auto-generated ID field    |

---

## Quick Start

### 1. Create a Discord Bot

1. Go to [Discord Developer Portal](https://discord.com/developers/applications)
2. Create a new Application → Bot
3. Enable **Server Members Intent** and **Message Content Intent**
4. Grant permissions: `Manage Channels`, `Send Messages`, `Read Message History`, `Manage Messages`
5. Invite the bot to a **dedicated Discord Server** (this becomes your database)

### 2. Run the Dashboard Locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000), paste your **Bot Token** and **Guild ID**, and connect.

### 3. Deploy to Vercel

```bash
npx vercel --prod
```

---

## TypeScript SDK Usage

```typescript
import { DiscordDB } from './src/lib/discord-db';

const db = new DiscordDB({
  token: 'YOUR_BOT_TOKEN',
  guildId: 'YOUR_GUILD_ID',
});

// Create a table
await db.createTable('users', {
  columns: [
    { name: 'id',    type: 'number', primary: true },
    { name: 'name',  type: 'string' },
    { name: 'age',   type: 'number' },
    { name: 'admin', type: 'boolean' },
  ],
});

// INSERT
await db.insert('users', { name: 'Alice', age: 25, admin: false }).execute();

// SELECT with WHERE
const adults = await db.select('users')
  .where('age', '>=', 18)
  .execute();

// UPDATE
await db.update('users', { admin: true })
  .where('name', '=', 'Alice')
  .execute();

// DELETE
await db.delete('users')
  .where('age', '<', 13)
  .execute();

// Drop table
await db.dropTable('users');
```

---

## HTTP API Reference

**Endpoint:** `POST /api/db`

**Authentication Headers:**
```
x-discord-token: YOUR_BOT_TOKEN
x-guild-id:      YOUR_GUILD_ID
```

### Actions

| Action         | Required Body Fields                    | Description                              |
|----------------|-----------------------------------------|------------------------------------------|
| `listSchemas`  | —                                       | List schemas (Discord categories)        |
| `createSchema` | `schemaName`                            | Create a schema category                 |
| `dropSchema`   | `schemaId`                              | Delete a schema and all of its tables    |
| `listTables`   | `[schemaId]`                            | List tables, optionally in one schema    |
| `createTable`  | `table`, `schema`, `[schemaId]`          | Create a table with column definitions   |
| `updateSchema` | `table`, `schema`, `[tableId]`           | Update a table's column definitions      |
| `dropTable`    | `table` or `tableId`                     | Drop a table                             |
| `select`       | `table`, `[tableId]`, `[columns]`, `[conditions]` | Query rows                   |
| `insert`       | `table`, `data`, `[tableId]`             | Insert a new row                         |
| `update`       | `table`, `data`, `[tableId]`, `[conditions]` | Update matching rows                 |
| `delete`       | `table`, `[tableId]`, `[conditions]`     | Delete matching rows                     |

Use `tableId` when tables with the same name exist in different schemas. The dashboard supplies it automatically.

### Condition Operators

`=` `!=` `>` `<` `>=` `<=` `contains`

### Example: Insert via HTTP

```bash
curl -X POST https://your-app.vercel.app/api/db \
  -H "x-discord-token: BOT_TOKEN" \
  -H "x-guild-id: GUILD_ID" \
  -H "Content-Type: application/json" \
  -d '{
    "action": "insert",
    "table": "users",
    "data": { "name": "Bob", "age": 30 }
  }'
```

---

## Limitations

- **Message limit:** Rows are paginated automatically in batches of 100 Discord messages. Large tables can still be slow and may run into serverless execution limits.
- **Rate limits:** Discord API rate limits apply (~50 req/s burst). Bulk operations may be slow.
- **Message length:** Each row's JSON must be under 2,000 characters; table schemas stored in channel topics must be under 1,024 characters.
- **Best for:** Small-to-medium datasets, hobby projects, bots needing persistent storage.

---

## License

MIT
