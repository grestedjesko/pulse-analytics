import prisma, { type RawQuery } from '@/lib/prisma';
import { assertTimezone } from '../people/person';
import { OTHER_KEY } from './constants';

export { OTHER_KEY };

// Business tab: PIKME money, people and generations, read from the PIKME
// database through postgres_fdw (foreign schema `pikme` = PIKME's read-only
// `analytics` views, migration 149). Rules match the admin "Pulse" page
// (backend/adapters/db/pulse_adapter.py), so the numbers can be reconciled:
//   - service bots are dropped (users.is_bot);
//   - revenue is SUCCEEDED payments by paid_at; Telegram stars (XTR) are
//     converted at the median base/stars ratio of the visible price list;
//   - activity is any non-deleted generation; churn is subscriptions that
//     EXPIRED that day against those alive at the start of the day.
//
// postgres_fdw notes (verified on PIKME migration 149 + pulse-db):
//   - every time bound is a parameter, never now(): parameters go into the
//     remote WHERE and use PIKME's indexes, now() pulls the whole table;
//   - days are (ts at time zone tz)::date, which is pushed down together with
//     the GROUP BY; window functions are not, so "repeat payment" compares with
//     the person's first payment (an aggregate) instead of row_number().

export interface BusinessDay {
  day: string;
  revenue: number;
  newRevenue: number;
  // Renewals charged by a subscription itself; the rest of the revenue that is
  // not new was bought again by hand.
  renewalRevenue: number;
  starsRevenue: number;
  payments: number;
  repeatPayments: number;
  renewalPayments: number;
  payers: number;
  registrations: number;
  generations: number;
  activeUsers: number;
  payingActiveUsers: number;
  churnedSubscriptions: number;
  subscriptionsAtStart: number;
  newSubscriptions: number;
}

// One stacked series over the report days; key null is "no label" for sources
// and OTHER_KEY folds everything past the top ones.
export interface StackSeries {
  key: string | null;
  values: number[];
}

export interface BusinessTotals {
  revenue: number;
  starsRevenue: number;
  payments: number;
  payers: number;
  newPayers: number;
  registrations: number;
  generations: number;
  failedGenerations: number;
  activeUsers: number;
  apiCostUsd: number;
  adSpendUsd: number;
  activeSubscriptions: number;
}

export interface CohortRow {
  weekStart: string;
  size: number;
  retention: (number | null)[];
}

export interface BusinessReport {
  starsRate: number;
  totals: BusinessTotals;
  daily: BusinessDay[];
  products: { product: string; revenue: number; payments: number; payers: number }[];
  methods: { method: string; revenue: number; payments: number }[];
  generationTypes: { type: string; completed: number; failed: number; apiCostUsd: number }[];
  models: { model: string; completed: number; failed: number; apiCostUsd: number }[];
  sources: {
    source: string | null;
    registrations: number;
    payers: number;
    revenue: number;
    adSpendUsd: number;
  }[];
  cohorts: { depth: number; registration: CohortRow[]; paying: CohortRow[] };
  stacks: { sources: StackSeries[]; models: StackSeries[] };
}

export interface BusinessParams {
  startDate: Date;
  endDate: Date;
  timezone: string;
  now?: Date;
  cohortWeeks?: number;
  cohortDepth?: number;
  schema?: string;
}

export const PIKME_SCHEMA = 'pikme';

// A single slow query is cancelled, here and on the app database, instead of
// hanging the page; the whole report has its own ceiling.
const STATEMENT_TIMEOUT_MS = 8_000;
const REPORT_TIMEOUT_MS = 60_000;

// Same fallback as Pulse when the price list has no base/stars pair.
const FALLBACK_STARS_RATE = 1.3;
const TOP_MODELS = 20;
const WEEK_MS = 7 * 24 * 3600 * 1000;

// A subscription is created just before its first payment, so a payment made
// for it later than this is a renewal.
const RENEWAL_AFTER = `interval '1 day'`;

// Statuses that give access right now (PIKME db/models/subscription.py ACCESS_STATUSES).
const ACCESS_STATUSES = `('active', 'cancelled', 'renewal_failed')`;

