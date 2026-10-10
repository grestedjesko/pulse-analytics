# ТЗ: интеграция PIKME с pulse-analytics (флаги, эксперименты, аналитика по людям)

Репозиторий: `shotika-pikme`, проект `PIKME MINIAPP` (`webapp/` — React 18 + Vite,
`backend/` — FastAPI). Работать только в нём.

## Контекст

pulse-analytics — наш форк Umami 3.4 (Postgres), отдельная система аналитики; со страницей
«Пульс» в админке PIKME не связана, её не трогать. В форке уже есть:

- трекер `script.js` и запись сессий `recorder.js`;
- фича-флаги и A/B-эксперименты, которые отдаются в формате GrowthBook SDK;
- расчёт результатов экспериментов движком GrowthBook (`gbstats`);
- подсчёт по людям: человек = `distinct_id` из `identify`, а если его нет — анонимная сессия.

Задача: подключить PIKME к флагам и экспериментам форка и закрыть дыры в данных.
PostHog остаётся работать параллельно до отдельного решения: его не удалять и не ломать.

## Что уже сделано в PIKME (не переделывать)

- `webapp/src/lib/umami.ts` — загрузка `script.js` и `recorder.js`, функции
  `umamiIdentify`/`umamiTrack`, `data-exclude-hash` (в hash Telegram лежит подписанный
  initData; в аналитику он попадать не должен — сохранить).
- `webapp/src/contexts/AuthContext.tsx` — `umamiIdentify(String(user.id), { platform })`
  и `umamiTrack('app_opened')` после входа.
- Переменные `VITE_UMAMI_HOST`, `VITE_UMAMI_WEBSITE_ID` в `webapp/.env`. Без них все
  вызовы — no-op; так должно остаться для всех новых частей.

## Границы

- Не трогать чужие незакоммиченные правки в репозитории (`git status` покажет много
  файлов вне этой задачи). Коммитить только свои файлы, `.env` не коммитить.
- Распределение по вариантам у идущих тестов не менять. Три из них переносим только
  в части статистики (задача 5), остальные (`payment-layout-test-3`, exit offer) не трогаем.
  Новые эксперименты — только через pulse-analytics.
- Не отправлять в Umami персональные данные: `telegram_id`, username, email, телефон,
  initData, токены. Идентификатор человека — только внутренний `user.id`.
- Аналитика никогда не блокирует продукт: все вызовы с таймаутом, ошибки глотаются
  с `console.warn`/логом, при недоступности сервера — значения по умолчанию.
- Бизнес-метрики через `postgres_fdw` (схема `analytics`, роль `pulse_reader`) —
  не в этой задаче.

## Задача 1. Первый pageview — только после identify; запись сессий не терять

**Проблема.** Трекер шлёт pageview сразу при загрузке, до входа. При переданном `id` Umami
заводит отдельную сессию (`uuid(..., distinctId)`), поэтому первый экран попадает в
анонимную сессию, которая с человеком не склеивается. Сейчас локально 4 из 5 сессий анонимные.

**Сделать** (в `umami.ts` и рядом):

1. На теге `script.js` выставить `data-auto-track="false"` (`el.dataset.autoTrack = 'false'`).
2. Pageview отправлять вручную, `umami.track()` без аргументов (трекер сам возьмёт
   текущий URL и вырежет hash):
   - первый — когда AuthContext определился: либо пользователь известен и
     `umamiIdentify` уже вызван (pageview строго после него), либо точно установлено,
     что входа нет (веб-версия без логина). Страховка — таймаут 3 с, после него
     pageview уходит анонимно;
   - далее — на каждую смену маршрута react-router (`useLocation`): с выключенным
     auto-track трекер сам не слушает `history.pushState`. Не слать дубль на тот же
     `pathname + search` подряд.
3. `recorder.js` загружать только после того, как ушёл первый pageview. Recorder ждёт
   сессию трекера не дольше 5 с (`waitForSession`: 50 × 100 мс) и иначе молча не
   включается, поэтому загрузка «сразу после script.js» с отложенным pageview
   выключит запись.
