---
name: enal-smoke-test
description: >-
  Живой smoke-тест собранного Electron-приложения Enal (версия в Sidebar, Главная, Поиск, резолв трека и ошибки консоли).
  Используй этот скилл для любой живой проверки UI и аудиопайплайна вместо создания временных скриптов в корне.
---

# Enal Live Smoke Test

**Правило:** всегда запускай готовый скрипт из этого скилла. Запрещено создавать, редактировать и затем удалять одноразовые файлы вроде `verify_*.mjs`, `probe_*.mjs` или `test_*.mjs` в корне репозитория.

## Предварительные условия

1. Приложение должно быть собрано (`dist/` и `dist-electron/`). Если менялись исходники — сначала выполни `npm run build`.
2. На Linux без графического дисплея (`DISPLAY` / `WAYLAND_DISPLAY`) запускай через `xvfb-run -a`. В headless-окружении без дисплея и `xvfb-run` не жди GUI-окно — ограничься `npm run verify` и `node --check`.

## Запуск

Базовый прогон (проверяет запуск Electron, отсутствие `console`/`pageerror`, совпадение версии с `package.json`, Главную, Поиск и резолв трека):

```bash
node .agents/skills/enal-smoke-test/scripts/smoke-electron.mjs
```

С проверкой конкретного трека и кастомным таймаутом:

```bash
node .agents/skills/enal-smoke-test/scripts/smoke-electron.mjs --artist "Gorillaz" --title "Feel Good Inc." --timeout 60000
```

## Параметры CLI

- `--artist <name>` — артист тестового трека (по умолчанию `"Daft Punk"`).
- `--title <name>` — название тестового трека (по умолчанию `"Get Lucky"`).
- `--search <query>` — запрос для проверки базового поиска (по умолчанию совпадает с `--artist`).
- `--timeout <ms>` — общий жёсткий таймаут запуска и проверок в мс (по умолчанию `60000`).

## Результат

Скрипт выводит в `stdout` компактный JSON-отчёт (`ok`, `version`, `home`, `search`, `resolve`, `errors`, `durationMs`) и гарантированно завершает дочерний процесс Electron по завершении или таймауту. Код выхода `0` означает успех без ошибок консоли и страницы.