const money = (value: unknown) => Math.round(Number(value ?? 0) * 100) / 100;
const usd = (value: unknown) => Math.round(Number(value ?? 0) * 10000) / 10000;
const int = (value: unknown) => Number(value ?? 0);
const pct = (part: number, whole: number) =>
  whole ? Math.round((part / whole) * 10000) / 100 : null;

export function schemaName(schema: string) {
  if (!/^[a-z_][a-z0-9_]*$/.test(schema)) {
    throw new Error(`Invalid schema "${schema}".`);
  }
  return schema;
}

export async function isBusinessConnected(schema = PIKME_SCHEMA): Promise<boolean> {
  const rows = await prisma.rawQuery(`select to_regclass({{name}}) is not null as connected`, {
    name: `${schemaName(schema)}.payments`,
  });
  return Boolean(rows[0]?.connected);
}

async function getStarsRate(query: RawQuery, s: string): Promise<number> {
  const rows = await query(
    `select price_rub::float8 / price_stars::float8 as rate
    from ${s}.packets
    where is_visible and price_stars > 0 and price_rub > 0
    order by 1`,
    {},
  );
  const rates = rows.map((row: any) => Number(row.rate));
  if (!rates.length) return FALLBACK_STARS_RATE;
  const middle = Math.floor(rates.length / 2);
  return rates.length % 2 ? rates[middle] : (rates[middle - 1] + rates[middle]) / 2;
}

// Revenue in base currency: stars are converted, and the stars share is kept apart.
const baseAmount = (rate: string) =>
  `case when upper(coalesce(p.currency, '')) = 'XTR' then p.amount * ${rate} else p.amount end`;
const starsAmount = (rate: string) =>
  `case when upper(coalesce(p.currency, '')) = 'XTR' then p.amount * ${rate} else 0 end`;

