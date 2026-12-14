# Enal (`com.enal.music`) — v0.1.1 (Core & Playback)

**Enal** — кроссплатформенный музыкальный плеер с модульной архитектурой провайдеров, плагинов и отдельными слоями интерфейса для ПК и будущей мобильной версии. Работает полностью бесплатно (`0₽`, без API-ключей Spotify): метаданные, чарты, жанры и рекомендации строятся на **Deezer API**, обложки высокого разрешения (до **3K–4K**) подгружаются из Deezer CDN (`1800px`) и **Apple iTunes Search API**, а чистый аудиопоток извлекается движком **yt-dlp** с каскадным фолбэком **YouTube Music → SoundCloud**.

---

## Архитектура проекта

```text
Enal/
├── electron/                    # Desktop-оболочка (Windows/PC)
│   ├── main.ts                  # Окно, IPC-мост (без CORS), глобальные медиа-клавиши, shell.openExternal
│   ├── preload.ts               # Типизированный contextBridge -> window.enalNative
│   ├── net-fetch.ts             # Обёртка electron.net.fetch (системный прокси + unwrap error.cause)
│   ├── proxy-manager.ts         # Настройки прокси (system / direct / custom) + cookies + звук
│   ├── ytdlp-engine.ts          # Автозагрузка yt-dlp, поиск чистого аудио (Opus/AAC), LRU-кэш 500 МБ
│   └── stream-proxy.ts          # 2-ступенчатый HTTP 206 прокси (стрим net.fetch -> дисковый кэш)
├── src/
│   ├── core/                    # Платформонезависимое ядро (ПК, Android и плагины)
│   │   ├── types.ts             # Track/Album с 3-уровневым artwork (thumb / hq / ultra), PlatformBridge
│   │   ├── providers.ts         # MetadataProvider, AudioStreamProvider, DspPlugin, IntegrationPlugin
│   │   ├── plugin-registry.ts   # Реестр PluginManifest + PluginRegistry
│   │   ├── stream-resolver.ts   # Водопад аудиопровайдеров + кэш в памяти и localStorage
│   │   ├── artwork-resolver.ts  # 1800px апгрейд Deezer CDN + ленивый 3K iTunes API для плеера
│   │   ├── recommendations.ts   # Профиль вкуса в localStorage + генератор миксов и похожих артистов
│   │   └── platform.ts          # Изоляция платформенного моста
│   ├── providers/               # Встроенные провайдеры и плагины
│   │   ├── deezer/              # DeezerMetadataProvider (поиск, чарты, жанры, похожие, радио)
│   │   ├── youtube-music/       # YouTubeMusicStreamProvider (приоритет 100, yt-dlp)
│   │   ├── soundcloud/          # SoundCloudStreamProvider (фолбэк, приоритет 50, yt-dlp)
│   │   ├── desktop-bridge.ts    # Реализация PlatformBridge для Electron / Web
│   │   └── bootstrap.ts         # Инициализация PluginRegistry, StreamResolver, Artwork, Recommendations
│   ├── config/
│   │   └── donations.ts         # Конфиг ссылок «Поддержать Enal» (Boosty, DonationAlerts, Tribute, ЮMoney)
│   └── ui/                      # Разделение UI под ПК и мобильные устройства
│       ├── context/             # Общие контексты (Player, Settings, Library, Navigation, Toast)
│       ├── shared/              # Атомарные компоненты (TrackRow, EnalLogo, Toasts, DonationsModal)
│       ├── desktop/             # Десктопная оболочка (DesktopLayout, Sidebar, TopBar, CinemaMode, views)
│       └── App.tsx              # Переключатель платформенного интерфейса (ПК / будущий src/ui/mobile)
└── scripts/                     # Сборка Electron (esbuild) и dev-оркестратор
```

---

## Стек и ключевые возможности v0.1.1

- **Frontend:** Vite + React 19 + TypeScript + Tailwind CSS v4 + `hls.js` + Lucide Icons
- **Desktop & Audio Engine:** Electron 45 (`net.fetch`) + `yt-dlp` (автоматическая загрузка из официального GitHub Releases при отсутствии в `PATH`, строго чистый аудиопоток `bestaudio[acodec^=opus]/bestaudio[ext=webm]/bestaudio[ext=m4a]/bestaudio`, двухступенчатый прокси с LRU-кэшем 500 МБ на диске).
- **Обложки и Cinema Mode:** 3 уровня (`thumb` 250–500px, `hq` 1800px Deezer CDN, `ultra` 3K Apple iTunes API) и полноэкранный режим «Сейчас играет».
- **Главная витрина и рекомендации:** приветствие по времени суток, быстрый доступ 2×3, персональные миксы («Микс дня», «Похоже на …», «Свежие открытия»), трендовые плейлисты, альбомы и похожие артисты.
- **Звук и сеть:** режимы прокси (`system` / `direct` / `custom`), `--cookies-from-browser`, пресеты Web Audio DSP (`Прямой тракт`, `Чёткий Hi-Fi`, `Бас`, `Вокал`), диагностика Deezer / YouTube / SoundCloud.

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

- **v0.1.1 — Audio Engine, 4K Artwork & UI Polish (текущий релиз):**
  - Движок `yt-dlp` с автозагрузкой, чистыми аудиокодеками (Opus/AAC) и 2-ступенчатым прокси с дисковым LRU-кэшем 500 МБ
  - Все сетевые запросы через `electron.net.fetch`, настройки прокси/cookies/DSP и диагностика
  - 3-уровневые обложки (до 3K), полноэкранный Cinema Mode, обновлённая Главная с персональными миксами и «Обзор»
  - Архитектурное разделение `src/ui/shared/` и `src/ui/desktop/`
- **v0.1.0 — Core & Playback (базовый релиз):**
  - Базовое ядро `src/core` (`PluginRegistry`, `StreamResolver`), клиент Electron, очереди, горячие клавиши и окно донатов
- **v0.2.0 — Library & Lyrics:**
  - Экспорт/импорт медиатеки, перестановка очереди перетаскиванием, синхронизированные тексты песен (`LyricsProvider`)
- **v0.3.0 — Mobile UI & Advanced DSP:**
  - Тач-интерфейс `src/ui/mobile/` поверх общего ядра и расширенный параметрический эквалайзер
- **v0.4.0 — Third-Party Plugins & Offline Mode:**
  - Загрузка внешних JS/JSON-плагинов и тем оформления, управляемое офлайн-хранилище треков
- **v0.5.0 – v0.9.0 — Android (Capacitor / Native Audio Bridge) & Sync:**
  - Реализация `PlatformBridge` для Android (`com.enal.music`), фоновое воспроизведение через ExoPlayer / Media3
- **v1.0.0 — Cross-Platform Stable:**
  - Стабильный кроссплатформенный релиз (Windows, Linux, macOS, Android)