4. `app_opened` оставить как есть (после identify).

**Приёмка.** Unit-тесты (vitest, замоканный `window.umami`):
- без пользователя pageview не уходит, пока auth не решён;
- после входа порядок вызовов строго `identify` → `track()`;
- смена маршрута даёт один pageview;
- `recorder.js` вставляется в DOM только после первого pageview;
- без `VITE_UMAMI_*` ничего не грузится и не падает.

## Задача 2. Флаги и эксперименты в webapp через GrowthBook SDK

**Сделать** `webapp/src/lib/growthbook.ts` (по образцу `lib/posthog.ts`):

- Пакет `@growthbook/growthbook` версии `1.8.x` (с ней проверен сервер форка;
  `@growthbook/growthbook-react` — по желанию, тогда той же линейки).
- `apiHost = VITE_UMAMI_HOST`, `clientKey = VITE_UMAMI_WEBSITE_ID`. SDK сам ходит в
  `GET {apiHost}/api/features/{clientKey}`. Стриминга на сервере нет:
  `init({ timeout: 1500, streaming: false })`.
- Атрибуты: `{ id: String(user.id), platform: __PLATFORM__ }`. Ставить `id` в
  том же месте, где `umamiIdentify`, тем же значением. До входа `id` нет — SDK не
  включает пользователя в эксперименты и отдаёт значения по умолчанию; это правильно.
- `trackingCallback: (experiment, result) => umamiTrack('$experiment_viewed',
  { experiment_id: experiment.key, variation_id: result.key })`. Имена события и
  полей фиксированы: по ним сервер считает участников. Ничего другого в событие не класть.
- Экспозиция = момент, когда человек реально видит вариант. Поэтому
  `getFeatureValue/isOn` вызывать там, где вариант рендерится (страница/модалка), а не на
  старте приложения «для префетча»: каждый вызов отправляет экспозицию, и это размывает
  выборку людьми, которые экран не открывали.
- Таргетинга по атрибутам (например «только новые аккаунты») форк пока не умеет.
  Условие проверять в коде **до** вызова SDK: неподходящему пользователю флаг не
  вычислять, показывать контроль. Тогда он не попадёт в эксперимент.
- Экспорт: `getFeatureValue(key, fallback)`, `isOn(key)`, хук
  `useFeatureValue(key, fallback)`, который перерисовывает компонент, когда загрузились
  фичи или поменялся пользователь.

**Приёмка.** Unit-тесты с замоканным `fetch`:
- без `VITE_UMAMI_*` и при ошибке/таймауте сети возвращаются fallback-значения;
- `trackingCallback` шлёт ровно `$experiment_viewed` с `experiment_id`/`variation_id`;
- до входа экспозиция не отправляется;
- один и тот же `id` получает один и тот же вариант (детерминированность);
- в README/комментарии — короткий пример заведения нового эксперимента в коде.

## Задача 3. Серверные события — в Umami с тем же id человека

**Зачем.** Метрики экспериментов в форке (оплата, выручка, воронки) считаются по событиям
Umami того же человека. Оплаты подтверждаются на сервере и сейчас уходят только в PostHog
(`backend/app/core/analytics.py`, функция `capture`).

**Сделать** `backend/app/core/umami.py` и вызов из `capture()` (зеркало, PostHog не трогать):

- `POST {UMAMI_HOST}/api/send`, тело:
  `{"type": "event", "payload": {"website": UMAMI_WEBSITE_ID, "name": <event>,
  "id": str(distinct_id), "url": "/server", "hostname": "server",
  "data": {...}, "userAgent": UA, "os": "server", "browser": "server", "device": "server"}}`.
- `userAgent` обязателен и должен быть браузерным, иначе Umami отбросит запрос как бота
  (проверено: `python-requests/…`, `httpx/…`, `PIKME-Backend/1.0` отсекаются). Рабочее
  значение: `Mozilla/5.0 (Linux) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0
  Safari/537.36 PikmeBackend`.