async function getDaily(
  query: RawQuery,
  s: string,
  params: Required<Omit<BusinessParams, 'schema' | 'cohortWeeks' | 'cohortDepth'>>,
  starsRate: number,
): Promise<BusinessDay[]> {
  const data = { ...params, starsRate };
  const rate = '{{starsRate::float8}}';
  const day = (column: string) => `(${column} at time zone {{timezone}})::date`;

  const days: string[] = (
    await query(
      `select to_char(d, 'YYYY-MM-DD') as day
      from generate_series(${day('{{startDate::timestamptz}}')}, ${day('{{endDate::timestamptz}}')}, interval '1 day') d`,
      data,
    )
  ).map((row: any) => row.day);

  const byDay = async (sql: string) => {
    const map = new Map<string, any>();
    for (const row of await query(sql, data)) {
      map.set(row.day, row);
    }
    return map;
  };

  const isRenewal = `p.paid_at > f.first_at and p.paid_at > sb.created_at + ${RENEWAL_AFTER}`;
  const revenue = await byDay(
    `with firsts as (
      select p.user_id, min(p.paid_at) as first_at
      from ${s}.payments p
      where p.status = 'SUCCEEDED' and p.paid_at <= {{endDate::timestamptz}}
      group by p.user_id
    )
    select to_char(${day('p.paid_at')}, 'YYYY-MM-DD') as day,
      sum(${baseAmount(rate)}) as revenue,
      sum(${baseAmount(rate)}) filter (where p.paid_at = f.first_at) as new_revenue,
      sum(${baseAmount(rate)}) filter (where ${isRenewal}) as renewal_revenue,
      sum(${starsAmount(rate)}) as stars,
      count(*) as payments,
      count(*) filter (where p.paid_at > f.first_at) as repeats,
      count(*) filter (where ${isRenewal}) as renewals,
      count(distinct p.user_id) as payers
    from ${s}.payments p
    join ${s}.users u on u.id = p.user_id
    join firsts f on f.user_id = p.user_id
    left join ${s}.subscriptions sb on sb.id = p.subscription_id
    where p.status = 'SUCCEEDED' and not u.is_bot
      and p.paid_at >= {{startDate::timestamptz}} and p.paid_at <= {{endDate::timestamptz}}
    group by 1`,
  );

  const registrations = await byDay(
    `select to_char(${day('u.created_at')}, 'YYYY-MM-DD') as day, count(*) as count
    from ${s}.users u
    where not u.is_bot
      and u.created_at >= {{startDate::timestamptz}} and u.created_at <= {{endDate::timestamptz}}
    group by 1`,
  );

  const generations = await byDay(
    `select to_char(${day('g.created_at')}, 'YYYY-MM-DD') as day,
      count(*) filter (where g.status = 'COMPLETED') as completed,
      count(distinct g.user_id) as active
    from ${s}.generations g
    join ${s}.users u on u.id = g.user_id
    where not u.is_bot and not g.is_deleted
      and g.created_at >= {{startDate::timestamptz}} and g.created_at <= {{endDate::timestamptz}}
    group by 1`,
  );

  // Active the same day they paid (purchase conversion of active users).
  const payingActive = await byDay(
    `with active as (
      select distinct ${day('g.created_at')} as day, g.user_id
      from ${s}.generations g
      join ${s}.users u on u.id = g.user_id
      where not u.is_bot and not g.is_deleted
        and g.created_at >= {{startDate::timestamptz}} and g.created_at <= {{endDate::timestamptz}}
    ),
    payers as (
      select distinct ${day('p.paid_at')} as day, p.user_id
      from ${s}.payments p
      join ${s}.users u on u.id = p.user_id
      where p.status = 'SUCCEEDED' and not u.is_bot
        and p.paid_at >= {{startDate::timestamptz}} and p.paid_at <= {{endDate::timestamptz}}
    )
    select to_char(a.day, 'YYYY-MM-DD') as day, count(*) as count
    from active a
    join payers p on p.day = a.day and p.user_id = a.user_id
    group by 1`,
  );

  // Subscriptions are few: take them all and lay them over the days locally.
  // Alive at the start of a day = created before it minus whose period ended
  // before it; cancelled still has access, superseded is an upgrade.
  const churn = await byDay(
    `with subs as materialized (
      select sb.created_at, sb.current_period_end, sb.status
      from ${s}.subscriptions sb
      join ${s}.users u on u.id = sb.user_id
      where not u.is_bot and sb.status not in ('pending_payment', 'superseded')
    ),
    days as (
      select d::date as day, d::timestamp at time zone {{timezone}} as day_start
      from generate_series(${day('{{startDate::timestamptz}}')}, ${day('{{endDate::timestamptz}}')}, interval '1 day') d
    )
    select to_char(d.day, 'YYYY-MM-DD') as day,
      (select count(*) from subs where status = 'expired'
        and ${day('current_period_end')} = d.day) as churned,
      greatest(
        (select count(*) from subs where created_at < d.day_start)
        - (select count(*) from subs where current_period_end < d.day_start),
        0
      ) as at_start,
      (select count(*) from subs where ${day('created_at')} = d.day) as created
    from days d`,
  );

  return days.map(d => ({
    day: d,
    revenue: money(revenue.get(d)?.revenue),
    newRevenue: money(revenue.get(d)?.new_revenue),
    renewalRevenue: money(revenue.get(d)?.renewal_revenue),
    starsRevenue: money(revenue.get(d)?.stars),
    payments: int(revenue.get(d)?.payments),
    repeatPayments: int(revenue.get(d)?.repeats),
    renewalPayments: int(revenue.get(d)?.renewals),
    payers: int(revenue.get(d)?.payers),
    registrations: int(registrations.get(d)?.count),
    generations: int(generations.get(d)?.completed),
    activeUsers: int(generations.get(d)?.active),
    payingActiveUsers: int(payingActive.get(d)?.count),
    churnedSubscriptions: int(churn.get(d)?.churned),
    subscriptionsAtStart: int(churn.get(d)?.at_start),
    newSubscriptions: int(churn.get(d)?.created),
  }));
}

