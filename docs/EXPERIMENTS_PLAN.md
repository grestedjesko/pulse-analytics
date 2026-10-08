# pulse-analytics: план

Единый сервис аналитики PIKME на базе форка Umami 3.4.0. Заменяет PostHog и
«Пульс» в админке PIKME: трафик, воронки, ретеншн, записи сессий, фича-флаги,
эксперименты, бизнес-метрики — один интерфейс, одна база.

## Принципы

- **Один источник истины** — Postgres форка: события, сессии, флаги,
  эксперименты, снимки результатов, данные PIKME через `postgres_fdw`.
- **Своей статистики не пишем.** Эксперименты считает движок `gbstats`
  (GrowthBook, MIT), варианты раздают официальные SDK GrowthBook (JS, Python, MIT).
  Приложение GrowthBook не ставим.
- **Каждая цифра считается в одном месте:** всё про эксперименты — `gbstats`
  (вход собирает наш SQL), всё остальное — Umami. Воронка по вариантам — это
  шаги-метрики того же эксперимента; записи сессий — фильтр, не расчёт.
- **Подсчёт по людям** (`distinct_id = user.id`), не по сессиям.
- **ПДн и `initData` в аналитику не попадают**: только `user.id`;
  трекер и рекордер подключаются с `data-exclude-hash="true"`.
- **Форк минимально трогает Umami**: своё — в `src/lib/experiments`,
  `src/queries/prisma/experiment.ts` и т.п., миграции `prisma/migrations/pulse_NN_*`.

## Архитектура

```
 Миниапп / бэкенд PIKME
   GrowthBook SDK ──GET /api/features/<ключ>──►┐
   trackingCallback ──POST /api/send──────────►│  pulse-analytics (Umami)
   umami.track / identify ────────────────────►│  ├─ UI: аналитика, флаги, эксперименты, бизнес
                                               │  ├─ Postgres (+ pikme.* через fdw)
                                               │  └─ SQL → агрегаты по людям ──► stats (gbstats)
                                               └──────────────────────────── результаты в UI
```

## Сделано

- Форк поднят локально (Node 22, pnpm 12.3.4, Postgres 15 в docker, GeoLite2).
- Сайт «PIKME miniapp», трекер и `identify` в миниаппе (`webapp/src/lib/umami.ts`, не закоммичено в PIKME).
- `data-exclude-hash` для рекордера (`src/recorder/index.js`), утечка `#tgWebAppData` закрыта.

---

## Фаза 0. Подготовка — Low

- [x] Ветка `pulse/main`, коммит текущих правок.
- [ ] Android: почему сессия без `distinct_id`.
- [ ] Воспроизведение записей на iOS и Android.

## Фаза 1. Подсчёт по людям — Medium

- [ ] Ключ человека `coalesce(distinct_id, session_id)` + `session_link`.
- [ ] Отчёты: DAU/WAU/MAU и stickiness, воронка и ретеншн по людям (окно в часах/днях).
- [ ] Индекс `session(website_id, distinct_id)`.
- [ ] Не слать pageview до `identify` (`data-auto-track="false"` + ручной первый pageview).

## Фаза 2. Статистический движок `stats` — Medium

- [x] Контейнер `stats/`: Python 3.11, `gbstats` из релиза GrowthBook v5.1.0 (PyPI-версия
      0.8.0 от 2024 г. устарела), `POST /analyze` → `process_experiment_results`,
      `GET /health`. Строгая проверка имён полей: `gbstats` молча игнорирует незнакомые.
- [x] Клиент `src/lib/experiments/stats.ts`: сборка `analyses`/`metrics`/`query_results`, разбор ответа.
- [x] Сервис `stats` в docker-compose, `STATS_URL` (локально — контейнер `pulse-stats` на :18765).
- [x] Проверка: 11 тестов обёртки (паритет с прямым вызовом `gbstats`) и 17 тестов клиента
      (включая живой контейнер). Движок воспроизводит результат PostHog для 34/104 против
      24/128: дельта −42,65%, интервал [−68,68%; −16,61%], вероятность победы < 0,1%.
      Отчёт: `docs/tdd/phase-2-stats.tdd.md`.

## Фаза 3. Флаги и эксперименты: данные и SDK — High

- [x] Таблицы `feature_flag`, `experiment` (миграция `pulse_01_feature_flags_experiments`;
      статусы `draft → running ⇄ paused → completed`, победитель, фаза). Метрики и снимки
      результатов — в фазе 5.
- [x] `GET /api/features/[clientKey]` (ключ клиента = id сайта) в формате GrowthBook SDK
      (`hashAttribute: id`, `hashVersion: 2`, `seed` = ключ эксперимента), CORS открыт, кэш 30 с.
