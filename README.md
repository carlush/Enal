# Enal (`com.enal.music`) — v0.2.0 (1-to-1 YouTube Music & Open-Source Architecture)

**Enal** — быстрый кроссплатформенный open-source музыкальный плеер без подписок, проприетарных ограничений и DRM-обхода. Каталог (Главная, Поиск, артисты, альбомы, жанры, радио) и воспроизведение работают **1-в-1 через YouTube Music Innertube (`WEB_REMIX` + прямой `/player` по точному `videoId`)** поверх `electron.net.fetch`, обложки высокого разрешения подгружаются с нормализацией `500px / 1200px` и ленивым 3K-апгрейдом из **Apple iTunes Search API** в Cinema Mode, а пользовательский `Custom Hi-Fi API` подключается в настройках как чистый опциональный провайдер без зашитых доменов и ключей.

---

## Архитектура проекта

```text
Enal/
├── electron/                    # Desktop-оболочка (Windows/PC)
│   ├── main.ts                  # Окно, IPC-мост (без CORS), глобальные медиа-клавиши, shell.openExternal
│   ├── preload.ts               # Типизированный contextBridge -> window.enalNative
│   ├── net-fetch.ts             # Обёртка electron.net.fetch (системный прокси + unwrap error.cause)
│   ├── proxy-manager.ts         # Настройки прокси (system / direct / custom), качества и DSP
│   ├── secret-store.ts          # Шифрованное хранилище секретов (hifiApiToken) через safeStorage (DPAPI)
│   ├── innertube-player.ts      # Прямой 1-в-1 резолвер YouTube Music Innertube /player по videoId
│   ├── hifi-api-stream.ts       # Чистый провайдер пользовательского Custom Hi-Fi API (BTS / прямой поток)
│   ├── stream-resolver.ts       # Единый Electron-резолвер потоков (Innertube 1:1 + Custom Hi-Fi + диагностика)
│   └── stream-proxy.ts          # Локальный HTTP 206 Range-прокси аудиопотоков поверх electron.net.fetch
├── src/
│   ├── core/                    # Платформонезависимое ядро (ПК, Android и плагины)
│   │   ├── types.ts             # Track (с videoId и canonicalId), Album, Artist, PlatformBridge
│   │   ├── providers.ts         # MetadataProvider, AudioStreamProvider, DspPlugin, IntegrationPlugin
│   │   ├── plugin-registry.ts   # Реестр PluginManifest + PluginRegistry
│   │   ├── stream-resolver.ts   # Водопад аудиопровайдеров + кэш в памяти и localStorage
│   │   ├── artwork-resolver.ts  # Нормализация YTM обложек (500px/1200px) + ленивый 3K iTunes API для плеера
│   │   ├── discography.ts       # Классификация релизов и склейка изданий дискографии
│   │   ├── search-ranking.ts    # Ранжирование и выбор карточки «Лучший результат» (Top Result)
│   │   ├── recommendations.ts   # Профиль вкуса в localStorage + кэш Главной + генератор миксов
│   │   └── platform.ts          # Изоляция платформенного моста
│   ├── providers/               # Встроенные провайдеры и плагины
│   │   ├── youtube-music/       # YouTubeMusicMetadataProvider (WEB_REMIX) + YouTubeMusicStreamProvider (1:1)
│   │   ├── hifi/                # CustomHiFiStreamProvider (пользовательский Hi-Fi API)
│   │   ├── musicbrainz/         # MusicBrainzEnricher (оригинальные годы и типы релизов)
│   │   ├── desktop-bridge.ts    # Реализация PlatformBridge для Electron / Web
│   │   └── bootstrap.ts         # Инициализация PluginRegistry, StreamResolver, Artwork, Recommendations
│   ├── config/
│   │   └── donations.ts         # Конфиг ссылок «Поддержать Enal» (Boosty, DonationAlerts, Tribute, ЮMoney)
│   └── ui/                      # Разделение UI под ПК и мобильные устройства
│       ├── context/             # Общие контексты (Player, Settings, Library, Navigation, Toast)
│       ├── shared/              # Атомарные компоненты (TrackRow, EnalLogo, Toasts, DonationsModal)
│       ├── desktop/             # Десктопная оболочка (DesktopLayout, Sidebar, TopBar, CinemaMode, views)
│       └── App.tsx              # Переключатель платформенного интерфейса (ПК / будущий src/ui/mobile)
└── scripts/                     # Сборка Electron (esbuild), генератор CODEMAP.md и модульные проверки
```

---

## Стек и ключевые возможности v0.2.0