async function getTotals(
  query: RawQuery,
  s: string,
  data: Record<string, any>,
): Promise<BusinessTotals> {
  const rate = '{{starsRate::float8}}';
  const [money_] = await query(
    `with firsts as (
      select p.user_id, min(p.paid_at) as first_at
      from ${s}.payments p
      where p.status = 'SUCCEEDED'
      group by p.user_id
    )
    select sum(${baseAmount(rate)}) as revenue,
      sum(${starsAmount(rate)}) as stars,
      count(*) as payments,
      count(distinct p.user_id) as payers,
      count(distinct p.user_id) filter (where f.first_at >= {{startDate::timestamptz}}) as new_payers
    from ${s}.payments p
    join ${s}.users u on u.id = p.user_id
    join firsts f on f.user_id = p.user_id
    where p.status = 'SUCCEEDED' and not u.is_bot
      and p.paid_at >= {{startDate::timestamptz}} and p.paid_at <= {{endDate::timestamptz}}`,
    data,
  );
  const [people] = await query(
    `select count(*) as registrations
    from ${s}.users u
    where not u.is_bot
      and u.created_at >= {{startDate::timestamptz}} and u.created_at <= {{endDate::timestamptz}}`,
    data,
  );
  const [gens] = await query(
    `select count(*) filter (where g.status = 'COMPLETED') as completed,
      count(*) filter (where g.status = 'FAILED') as failed,
      count(distinct g.user_id) as active,
      sum(g.api_cost_usd) as api_cost
    from ${s}.generations g
    join ${s}.users u on u.id = g.user_id
    where not u.is_bot and not g.is_deleted
      and g.created_at >= {{startDate::timestamptz}} and g.created_at <= {{endDate::timestamptz}}`,
    data,
  );
  const [spend] = await query(
    `select sum(cost_usd) as cost
    from ${s}.ad_spend_daily
    where spend_date >= ({{startDate::timestamptz}} at time zone {{timezone}})::date
      and spend_date <= ({{endDate::timestamptz}} at time zone {{timezone}})::date`,
    data,
  );
  const [subs] = await query(
    `select count(*) as active
    from ${s}.subscriptions sb
    join ${s}.users u on u.id = sb.user_id
    where not u.is_bot and sb.status in ${ACCESS_STATUSES}
      and sb.current_period_end > {{now::timestamptz}}`,
    data,
  );

  return {
    revenue: money(money_?.revenue),
    starsRevenue: money(money_?.stars),
    payments: int(money_?.payments),
    payers: int(money_?.payers),
    newPayers: int(money_?.new_payers),
    registrations: int(people?.registrations),
    generations: int(gens?.completed),
    failedGenerations: int(gens?.failed),
    activeUsers: int(gens?.active),
    apiCostUsd: usd(gens?.api_cost),
    adSpendUsd: usd(spend?.cost),
    activeSubscriptions: int(subs?.active),
  };
}