- [x] API: `/api/websites/[websiteId]/flags[/flagId]`, `/experiments[/experimentId]`,
      `/experiments/[experimentId]/status`. Ключ флага неизменяем; флаг с экспериментами не
      удаляется; удаляются только черновики; один активный эксперимент на флаг.
- [x] Запрет менять ключ, охват, флаг, варианты и веса у начатого эксперимента.
- [x] Проверка официальным `@growthbook/growthbook` 1.8.0 и сквозной сценарий через HTTP
      на dev-сервере. Отчёт: `docs/tdd/phase-3-flags-experiments.tdd.md`.

## Фаза 4. Экспозиции — Low

- [x] Событие `$experiment_viewed` с `experiment_id`, `variation_id` (из `trackingCallback`);
      проверено вживую через `/api/send` — ложится в `event_data` с этими ключами.
- [x] Первая экспозиция человека; видевшие несколько вариантов исключаются и считаются отдельно
      (`src/queries/sql/experiments/getExperimentExposures.ts`, CTE `exposures` для фазы 5).
      Интеграционный тест на реальном Postgres в откатываемой транзакции
      (`PULSE_TEST_DATABASE_URL`).

## Фаза 5. Расчёт результатов — High

- [x] Метрики эксперимента (`experiment.metrics`, `metricSchema`): событие, страница, сумма
      числового свойства (выручка), воронка из 2–10 шагов; роли primary/secondary/guardrail.
- [x] SQL: значение метрики на человека после первой экспозиции и до конца окна → `users`,
      `sum`, `sumSquares` по вариантам (`getMetricAggregates.ts`, тесты на Postgres).
- [x] Воронка: шаг засчитывается, только если предыдущий был раньше; каждый шаг — отдельная
      бинарная метрика для `gbstats`.
- [x] Вызов `stats`, снимок в `experiment_snapshot`; `GET .../results` пересчитывает при
      `refresh=1` или если снимок старше часа; у завершённого эксперимента финальный снимок
      не пересчитывается; сбой движка → 502.
- [x] Сквозная проверка на dev-сервере: 34/104 против 24/128 → дельта −42,65%,
      интервал [−68,68%; −16,61%] — совпадает с PostHog.
- [ ] Разрезы (платформа, страна) и кумулятивный график по дням.

## Фаза 6. Интерфейс — High

- [ ] Навигация: «Эксперименты», «Флаги».
- [ ] Список, редактор, кнопки статусов и выбора победителя.
- [ ] Карточка как в PostHog: экспозиции и доли + SRM, метрики (значение, дельта,
      вероятность победы, интервал), таблица по вариантам, «Записи», воронка, график, разрезы.
- [ ] Флаги: список, редактор, вкл/выкл. Русские переводы.

## Фаза 7. Бизнес-метрики PIKME — Medium

- [ ] В PIKME: схема `analytics` (`users`, `payments`, `subscriptions`, `generations`),
      роль `pulse_reader` (только `SELECT`, `statement_timeout`, лимит подключений).
- [ ] В форке: `postgres_fdw` → схема `pikme`; метрики «оплата», «выручка на участника».
- [ ] Раздел «Бизнес» — всё из «Пульса»; сверка цифр с ним.

## Фаза 8. Интеграция в PIKME (по инструкции) — Medium

- [ ] Webapp: `@growthbook/growthbook-react`, атрибуты `{ id, platform }`,
      `trackingCallback → umami.track('$experiment_viewed', …)`.
- [ ] Бэкенд: Python SDK `growthbook` для серверных экспериментов.
- [ ] Флаги PostHog доводим в PostHog; новые эксперименты — только здесь.

## Фаза 9. Деплой и отключение — Medium

- [ ] docker-compose: Umami из своего Dockerfile, Postgres, `stats`; бэкапы, домен, HTTPS, свой пароль.
- [ ] 2–4 недели параллельно, сверка с PostHog и «Пульсом».
- [ ] Архив PostHog, удаление posthog-js, страницы «Пульс» и её эндпоинтов.

## Риски

| Риск | Что делаем |
|---|---|
| Формат `/api/features` не совпадёт с SDK | Тесты официальным SDK |
| Правка весов посреди теста перемешает варианты | Блокировка, только новая фаза |
| Неверный вход `gbstats` даст правдоподобные ложные цифры | Эталонные тесты и сквозной тест на синтетике |
| Тяжёлый SQL по людям | Индексы, снимки; при росте — ClickHouse |
| Нагрузка на прод PIKME | Роль с таймаутом и лимитом, кэш, реплика при необходимости |
| Конфликты с upstream | Свои модули, миграции `pulse_*` |
