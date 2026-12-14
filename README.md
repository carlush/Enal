# Enal (`com.enal.music`) — v0.1.1 (Core & Playback)

**Enal** — кроссплатформенный музыкальный плеер с модульной архитектурой провайдеров и плагинов. Работает полностью бесплатно (`0₽`, без платных API-ключей Spotify): метаданные и обложки загружаются из публичного **Deezer API**, а аудиопотоки подбираются через каскад **YouTube Music (InnerTube) → SoundCloud Fallback** с локальным кэшированием и поддержкой системного/пользовательского прокси.

---

## Архитектура проекта

```text
Enal/
├── electron/                  # Desktop-оболочка (Windows/PC)
│   ├── main.ts                # Окно, IPC-мост (без CORS), глобальные медиа-клавиши, shell.openExternal
│   ├── preload.ts             # Типизированный contextBridge -> window.enalNative
│   ├── net-fetch.ts           # Обёртка над electron.net.fetch (системный прокси + unwrap error.cause)
│   ├── proxy-manager.ts       # Настройки прокси (system / direct / custom) через session.defaultSession
│   ├── stream-proxy.ts        # Локальный HTTP 206 Range-прокси поверх net.fetch для googlevideo.com
│   ├── ytm-extractor.ts       # Поиск и подбор аудиопотока YouTube Music (youtubei.js + electronFetch)
│   └── soundcloud-extractor.ts # Резервный экстрактор SoundCloud (auto client_id + HLS/progressive)
├── src/
│   ├── core/                  # Платформонезависимое ядро (готово под ПК, Android и плагины)
│   │   ├── types.ts           # Единые модели: Track, Album, Artist, Playlist, ResolvedStream, PlatformBridge
│   │   ├── providers.ts       # Интерфейсы MetadataProvider, AudioStreamProvider, DspPlugin
│   │   ├── plugin-registry.ts # Реестр плагинов PluginManifest + PluginRegistry
│   │   ├── stream-resolver.ts # Водопад аудиопровайдеров + кэш в памяти и localStorage
│   │   └── platform.ts        # Изоляция платформенного моста (Electron сейчас / Capacitor позже)
│   ├── providers/             # Реализации встроенных провайдеров
│   │   ├── deezer/            # DeezerMetadataProvider (поиск, чарты, альбомы, артисты, подборки)
│   │   ├── youtube-music/     # YouTubeMusicStreamProvider (приоритет 100)
│   │   ├── soundcloud/        # SoundCloudStreamProvider (фолбэк, приоритет 50)
│   │   ├── desktop-bridge.ts  # Адаптер PlatformBridge для Electron / Web
│   │   └── bootstrap.ts       # Инициализация PluginRegistry и StreamResolver
│   ├── config/
│   │   └── donations.ts       # Конфиг ссылок «Поддержать Enal» (Boosty, DonationAlerts, Tribute, ЮMoney)
│   └── ui/                    # Интерфейс в стиле Spotify (тёмная тема + акцент Enal)
│       ├── components/        # Sidebar, TopBar, PlayerBar, QueueDrawer, DonationsModal, TrackRow, Toasts
│       ├── context/           # PlayerContext (+ hls.js), LibraryContext, NavigationContext, ToastContext
│       └── views/             # Home, Search, Album, Artist, Playlist, Library, Plugins, Settings
└── scripts/                   # Сборка Electron (esbuild) и dev-оркестратор
```

---

## Стек

- **Frontend:** Vite + React 19 + TypeScript + Tailwind CSS v4 + Lucide Icons
- **Desktop:** Electron 45 + `electron-builder` (`appId: com.enal.music`)
- **Источники данных:**
  - `DeezerMetadataProvider` → `https://api.deezer.com` через Electron IPC (без CORS)
  - `YouTubeMusicStreamProvider` → YouTube Music InnerTube (`youtubei.js`) с ранжированием по названию, артисту, длительности и приоритетом `Official Audio / Topic`

---

## Быстрый старт и команды

```bash
# Установка зависимостей
npm install

# Одновременный запуск Vite + Electron в dev-режиме
npm run dev

# Проверка типов TypeScript (src + electron)
npm run typecheck

# Production-сборка фронтенда и Electron
npm run build

# Сборка Windows-релиза в папку release/
npm run pack:win
npm run dist:win
```

### Горячие клавиши

- `Пробел` — пауза / воспроизведение
- `←` / `→` — перемотка на 5 секунд назад / вперёд
- `M` — включение / отключение звука (Mute)
- `Ctrl + K` — фокус на строку поиска
- Системные мультимедиа-клавиши клавиатуры (`MediaPlayPause`, `MediaNextTrack`, `MediaPreviousTrack`, `MediaStop`) работают глобально на Windows.

---

## Настройка окна донатов («Поддержать Enal»)

Все ссылки вынесены в файл [src/config/donations.ts](src/config/donations.ts). Чтобы подставить свои ссылки на **Boosty**, **DonationAlerts**, **Telegram Tribute** или **ЮMoney**, достаточно отредактировать поля `url` и при необходимости переключить `enabled`. Все переходы открываются в системном браузере через `shell.openExternal`.

---

## Дорожная карта (Roadmap v0.1.0 – v1.0.0)

- **v0.1.1 — Hotfix (Сеть, Прокси и Фолбэк):**
  - Перевод всех сетевых запросов main-процесса на Chromium `electron.net.fetch` с поддержкой системного прокси Windows и развёртыванием `error.cause`
  - Раздел «Настройки» с выбором режима прокси (`system`, `direct`, `custom`) и проверкой подключения к YouTube Music
  - Запасной аудиопровайдер `SoundCloudStreamProvider` (HLS через `hls.js` и progressive MP3) в каскаде `StreamResolver`
- **v0.1.0 — Core & Playback (базовый релиз):**
  - Модульное ядро `src/core` (`PluginRegistry`, `MetadataProvider`, `AudioStreamProvider`, `StreamResolver`)
  - Связка Deezer API + YouTube Music InnerTube с кэшированием соответствий в памяти и `localStorage`
  - Десктопный клиент для Windows (Electron), чарты, живой поиск с дебаунсом, страницы альбомов и артистов, очередь, горячие клавиши, авто-перезапрос протухших потоков и модальное окно «Поддержать Enal»
- **v0.2.0 — Library & Lyrics:**
  - Экспорт/импорт локальной медиатеки, улучшенная работа с очередью (drag-and-drop перестановка), синхронизированные тексты песен (провайдер `LyricsProvider`)
- **v0.3.0 — DSP & Audio Effects:**
  - Реализация `DspPlugin` на базе Web Audio API: 10-полосный параметрический эквалайзер, нормализация громкости (ReplayGain / LUFS), crossfade между треками
- **v0.4.0 — Third-Party Plugins & Offline Cache:**
  - Загрузка внешних JS/JSON-плагинов и тем оформления, опциональное кэширование аудиотреков на диск для офлайн-прослушивания
- **v0.5.0 – v0.9.0 — Android (Capacitor / Native Audio Bridge) & Sync:**
  - Подключение реализации `PlatformBridge` для Android (`com.enal.music`), фоновое воспроизведение с ExoPlayer / Media3, компактный мобильный UI и P2P/облачная синхронизация медиатеки
- **v1.0.0 — Cross-Platform Stable:**
  - Стабильный кроссплатформенный релиз (Windows, Linux, macOS, Android) с единым магазином проверенных плагинов
