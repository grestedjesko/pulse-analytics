// Helpers for the Postgres integration tests in this folder. Every write goes
// through a client inside a transaction that the test rolls back.
import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';

// Same {{name}} -> $n substitution as executeRawQuery in src/lib/prisma.ts.
export async function rawQueryOn(client: Client, sql: string, data: Record<string, any>) {
  const params: any[] = [];
  const text = sql.replaceAll(/\{\{\s*(\w+)(::\w+)?\s*}}/g, (_, name, type) => {
    params.push(data[name]);
    return `$${params.length}${type ?? ''}`;
  });

  return (await client.query(text, params)).rows;
}

export async function insertEvent(
  client: Client,
  {
    website,
    person,
    name = null,
    path = '/',
    at,
    data = {},
    session: attributes = {},
  }: {
    website: string;
    person: string | null;
    name?: string | null;
    path?: string;
    at: string;
    data?: Record<string, string | number>;
    session?: { os?: string; country?: string; device?: string };
  },
) {
  const session = randomUUID();
  const event = randomUUID();

  await client.query(
    'insert into session (session_id, website_id, distinct_id, os, country, device) values ($1, $2, $3, $4, $5, $6)',
    [
      session,
      website,
      person,
      attributes.os ?? null,
      attributes.country ?? null,
      attributes.device ?? null,
    ],
  );
  await client.query(
    `insert into website_event (event_id, website_id, session_id, visit_id, url_path, event_type, event_name, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [event, website, session, randomUUID(), path, name ? 2 : 1, name, at],
  );

  for (const [key, value] of Object.entries(data)) {
    const isNumber = typeof value === 'number';

    await client.query(
      `insert into event_data (event_data_id, website_id, website_event_id, data_key, string_value, number_value, data_type, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        randomUUID(),
        website,
        event,
        key,
        isNumber ? null : value,
        isNumber ? value : null,
        isNumber ? 2 : 1,
        at,
      ],
    );
  }
}

// A recorded visit of `person`: its own session plus one replay chunk.
export async function insertReplay(
  client: Client,
  { website, person, at }: { website: string; person: string; at: string },
) {
  const session = randomUUID();
  const visit = randomUUID();

  await client.query(
    'insert into session (session_id, website_id, distinct_id) values ($1, $2, $3)',
    [session, website, person],
  );
  await client.query(
    `insert into session_replay (replay_id, website_id, session_id, visit_id, chunk_index, events, event_count, started_at, ended_at)
     values ($1, $2, $3, $4, 0, '\\x00', 1, $5, $5::timestamptz + interval '1 minute')`,
    [randomUUID(), website, session, visit, at],
  );

  return visit;
}
