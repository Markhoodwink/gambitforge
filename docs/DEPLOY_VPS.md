# Деплой GambitForge на Ubuntu 24.04 VPS (`/chess/`)

Руководство по развёртыванию приложения в продакшене за Nginx на подпути `/chess/` и внутреннем порту `3003` (порты `3001` и `3002` заняты другими проектами).

## 1. Переменные окружения

| Переменная | По умолчанию | Описание |
| --- | --- | --- |
| `PORT` | `3003` | Внутренний HTTP-порт Express-сервера |
| `HOST` | `127.0.0.1` | Интерфейс привязки (слушает только localhost за Nginx) |
| `MAX_USERS` | `15` | Лимит регистраций аккаунтов на сервере |
| `DATA_PATH` | `./server/data/db.json` | Путь к атомарному JSON-хранилищу пользователей и прогресса |

Пример `.env` (или передачи через PM2):
```env
PORT=3003
HOST=127.0.0.1
MAX_USERS=15
DATA_PATH=/var/www/gambitforge/server/data/db.json
```

> Каталог `server/data/` и `.env` добавлены в `.gitignore`, чтобы `git pull` никогда не перезаписывал базу пользователей.

## 2. Сборка и запуск через PM2

```bash
npm ci
npm run build
PORT=3003 HOST=127.0.0.1 MAX_USERS=15 pm2 start dist-server/index.js --name gambitforge
pm2 save
```

Проверка работы сервера:
```bash
curl http://127.0.0.1:3003/api/health
# {"ok":true,"usersCount":0}
```

## 3. Конфигурация Nginx (подпуть `/chess/`)

Фронтенд собран с `base: './'`, все запросы к API идут по относительному пути `./api/...`, а Stockfish Worker грузится из `./stockfish/stockfish-19-lite-single.js`. Поэтому Nginx может просто проксировать `/chess/` на `http://127.0.0.1:3003/`:

```nginx
location = /chess {
    return 301 /chess/;
}

location /chess/ {
    proxy_pass http://127.0.0.1:3003/;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

После обновления конфига:
```bash
sudo nginx -t && sudo systemctl reload nginx
```