async function getBreakdowns(query: RawQuery, s: string, data: Record<string, any>) {
  const rate = '{{starsRate::float8}}';
  const paidInRange = `p.status = 'SUCCEEDED' and not u.is_bot
    and p.paid_at >= {{startDate::timestamptz}} and p.paid_at <= {{endDate::timestamptz}}`;
  const generatedInRange = `not u.is_bot and not g.is_deleted
    and g.created_at >= {{startDate::timestamptz}} and g.created_at <= {{endDate::timestamptz}}`;

  const products = await query(
    `select case
        when p.subscription_plan_id is not null then 'subscription'
        when pk.packet_type in ('trial', 'topup') then pk.packet_type
        when p.packet_id is not null then 'packet'
        else 'other'
      end as product,
      sum(${baseAmount(rate)}) as revenue, count(*) as payments, count(distinct p.user_id) as payers
    from ${s}.payments p
    join ${s}.users u on u.id = p.user_id
    left join ${s}.packets pk on pk.id = p.packet_id
    where ${paidInRange}
    group by 1
    order by 2 desc, 1`,
    data,
  );

  const methods = await query(
    `select p.method, sum(${baseAmount(rate)}) as revenue, count(*) as payments
    from ${s}.payments p
    join ${s}.users u on u.id = p.user_id
    where ${paidInRange}
    group by 1
    order by 2 desc, 1`,
    data,
  );

  const generation = (column: string, limit = '') =>
    query(
      `select ${column} as key,
        count(*) filter (where g.status = 'COMPLETED') as completed,
        count(*) filter (where g.status = 'FAILED') as failed,
        sum(g.api_cost_usd) as api_cost
      from ${s}.generations g
      join ${s}.users u on u.id = g.user_id
      where ${generatedInRange}
      group by 1
      order by 2 desc, 3 desc, 1
      ${limit}`,
      data,
    );
  const generationTypes = await generation('g.type');
  const models = await generation('g.model_id', `limit ${TOP_MODELS}`);

  // People who registered in the range, by acquisition label: their payments in
  // the range, next to the ad spend on that label.
  const sources = await query(
    `with cohort as (
      select u.id, u.acquisition_source_param as source
      from ${s}.users u
      where not u.is_bot
        and u.created_at >= {{startDate::timestamptz}} and u.created_at <= {{endDate::timestamptz}}
    ),
    paid as (
      select p.user_id, sum(${baseAmount(rate)}) as revenue
      from ${s}.payments p
      where p.status = 'SUCCEEDED'
        and p.paid_at >= {{startDate::timestamptz}} and p.paid_at <= {{endDate::timestamptz}}
      group by p.user_id
    ),
    people as (
      select c.source, count(*) as registrations, count(pd.user_id) as payers,
        coalesce(sum(pd.revenue), 0) as revenue
      from cohort c
      left join paid pd on pd.user_id = c.id
      group by c.source
    ),
    spend as (
      select source_param as source, sum(cost_usd) as cost
      from ${s}.ad_spend_daily
      where spend_date >= ({{startDate::timestamptz}} at time zone {{timezone}})::date
        and spend_date <= ({{endDate::timestamptz}} at time zone {{timezone}})::date
      group by 1
    )
    select coalesce(pe.source, sp.source) as source,
      coalesce(pe.registrations, 0) as registrations,
      coalesce(pe.payers, 0) as payers,
      coalesce(pe.revenue, 0) as revenue,
      coalesce(sp.cost, 0) as spend
    from people pe
    full join spend sp on sp.source = pe.source
    order by revenue desc, registrations desc, spend desc, source nulls last`,
    data,
  );

  const generationRow = (row: any) => ({
    completed: int(row.completed),
    failed: int(row.failed),
    apiCostUsd: usd(row.api_cost),
  });

  return {
    products: products.map((row: any) => ({
      product: row.product,
      revenue: money(row.revenue),
      payments: int(row.payments),
      payers: int(row.payers),
    })),
    methods: methods.map((row: any) => ({
      method: row.method,
      revenue: money(row.revenue),
      payments: int(row.payments),
    })),
    generationTypes: generationTypes.map((row: any) => ({ type: row.key, ...generationRow(row) })),
    models: models.map((row: any) => ({ model: row.key, ...generationRow(row) })),
    sources: sources.map((row: any) => ({
      source: row.source ?? null,
      registrations: int(row.registrations),
      payers: int(row.payers),
      revenue: money(row.revenue),
      adSpendUsd: usd(row.spend),
    })),
  };
}

const isoDay = (date: Date) => date.toISOString().slice(0, 10);

// Monday of the week, as a UTC calendar date.
function mondayOf(day: string) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date;
}

function cohortGrid(
  firstMonday: Date,
  weeks: number,
  depth: number,
  sizes: Map<number, number>,
  returned: Map<string, number>,
  isOpen: (index: number, offset: number) => boolean,
): CohortRow[] {
  const rows: CohortRow[] = [];
  for (let index = 0; index < weeks; index++) {
    const monday = new Date(firstMonday.getTime() + index * WEEK_MS);
    const size = sizes.get(index) ?? 0;
    rows.push({
      weekStart: isoDay(monday),
      size,
      retention: Array.from({ length: depth }, (_, offset) =>
        isOpen(index, offset) ? pct(returned.get(`${index}:${offset}`) ?? 0, size) : null,
      ),
    });
  }
  return rows.reverse(); // fresh cohorts on top
}

