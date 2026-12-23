# ТЗ: схема `analytics` и роль только для чтения в базе PIKME

Репозиторий: `shotika-pikme`, проект `PIKME MINIAPP/backend`. Результат — одна SQL-миграция
и короткая инструкция для владельца. Код приложения не меняется.

## Зачем

Система аналитики на базе Umami (отдельный сервис) получит вкладку «Бизнес»: деньги,
пользователи, подписки, генерации, юнит-экономика. Считать она будет сама, читая базу
PIKME напрямую (`postgres_fdw`) через безопасный слой:

- только представления (views) в отдельной схеме `analytics`;
- без персональных данных и служебных секретов;
- отдельная роль без доступа к остальной базе, с таймаутами и лимитом подключений.

Дашборд «Пульс» в админке PIKME — отдельная вещь: его не трогать и не переделывать.
Его код (`adapters/db/pulse_adapter.py`, `adapters/db/stats_adapter.py`) — только
образец правил расчёта, чтобы цифры во вкладке «Бизнес» совпали с ним.

## Границы

- Только новая миграция в `backend/migrations/` (следующий свободный номер,
  формат как у `148_token_denomination_log.sql`: SQL в `BEGIN; … COMMIT;`,
  идемпотентно — `CREATE OR REPLACE VIEW`, проверка существования роли).
- Пароль роли в миграции не задавать и в репозиторий не класть: роль создаётся
  `NOLOGIN`, вход включает владелец вручную (см. ниже).
- Не применять миграцию к проду самому. Проверять на локальной/dev базе.
- Не трогать чужие незакоммиченные правки; отдельная ветка, коммит только своих файлов.

## Представления (схема `analytics`)

Правило: в представление попадают только поля для метрик. Имена — как в исходных
таблицах, без переименований, кроме отмеченных. Служебные боты (`users.source = 'bot'`)
не отфильтровывать, а отдавать флагом: фильтр делает потребитель, как в «Пульсе»
(`source IS NULL OR source <> 'bot'`).

**`analytics.users`** ← `users`
`id, created_at, first_opened_at, last_active_at, source, auth_provider, language,
utc_offset_minutes, acquisition_source_param, acquisition_cost_usd,
(referrer_id IS NOT NULL) AS is_referred, (banned_at IS NOT NULL) AS is_banned,
(source = 'bot') AS is_bot`
Не включать: `telegram_id, max_id, chat_id, username, first_name, last_name,
photo_url, email, receipt_email, referral_code, ban_reason, token_version`, балансы.

**`analytics.payments`** ← `payments`
`id, user_id, status, method, provider, platform, currency, amount, full_amount, credits,
packet_id, subscription_plan_id, subscription_id, discount_scenario,
layout_variant, pricing_variant, topup_variant, topup_history_segment,
(saved_method_id IS NOT NULL) AS is_one_click, created_at, completed_at,
coalesce(completed_at, created_at) AS paid_at`
Не включать: `external_payment_id, payment_url, receipt_url, idempotency_key,
saved_method_id, discount_id`.

**`analytics.subscriptions`** ← `subscriptions`
`id, user_id, plan_id, status, payment_method, current_period_start, current_period_end,
price_per_period, credits_per_period, renewal_attempts, cancelled_at, created_at`
Не включать: внутренние идентификаторы операций и токены платёжных провайдеров.

**`analytics.generations`** ← `generations`
`id, user_id, type, status, model_id, provider_name, source, platform, cost,
api_cost_usd, api_cost_basis, is_unlimited, unlimited_resource, is_deleted, failure_reason,
(trend_id IS NOT NULL) AS from_trend, (parent_generation_id IS NOT NULL) AS is_derived,
created_at, submitted_at, completed_at`
Не включать: `prompt, parameters, reference_images, reference_videos, result_url,
thumbnail_url, thumbnail_lg_url, provider_task_id, provider_endpoint, error_message,
card_context`.

**Справочники** (целиком, данных пользователей там нет):
- `analytics.packets` ← `packets`: `id, name, credits, price_rub, price_stars, is_visible,
  packet_type, first_time_only`
