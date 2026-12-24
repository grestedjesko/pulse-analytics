import prisma from '@/lib/prisma';
import { PIKME_SCHEMA, schemaName } from './getBusinessReport';

// The generation log: one row per generation, newest first. Same rules as the
// business report (service bots and deleted generations are left out), and the
// same reason to pass every time bound as a parameter: postgres_fdw then uses
// the index of the app database.

export interface GenerationRow {
  id: string;
  createdAt: string;
  model: string | null;
  type: string | null;
  status: string;
  // Seconds from sending the job to its result; null until it is finished.
  seconds: number | null;
  provider: string | null;
  platform: string | null;
  failureReason: string | null;
  apiCostUsd: number;
}

export interface GenerationHistory {
  data: GenerationRow[];
  count: number;
  page: number;
  pageSize: number;
}

export interface GenerationHistoryParams {
  startDate: Date;
  endDate: Date;
  type?: string;
  model?: string;
  status?: string;
  search?: string;
  page?: number;
  pageSize?: number;
  schema?: string;
}

const STATEMENT_TIMEOUT_MS = 8_000;
const REQUEST_TIMEOUT_MS = 20_000;

export async function getGenerationHistory({
  startDate,
  endDate,
  type,
  model,
  status,
  search,
  page = 1,
  pageSize = 20,
  schema = PIKME_SCHEMA,
}: GenerationHistoryParams): Promise<GenerationHistory> {
  const s = schemaName(schema);
  const id = search?.trim();
  const data = {
    startDate,
    endDate,
    type,
    model,
    status,
    id,
    limit: pageSize,
    offset: pageSize * (page - 1),
  };
  const source = `from ${s}.generations g
    join ${s}.users u on u.id = g.user_id
    where not u.is_bot and not g.is_deleted
      and g.created_at >= {{startDate::timestamptz}} and g.created_at <= {{endDate::timestamptz}}
      ${type ? 'and g.type::text = {{type}}' : ''}
      ${model ? 'and g.model_id = {{model}}' : ''}
      ${status ? 'and g.status::text = {{status}}' : ''}
      ${id ? 'and (g.id::text = {{id}} or g.user_id::text = {{id}})' : ''}`;

  return prisma.rawTransaction(
    async query => {
      const [{ count }] = await query(`select count(*) as count ${source}`, data);
      const rows = await query(
        `select g.id::text as id, g.created_at, g.model_id, g.type::text as type,
          g.status::text as status, g.provider_name, g.platform::text as platform,
          g.failure_reason::text as failure_reason, g.api_cost_usd,
          extract(epoch from g.completed_at - coalesce(g.submitted_at, g.created_at)) as seconds
        ${source}
        order by g.created_at desc, g.id desc
        limit {{limit}} offset {{offset}}`,
        data,
      );

      return {
        data: rows.map((row: any) => ({
          id: row.id,
          createdAt: new Date(row.created_at).toISOString(),
          model: row.model_id ?? null,
          type: row.type ?? null,
          status: row.status,
          seconds: row.seconds == null ? null : Math.max(0, Math.round(Number(row.seconds))),
          provider: row.provider_name ?? null,
          platform: row.platform ?? null,
          failureReason: row.failure_reason ?? null,
          apiCostUsd: Math.round(Number(row.api_cost_usd ?? 0) * 10000) / 10000,
        })),
        count: Number(count),
        page,
        pageSize,
      };
    },
    { statementTimeoutMs: STATEMENT_TIMEOUT_MS, timeoutMs: REQUEST_TIMEOUT_MS },
  );
}
