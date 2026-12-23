# Развёртывание

Docker Compose поднимает три сервиса: `umami` (приложение, собирается из этого репозитория),
`stats` (расчёт экспериментов) и `db` (PostgreSQL 15). Наружу открыт только порт приложения.

## Требования

- Docker Engine 25+ и Docker Compose v2.
- Сервер от 2 ГБ RAM. Сборка образа требует больше памяти, чем работа: на 2 ГБ добавьте
  swap (2-4 ГБ) или соберите образ на другой машине.

## Переменные `.env`

| Переменная | Обязательна | Назначение |
| --- | --- | --- |
| `APP_SECRET` | да | Подпись токенов. Смена разлогинивает всех. |
| `POSTGRES_PASSWORD` | да | Пароль базы. Только hex или буквы и цифры: он подставляется в `DATABASE_URL`. |
| `TWO_FACTOR_ENCRYPTION_KEY` | да | 64 hex-символа, шифрует секреты 2FA. После смены 2FA придётся настраивать заново. |
| `REPLAY_RETENTION_DAYS` | нет, `14` | Сколько дней хранить записи сессий и данные тепловых карт. `0` — хранить всё. |
| `DISABLE_SESSION_REPLAY` | нет | `1` — выключить запись сессий и тепловые карты. |
| `NEXT_PUBLIC_CURRENCY_SYMBOL` | нет | Знак валюты в интерфейсе. Встраивается при сборке, после изменения нужна пересборка. |
| `APP_PORT` | нет, `3000` | Порт на хосте. |
| `BASE_PATH` | нет | Префикс пути. После изменения нужна пересборка. |
| `CLIENT_IP_HEADER` | нет | Заголовок с IP клиента от обратного прокси. |
| `IGNORE_IP` | нет | IP-адреса, которые не учитывать. |
| `BUILD_MAX_OLD_SPACE_SIZE` | нет, `2048` | Лимит памяти Node при сборке, МБ. |

Телеметрия и проверка обновлений в compose выключены.

Старые записи удаляются порциями: первый раз через несколько минут после старта, затем
каждые 6 часов. Записи, сохранённые пользователем, не удаляются. Место на диске PostgreSQL
после удаления переиспользует, но файлы сами не уменьшаются.

## Первый запуск

```bash
cp .env.example .env
# заполните три обязательных значения: openssl rand -hex 32
docker compose up -d --build
docker compose logs -f umami
```

Миграции применяются при старте. Вход: `admin` / `umami` — **сразу смените пароль**.
HTTPS настраивается на обратном прокси перед приложением.

### Существующая установка

Том `umami-db-data` и пользователь/база `umami` сохранены, данные остаются на месте.
`POSTGRES_PASSWORD` действует только при создании тома: изменение в `.env` не меняет пароль
в базе. Если раньше использовался пароль по умолчанию, смените его до запуска приложения:

```bash
docker compose up -d db
docker compose exec db psql -U umami -d umami -c '\password umami'
```

Введите тот же пароль, что записан в `.env`.

## Обновление

Сначала сделайте резервную копию.

```bash
git pull
docker compose up -d --build
docker image prune -f
```

## Резервная копия и восстановление

Копия (дамп базы из тома `umami-db-data`):

```bash
docker compose exec -T db pg_dump -U umami -d umami -Fc > umami-$(date +%F).dump
```

Восстановление **заменяет текущие данные**:

```bash
docker compose stop umami
docker compose exec -T db dropdb -U umami umami
docker compose exec -T db createdb -U umami umami
docker compose exec -T db pg_restore -U umami -d umami --exit-on-error < umami-ГГГГ-ММ-ДД.dump
docker compose start umami
```

Храните копии вне сервера, отдельно сохраните `.env`. Дамп содержит данные посетителей и,
если настроен `postgres_fdw`, пароль подключения к базе приложения.

## Подключение базы приложения (`postgres_fdw`)

Сводка, «Деньги», «Люди» и «Генерации» читают базу PIKME через внешние таблицы в схеме `pikme` этой базы.

1. На стороне PIKME подготовьте представления `analytics` и роль только для чтения:
   [PIKME_ANALYTICS_DB_TZ.md](PIKME_ANALYTICS_DB_TZ.md).
2. На стороне аналитики следуйте `ANALYTICS_FDW_SETUP.md` из репозитория PIKME: подключение
   к схеме `analytics` и импорт её таблиц в схему `pikme`. Консоль базы:

   ```bash
   docker compose exec db psql -U umami -d umami
   ```

Пароль роли не кладите в репозиторий. Разрешите подключение к базе PIKME только с адреса
сервера аналитики и используйте TLS.

## Проверка состояния

```bash
docker compose ps                                  # все сервисы healthy
curl -fsS http://localhost:3000/api/heartbeat      # с BASE_PATH: добавьте префикс
docker compose logs --tail=100 umami stats db
docker stats --no-stream                           # память
docker compose exec db psql -U umami -d umami -c "select pg_size_pretty(pg_database_size('umami'))"
```