- `analytics.subscription_plans` ← `subscription_plans`: `id, name, credits_per_month,
  price_rub, price_stars, is_visible`

**Расходы**:
- `analytics.ad_spend_daily` ← `ad_spend_daily`: `spend_date, source_param` и расход
  в USD (колонка как в модели `AdSpendDaily`), агрегат
  `sum(...) GROUP BY spend_date, source_param`, без `account_id`/`ad_id`.
- `analytics.referral_transactions` ← `referral_transactions`: `id, user_id, type, amount,
  related_payment_id, created_at` (без `description`).

Если имя колонки в базе отличается от модели (проверить `\d+` на dev базе) — брать
фактическое. Если колонки нет — не выдумывать, а отметить в отчёте.

## Роль `pulse_reader`

В той же миграции:

```sql
-- создать, если нет: NOLOGIN, без наследования и прав на создание
CREATE ROLE pulse_reader NOLOGIN NOINHERIT NOCREATEDB NOCREATEROLE;
ALTER ROLE pulse_reader CONNECTION LIMIT 3;
ALTER ROLE pulse_reader SET statement_timeout = '30s';
ALTER ROLE pulse_reader SET idle_in_transaction_session_timeout = '60s';
ALTER ROLE pulse_reader SET default_transaction_read_only = on;

REVOKE ALL ON SCHEMA public FROM pulse_reader;
GRANT USAGE ON SCHEMA analytics TO pulse_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA analytics TO pulse_reader;
ALTER DEFAULT PRIVILEGES IN SCHEMA analytics GRANT SELECT ON TABLES TO pulse_reader;
```

Представления создаются владельцем таблиц, поэтому читатель видит данные через них, не
имея прав на сами таблицы. Убедиться, что у `PUBLIC` нет `SELECT` на таблицы `public`
(если есть — сообщить в отчёте, не менять самому).

## Индексы

Типовые запросы вкладки «Бизнес» — диапазон дат по `payments.paid_at`,
`generations.created_at`, `users.created_at`, `subscriptions.current_period_end`.
Проверить `EXPLAIN` на dev базе для выборки за 90 дней. Если нужен индекс (например, на
выражение `coalesce(completed_at, created_at)` у `payments`), вынести его в отдельную
миграцию с `CREATE INDEX CONCURRENTLY` без `BEGIN/COMMIT` (внутри транзакции так нельзя)
и описать в отчёте.

## Проверка (на dev/локальной базе)

Скрипт или pytest, который под `SET ROLE pulse_reader` (после временного `LOGIN` на dev):
1. `SELECT` из каждого представления работает.
2. `SELECT` из `public.users`, `public.payments` — ошибка прав.
3. `INSERT/UPDATE` в представления — ошибка (read-only).
4. Ни в одном представлении нет колонок из списков «не включать»
   (проверка по `information_schema.columns`).
5. `SHOW statement_timeout` под ролью = `30s`.
6. Сверка с «Пульсом» за 30 дней на dev данных: выручка по дням (`status = 'succeeded'`,
   по `paid_at`, звёзды `XTR` по курсу из `packets`, как в
   `PulseAdapter._stars_to_rub_rate`), регистрации, генерации и активные по генерациям.
   Суммы из представлений совпадают с `PulseAdapter.get_daily_series(30)`.

## Инструкция для владельца (в отчёт, не выполнять)

1. Применить миграцию на проде обычным способом.
2. Включить вход: `ALTER ROLE pulse_reader LOGIN PASSWORD '<сгенерировать>';`
3. Разрешить подключение только с адреса сервера аналитики (`pg_hba.conf`/файрвол),
   по TLS, если база доступна извне.
4. Передать адрес, порт, базу и пароль в `.env` сервиса аналитики (не в чат и не в git).

## Отчёт агента

Что создано, номер миграции, вывод проверок 1–6, расхождения в именах колонок, нужен ли
отдельный индекс, и готовый текст инструкции для владельца.