- Только белый список событий — действия самого пользователя: `payment_completed`,
  `topup_payment_completed`, `new_subscription_completed`, `became_paying`,
  `payment_refunded`, `generation_started`, `generation_completed`, `generation_failed`.
  Не зеркалить системные (`free_credit_granted`, `exit_offer_granted`, рассылки, пуши,
  `bot_*`, `experiment_assigned`): иначе человек станет «активным», не открывая приложение.
- `data`: убрать ключи, начинающиеся с `$`, и `telegram_id`. Оставить только скаляры
  (str/int/float/bool). `amount` — число (по нему считается выручка). Имя события ≤ 50 символов.
- Отправка асинхронная, fire-and-forget, таймаут 2 с, одна попытка, ошибки только в лог.
  Платёжный код не должен ждать Umami и не должен падать из-за него. Без `UMAMI_HOST`
  или `UMAMI_WEBSITE_ID` — no-op.
- Новые переменные `UMAMI_HOST`, `UMAMI_WEBSITE_ID` — в `env.prod.example` и
  docker-compose (значения не коммитить).

**Приёмка.** pytest с замоканным HTTP:
- формат тела и User-Agent;
- фильтрация белого списка, ключей `$*` и `telegram_id`;
- без env — ни одного запроса;
- ошибка/таймаут Umami не пробрасывается и не замедляет `capture()` дольше таймаута.

## Задача 4. Серверные эксперименты: GrowthBook Python SDK

**Зачем.** Когда вариант влияет на деньги или права (цены, пакеты, лимиты), сервер не
должен доверять варианту от клиента. Он вычисляет его сам, тем же алгоритмом: SDK
GrowthBook для JS и Python дают одинаковый результат для одинаковых `id`,
ключа эксперимента и `hashVersion 2`.

**Сделать** `backend/app/core/growthbook.py`:

- Пакет `growthbook` из PyPI. Зафиксировать версию; для async FastAPI — мультипользовательский
  клиент (`GrowthBookClient` + `UserContext`). Точное API сверить с установленной версией.
- `api_host = UMAMI_HOST`, `client_key = UMAMI_WEBSITE_ID`, кэш фич около 30 с
  (сервер отдаёт `Cache-Control: max-age=30`).
- Функция `get_feature_value(user_id, key, default, attributes=None)`; атрибуты
  `{ "id": str(user_id), ... }`.
- Колбэк экспозиции шлёт `$experiment_viewed` с `experiment_id`/`variation_id` через
  `umami.py` из задачи 3, тем же `id`. Событие `$experiment_viewed` добавить в белый
  список, только из этого колбэка.
- При недоступном сервере или отсутствии env — `default`, без исключений.
- Существующую логику `topup_experiment.py` (закрепление варианта в БД) не менять: это
  эксперимент PostHog. Для новых серверных экспериментов закреплять вариант не нужно:
  хеш детерминированный.

**Приёмка.** pytest:
- на зафиксированном JSON-ответе `/api/features` один и тот же `user_id` даёт тот же
  вариант, что и JS SDK (сравнить на 3–5 id с вариантами, полученными в тесте webapp);
- экспозиция уходит один раз на пользователя и ключ;
- `default` при ошибке сети.

## Задача 5. Статистика трёх идущих тестов — в Umami

Распределение остаётся как есть (у пользователей вариант не меняется). Umami только
получает экспозиции и считает результаты. Ключи и варианты в Umami должны быть ровно такими:

| Эксперимент (`experiment_id`) | Варианты (`variation_id`) | Кто назначает | Где закреплён |
|---|---|---|---|
| `free-credits-drip-v1` | `control`, `drip_15x4` | бэкенд, `assign_free_credits_drip` | `experiment_assignments` (`free_credits_drip_v1`) |
| `topup-packages-old-vs-new` | `control`, `new-packages` | PostHog → бэкенд закрепляет | `experiment_assignments` (`topup_packages_test_1`) |
| `intro-plan-price-test-1` | `control`, `price-299-150` | PostHog | нигде (только PostHog) |