- **Frontend:** Vite + React 19 + TypeScript + Tailwind CSS v4 + `hls.js` + Lucide Icons
- **Пайплайн 1-в-1 YouTube Music:** Единый каталог `YouTubeMusicMetadataProvider` (`WEB_REMIX`) возвращает нативные объекты с точным `videoId` и `browseId`. При воспроизведении `ElectronStreamResolver` отправляет `videoId` напрямую в Innertube `/player` без текстового поиска, угадывания и внешних бинарников (`yt-dlp`).
- **Обложки и Cinema Mode:** Нормализация Google/YTM CDN (`=w500-h500` по умолчанию вместо размытых `w60-h60`), 1200px обложки в шапках и ленивый 3K-апгрейд через Apple iTunes Search API в полноэкранном режиме «Сейчас играет».
- **Главная витрина и дискография:** Кэширование Главной, персональные миксы и радио артиста (`/next`), фильтрация аномальной длительности/битых треков, склейка Deluxe/Remaster изданий и обогащение дат через MusicBrainz.
- **Чистый Open Source и Custom Hi-Fi API:** Полное отсутствие DRM-обхода, зашитых ключей и внешних бинарников; опциональный пользовательский Hi-Fi инстанс с токеном в `electron.safeStorage` (DPAPI) и сеть строго через `electron.net.fetch`.

---

## Быстрый старт и команды

```bash
# Установка зависимостей
npm install

# Одновременный запуск Vite + Electron в dev-режиме
npm run dev

# Проверка типов TypeScript (src + electron)
npm run typecheck

# Модульная проверка архитектуры, изоляции слоёв, CODEMAP и selftests
npm run verify

# Production-сборка фронтенда и Electron
npm run build

# Сборка Windows-релиза в папку release/
npm run pack:win
npm run dist:win
```

### Горячие клавиши

- `Пробел` — пауза / воспроизведение (отключается в полях ввода и модалках)
- `←` / `→` — перемотка на 5 секунд назад / вперёд
- `M` — включение / отключение звука (Mute)
- `Ctrl + K` — фокус на строку поиска
- `Esc` — выход из полноэкранного режима «Сейчас играет» (Cinema Mode)
- Системные мультимедиа-клавиши клавиатуры (`MediaPlayPause`, `MediaNextTrack`, `MediaPreviousTrack`, `MediaStop`) работают глобально на Windows.

---

## Настройка окна донатов («Поддержать Enal»)

Все ссылки вынесены в файл [src/config/donations.ts](src/config/donations.ts). Чтобы подставить свои ссылки на **Boosty**, **DonationAlerts**, **Telegram Tribute** или **ЮMoney**, достаточно отредактировать поля `url` и при необходимости переключить `enabled`. Все переходы открываются в системном браузере через `shell.openExternal`.

---

## Дорожная карта (Roadmap v0.1.0 – v1.0.0)

- **v0.2.0 — 1-to-1 YouTube Music Pipeline & Open-Source Cleanup (текущий релиз):**
  - Полная замена каталога на нативный `YouTubeMusicMetadataProvider` (`WEB_REMIX`) с точными `videoId` и `browseId`
  - Прямой 1-в-1 резолв аудиопотока через Innertube `/player` без текстового угадывания и без `yt-dlp`
  - Юридическая зачистка репозитория (удалены DRM-декрипт, закрытые сервисы и сторонние бинарники), сохранён чистый `Custom Hi-Fi API`
  - Нормализованные YTM-обложки (`500px / 1200px`), кэширование Главной и фильтрация аномальной длительности
- **v0.1.5 — Stability, Artwork & Discography:**
  - Кэширование Главной, быстрые 500px обложки, ленивый 3K Cinema Mode, MusicBrainz-даты и склейка изданий
- **v0.1.0 – v0.1.4 — Core, Playback & Modular Verification:**
  - Базовое ядро `src/core` (`PluginRegistry`, `StreamResolver`), Electron-оболочка, очереди и модульный раннер `npm run verify`
- **v0.3.0 — Mobile UI, Library Export & Lyrics:**
  - Тач-интерфейс `src/ui/mobile/` поверх общего ядра, экспорт/импорт медиатеки, drag-and-drop очереди и синхронизированные тексты (`LyricsProvider`)
- **v0.4.0 — Third-Party Plugins & Offline Mode:**
  - Загрузка внешних JS/JSON-плагинов и тем оформления, управляемое офлайн-хранилище треков
- **v0.5.0 – v0.9.0 — Android (Capacitor / Native Audio Bridge) & Sync:**
  - Реализация `PlatformBridge` для Android (`com.enal.music`), фоновое воспроизведение через ExoPlayer / Media3
- **v1.0.0 — Cross-Platform Stable:**
  - Стабильный кроссплатформенный релиз (Windows, Linux, macOS, Android)
