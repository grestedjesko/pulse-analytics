# TDD-отчёт: фаза 2 — статистический движок

**План:** `docs/EXPERIMENTS_PLAN.md`, фаза 2.
**Ветка:** `pulse/main`.

## Сценарии

- Как сервис аналитики, я отправляю агрегаты метрики по вариантам и получаю
  вероятность победы, интервал и дельту, посчитанные `gbstats` без изменений.
- Как разработчик, я получаю понятную ошибку, если вход для движка собран неверно,
  а не правдоподобные, но ложные цифры.

## Задачи и доказательства

| Задача | RED | GREEN |
|---|---|---|
| Обёртка `stats/server.py` | `53b6433e3`: `ModuleNotFoundError: No module named 'server'` | `4b4fea980`: `python -m unittest test_server` → 11 tests OK |
| Клиент `src/lib/experiments/stats.ts` | `609cfc2b0`: `Failed to resolve import "./stats"` | `9461f4730`: 17 passed (с `STATS_URL` на живой контейнер) |

## Что гарантируют тесты

| # | Гарантия | Тест | Тип | Результат |
|---|---|---|---|---|
| 1 | Обёртка возвращает те же `chanceToWin` и `ci`, что прямой вызов `gbstats` | `stats/test_server.py:test_matches_direct_gbstats_call` | unit | PASS |
| 2 | Для 34/104 против 24/128 дельта −42,65%, интервал [−68,68%; −16,61%], победа < 0,1% (как в PostHog) | `test_reproduces_posthog_screenshot`, `stats.test.ts:real engine reproduces…` | unit + интеграция | PASS |
| 3 | Ответ — строгий JSON даже при пустом варианте (NaN/inf → null) | `test_output_is_strict_json` | unit | PASS |
| 4 | Незнакомое поле в настройках — ошибка 400, а не тихий откат к умолчаниям | `test_rejects_unknown_settings_fields` | unit | PASS |
| 5 | Без `metrics`/`analyses`/`query_results` — 400; битый JSON — 400; чужой путь — 404 | `HttpTest.*` | интеграция (HTTP) | PASS |
| 6 | Бинарная метрика → `mean`/`binomial`, сумма → `count`; веса нормируются; колонки `m0_*` | `stats.test.ts: buildStatsRequest …` | unit | PASS |
| 7 | Строка для неизвестного варианта и меньше двух вариантов — ошибка | `rejects rows for variations…`, `rejects fewer than two…` | unit | PASS |
| 8 | Числа `gbstats` передаются без изменений, у контроля поля сравнения пустые, SRM на месте | `parseStatsResponse …` (фикстура — настоящий ответ движка) | unit | PASS |
| 9 | Ошибка движка превращается в `StatsEngineError` с его сообщением; без `STATS_URL` — явная ошибка | `analyzeExperiment …` | unit | PASS |

Команды:

```bash
docker run --rm -v "$PWD/stats":/app -w /app pulse-stats-deps python -m unittest test_server
STATS_URL=http://localhost:18765 pnpm vitest run src/lib/experiments
```

## Покрытие и пробелы

- Провайдера покрытия vitest в проекте нет; добавлять его в `package.json` Umami ради
  метрики не стали. Все ветки `stats.ts` (обе проверки в `buildStatsRequest`, ошибка
  движка, отсутствие `STATS_URL`, успешный ответ, ошибка анализа) покрыты тестами выше.
- Интеграционный тест клиента выполняется только при заданном `STATS_URL`; без него
  он пропускается (16 passed, 1 skipped).
- Версия `gbstats` зафиксирована (тег v5.1.0 + sha256 архива). При обновлении сначала
  прогнать оба набора тестов.