**Сделать:**

1. Экспозиции с этого момента (через `umami.py`/`umamiTrack`, событие `$experiment_viewed`):
   - drip — на бэкенде сразу после успешного `assign(...)` в `assign_free_credits_drip`;
   - top-up — на бэкенде, когда каталог отдаётся пользователю с закреплённым вариантом
     (`assign_topup_experiment` вернул вариант);
   - intro price — в webapp там, где `readPricingAssignment()` вернул вариант и цена
     показана на экране.
   Повторные экспозиции допустимы: сервер берёт первую по человеку.
2. Разовый скрипт выгрузки истории `backend/scripts/backfill_umami_experiments.py`:
   - из `experiment_assignments` для drip и top-up — `$experiment_viewed` с
     `timestamp = assigned_at`, `id = user_id`;
   - для участников этих двух тестов — их `payment_completed` / `topup_payment_completed`
     (успешные платежи, `timestamp = coalesce(completed_at, created_at)`, `amount`, `currency`,
     `packet_id`) и `generation_completed` (`timestamp = created_at`), с первой даты назначения;
   - верхняя граница — момент включения зеркала задачи 3 (параметр `--until`), чтобы
     не задвоить события; ботов (`users.source = 'bot'`) пропустить;
   - отправка через `/api/send` с полем `timestamp` (unix-секунды) и тем же User-Agent,
     пачками с паузой; `--dry-run` печатает количество без отправки;
   - запускается один раз владельцем; повторный запуск задвоит данные — скрипт
     должен это явно предупреждать.
   - Для intro price истории нет (варианты не сохранялись) — только с момента подключения.

**Приёмка:** тесты на формирование экспозиций в трёх местах; тест скрипта на
маленькой фикстуре (правильные события, таймстемпы, граница `--until`, пропуск ботов,
`--dry-run` ничего не отправляет).

## Контракт с сервером (справка)

- `GET /api/features/{websiteId}` — публичный, CORS открыт, кэш 30 с. Формат GrowthBook:
  `features[flagKey] = { defaultValue, rules: [...] }`. Правило эксперимента:
  `key` = ключ эксперимента, `hashAttribute: "id"`, `hashVersion: 2`,
  `seed` = ключ эксперимента, `meta[].key` = ключ варианта.
- Завершённый эксперимент с победителем отдаёт значение победителя всем, без экспозиций.
- Экспозиция: событие `$experiment_viewed`, `event_data`: `experiment_id` (ключ
  эксперимента), `variation_id` (ключ варианта). Человек — `distinct_id` из `identify`
  (или `payload.id` на сервере). Тот, кто видел несколько вариантов, исключается.
- Метрики эксперимента настраиваются в UI форка: событие (`payment_completed`), страница,
  сумма числового поля (`amount`), воронка из шагов.

## Сквозная проверка (вместе с владельцем)

1. Владелец заводит в UI pulse-analytics флаг и эксперимент на 2 варианта, запускает его.
2. `curl {UMAMI_HOST}/api/features/{websiteId}` показывает правило эксперимента.
3. В webapp (dev, Telegram или браузер) войти двумя тестовыми аккаунтами. Каждый видит
   свой вариант, стабильный между перезагрузками.
4. В pulse-analytics → «События» видны `$experiment_viewed`, pageview после
   `identify` (сессии не анонимные) и серверный `payment_completed` с тем же id.
5. «Записи сессий» — есть записи этих визитов. Карточка эксперимента считает
   участников по вариантам, кнопка «Записи» у варианта открывает их.

## Порядок работы

- Отдельная ветка от основной. TDD: тест (RED) → код (GREEN) → коммит на каждую задачу.
- Задачи 1 → 2 → 3 → 4: от 1 зависит качество данных для 2, от 3 зависит задача 4.
- В конце — короткий отчёт: что сделано, команды тестов и их вывод, что проверено вручную,
  что осталось (например, таргетинг по атрибутам на стороне форка).