// Weekly cohorts like Pulse: share of the cohort that generated in week N of
// its life. Registration cohorts count calendar weeks; paying cohorts count
// 7-day periods from the exact first payment, and a cell opens only when that
// period has passed for every payer of the cohort.
async function getCohorts(
  query: RawQuery,
  s: string,
  data: Record<string, any>,
  now: Date,
  weeks: number,
  depth: number,
) {
  const [{ today }] = await query(
    `select to_char(({{now::timestamptz}} at time zone {{timezone}})::date, 'YYYY-MM-DD') as today`,
    data,
  );
  const thisMonday = mondayOf(today);
  const firstMonday = new Date(thisMonday.getTime() - (weeks - 1) * WEEK_MS);
  const windowStart = isoDay(firstMonday);
  const weekIndex = (day: string) =>
    Math.floor((mondayOf(day).getTime() - firstMonday.getTime()) / WEEK_MS);
  const cohortData = { ...data, windowStart };
  const local = (column: string) => `(${column} at time zone {{timezone}})`;
  const windowStartAt = `({{windowStart}}::date::timestamp at time zone {{timezone}})`;

  // Registration cohorts.
  const regSizes = new Map<number, number>();
  for (const row of await query(
    `select to_char(${local('u.created_at')}::date, 'YYYY-MM-DD') as day, count(*) as count
    from ${s}.users u
    where not u.is_bot and u.created_at >= ${windowStartAt} and u.created_at <= {{now::timestamptz}}
    group by 1`,
    cohortData,
  )) {
    const index = weekIndex(row.day);
    regSizes.set(index, (regSizes.get(index) ?? 0) + int(row.count));
  }

  const regReturned = new Map<string, number>();
  for (const row of await query(
    `with reg as (
      select u.id, ${local('u.created_at')}::date as day
      from ${s}.users u
      where not u.is_bot and u.created_at >= ${windowStartAt} and u.created_at <= {{now::timestamptz}}
    ),
    act as (
      select distinct g.user_id, ${local('g.created_at')}::date as day
      from ${s}.generations g
      where not g.is_deleted and g.created_at >= ${windowStartAt} and g.created_at <= {{now::timestamptz}}
    )
    select to_char(date_trunc('week', r.day)::date, 'YYYY-MM-DD') as cohort,
      (date_trunc('week', a.day)::date - date_trunc('week', r.day)::date) / 7 as offset,
      count(distinct r.id) as count
    from reg r
    join act a on a.user_id = r.id
    group by 1, 2`,
    cohortData,
  )) {
    const offset = int(row.offset);
    if (offset >= 0 && offset < depth) {
      regReturned.set(`${weekIndex(row.cohort)}:${offset}`, int(row.count));
    }
  }

  const todayIndex = weekIndex(today);
  const registration = cohortGrid(
    firstMonday,
    weeks,
    depth,
    regSizes,
    regReturned,
    (index, offset) => offset < Math.min(depth, todayIndex - index + 1),
  );

  // Paying cohorts: anchored at the first successful payment ever.
  const anchors = new Map<string, { index: number; anchor: Date }>();
  const paySizes = new Map<number, number>();
  const latestAnchor = new Map<number, Date>();
  for (const row of await query(
    `select p.user_id, min(p.paid_at) as anchor,
      to_char((min(p.paid_at) at time zone {{timezone}})::date, 'YYYY-MM-DD') as day
    from ${s}.payments p
    join ${s}.users u on u.id = p.user_id
    where p.status = 'SUCCEEDED' and not u.is_bot
    group by p.user_id
    having min(p.paid_at) >= ${windowStartAt} and min(p.paid_at) < {{now::timestamptz}}`,
    cohortData,
  )) {
    const index = weekIndex(row.day);
    const anchor = new Date(row.anchor);
    anchors.set(row.user_id, { index, anchor });
    paySizes.set(index, (paySizes.get(index) ?? 0) + 1);
    if (!latestAnchor.has(index) || anchor > latestAnchor.get(index)) {
      latestAnchor.set(index, anchor);
    }
  }

  const payReturned = new Map<string, Set<string>>();
  if (anchors.size) {
    for (const row of await query(
      `select g.user_id, g.created_at
      from ${s}.generations g
      where not g.is_deleted and g.created_at >= ${windowStartAt} and g.created_at < {{now::timestamptz}}
        and g.user_id = any({{users}})`,
      { ...cohortData, users: [...anchors.keys()] },
    )) {
      const { index, anchor } = anchors.get(row.user_id);
      const offset = Math.floor((new Date(row.created_at).getTime() - anchor.getTime()) / WEEK_MS);
      if (offset < 0 || offset >= depth) continue;
      const key = `${index}:${offset}`;
      if (!payReturned.has(key)) payReturned.set(key, new Set());
      payReturned.get(key).add(row.user_id);
    }
  }

  const paying = cohortGrid(
    firstMonday,
    weeks,
    depth,
    paySizes,
    new Map([...payReturned].map(([key, users]) => [key, users.size])),
    (index, offset) => {
      const latest = latestAnchor.get(index);
      return !!latest && now.getTime() >= latest.getTime() + (offset + 1) * WEEK_MS;
    },
  );

  return { depth, registration, paying };
}

// Daily stacks for the overview charts: sign-ups by acquisition label and
// completed generations by model. The top STACK_TOP keys over the range keep
// their own series, the rest fold into OTHER_KEY.
const STACK_TOP = 5;

export function stack(days: string[], rows: any[]): StackSeries[] {
  const totals = new Map<string | null, number>();
  for (const row of rows) {
    const key = row.key ?? null;
    totals.set(key, (totals.get(key) ?? 0) + int(row.count));
  }
  const ranked = [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([key]) => key);
  const top = ranked.slice(0, ranked.length > STACK_TOP + 1 ? STACK_TOP : STACK_TOP + 1);
  const keys: (string | null)[] = ranked.length > top.length ? [...top, OTHER_KEY] : top;
  const index = new Map(days.map((day, i) => [day, i]));
  const series = keys.map(key => ({ key, values: days.map(() => 0) }));
  for (const row of rows) {
    const key = row.key ?? null;
    const slot = top.includes(key) ? keys.indexOf(key) : keys.length - 1;
    const i = index.get(row.day);
    if (i !== undefined) series[slot].values[i] += int(row.count);
  }
  return series;
}

async function getStacks(query: RawQuery, s: string, data: Record<string, any>, days: string[]) {
  const day = (column: string) =>
    `to_char((${column} at time zone {{timezone}})::date, 'YYYY-MM-DD')`;
  const sources = await query(
    `select ${day('u.created_at')} as day, u.acquisition_source_param as key, count(*) as count
    from ${s}.users u
    where not u.is_bot
      and u.created_at >= {{startDate::timestamptz}} and u.created_at <= {{endDate::timestamptz}}
    group by 1, 2`,
    data,
  );
  const models = await query(
    `select ${day('g.created_at')} as day, g.model_id as key, count(*) as count
    from ${s}.generations g
    join ${s}.users u on u.id = g.user_id
    where not u.is_bot and not g.is_deleted and g.status = 'COMPLETED'
      and g.created_at >= {{startDate::timestamptz}} and g.created_at <= {{endDate::timestamptz}}
    group by 1, 2`,
    data,
  );
  return { sources: stack(days, sources), models: stack(days, models) };
}

export async function getBusinessReport({
  startDate,
  endDate,
  timezone,
  now = new Date(),
  cohortWeeks = 12,
  cohortDepth = 8,
  schema = PIKME_SCHEMA,
}: BusinessParams): Promise<BusinessReport> {
  assertTimezone(timezone);
  const s = schemaName(schema);

  // Queries run one after another on purpose: the PIKME role allows only a
  // few connections, and each foreign scan may hold one.
  return prisma.rawTransaction(
    async query => {
      const starsRate = await getStarsRate(query, s);
      const data = { startDate, endDate, timezone, now, starsRate };

      const daily = await getDaily(query, s, { startDate, endDate, timezone, now }, starsRate);
      const totals = await getTotals(query, s, data);
      const breakdowns = await getBreakdowns(query, s, data);
      const cohorts = await getCohorts(query, s, data, now, cohortWeeks, cohortDepth);
      const stacks = await getStacks(
        query,
        s,
        data,
        daily.map(row => row.day),
      );

      return { starsRate, totals, daily, ...breakdowns, cohorts, stacks };
    },
    { statementTimeoutMs: STATEMENT_TIMEOUT_MS, timeoutMs: REPORT_TIMEOUT_MS },
  );
}
