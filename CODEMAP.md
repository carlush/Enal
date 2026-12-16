# Enal — Карта кода (`CODEMAP.md`)

> Сгенерировано автоматически командой `npm run codemap`. Не редактируйте вручную.

## Общая статистика

- **Исходных файлов**: 57 | **Строк кода**: 14242 | **Слоёв**: 10 | **IPC-каналов**: 13 | **CSS-токенов (`:root`)**: 5
- **Слои**: `electron/`, `src/core/`, `src/providers/`, `src/config/`, `src/`, `src/ui/`, `src/ui/context/`, `src/ui/shared/`, `src/ui/desktop/`, `src/ui/utils/`

## Модули по слоям

### `electron/` (9 файл., 2964 строк)

| Файл | Строк | Описание | Экспорты |
| --- | ---: | --- | --- |
| `electron/hifi-api-stream.ts` | 448 | Провайдер пользовательского Hi-Fi API (инстанс задаётся пользователем в настройках, без захардкоженных доме... | `CustomHiFiStreamEngine`, `customHiFiEngine` |
| `electron/innertube-player.ts` | 1198 | Нативный 1-в-1 резолвер аудиопотоков YouTube Music через прямой InnerTube API. | `TrackMatchRecord`, `YtmSongCandidate`, `ANTI_STUDIO_KEYWORDS`, `InnerTubeStage1Result`, `InnerTubeResolveOutput`, `InnerTubeAudioPlayer`, `rankCandidates`, `extractTitleCore`, `isDurationMismatch`, `scoreStudioCandidate`, `normalizeText`, `stripParentheticals`, `tokenOverlap` |
| `electron/main.ts` | 300 | — | — |
| `electron/net-fetch.ts` | 183 | — | `formatNetworkError`, `electronFetch` |
| `electron/preload.ts` | 60 | — | `EnalNativeApi` |
| `electron/proxy-manager.ts` | 149 | — | `DEFAULT_APP_SETTINGS`, `loadAppSettings`, `validateAppSettings`, `saveAppSettings`, `applyAppSettings` |
| `electron/secret-store.ts` | 180 | Безопасное зашифрованное хранилище секретов (hifiApiToken) поверх Electron safeStorage (DPAPI). | `SecretStore`, `secretStore` |
| `electron/stream-proxy.ts` | 252 | Локальный HTTP-прокси аудиопотоков (127.0.0.1) с поддержкой Range-запросов (HTTP 206) | `StreamRegistrationPayload`, `LocalAudioStreamProxy` |
| `electron/stream-resolver.ts` | 194 | Основной Electron-резолвер аудиопотоков (YouTube Music Innertube 1-в-1 + Custom Hi-Fi API). | `ElectronStreamResolver` |

### `src/core/` (10 файл., 1771 строк)

| Файл | Строк | Описание | Экспорты |
| --- | ---: | --- | --- |
| `src/core/artwork-resolver.ts` | 192 | — | `normalizeYtmArtworkUrl`, `getTrackThumbUrl`, `getTrackHqUrl`, `getAlbumHqUrl`, `getArtistHqUrl`, `getPlaylistHqUrl`, `ArtworkResolver` |
| `src/core/discography.ts` | 197 | Нормализация, классификация (альбомы/синглы/сборники/концерты) и склейка Deluxe/Remaster дублей дискографии. | `AlbumCategory`, `MusicBrainzReleaseMeta`, `parseYearFromDate`, `normalizeAlbumGroupKey`, `classifyAlbumCategory`, `getEffectiveReleaseYear`, `sortAlbumsByReleaseYear`, `deduplicateAlbums` |
| `src/core/index.ts` | 9 | — | `* (./types)`, `* (./providers)`, `* (./plugin-registry)`, `* (./stream-resolver)`, `* (./platform)`, `* (./artwork-resolver)`, `* (./recommendations)`, `* (./search-ranking)`, `* (./discography)` |
| `src/core/platform.ts` | 14 | — | `setPlatformBridge`, `getPlatformBridge` |
| `src/core/plugin-registry.ts` | 133 | — | `PluginStatus`, `RegisteredPluginKind`, `RegisteredPlugin`, `PluginRegistry` |
| `src/core/providers.ts` | 84 | — | `PluginCapability`, `PluginTargetPlatform`, `PluginManifest`, `StreamResolveOptions`, `MetadataProvider`, `AudioStreamProvider`, `DspPlugin`, `IntegrationPlugin` |
| `src/core/recommendations.ts` | 428 | — | `HomeFeedData`, `RecommendationEngine` |
| `src/core/search-ranking.ts` | 191 | Ранжирование результатов поиска и выбор карточки «Лучший результат» (Top Result). | `TopResult`, `normalizeSearchText`, `rankArtistsByPopularity`, `computeTopResult` |
| `src/core/stream-resolver.ts` | 234 | — | `StreamCacheStats`, `StreamResolver` |
| `src/core/types.ts` | 289 | — | `ArtistRef`, `ArtworkSet`, `Track`, `Album`, `Artist`, `Genre`, `Playlist`, `SearchResults`, `ChartData`, `ResolvedStream`, `RepeatMode`, `PlaybackStatus`, `MediaKeyAction`, `ToastItem`, `HttpRequestOptions`, `HttpResponse`, `ProxyMode`, `AudioQualityMode`, `DspPresetId`, `SecretKeyName`, `SecretStatus`, `HiFiConnectionTestReport`, `ProxySettings`, `AppSettings`, `StreamResolveRequest`, `StreamResolveResponse`, `ServiceCheckResult`, `DiagnosticsReport`, `PlatformBridge` |

### `src/providers/` (8 файл., 3040 строк)

| Файл | Строк | Описание | Экспорты |
| --- | ---: | --- | --- |
| `src/providers/bootstrap.ts` | 114 | — | `HiFiRuntimeCapabilities`, `EnalRuntime`, `getEnalRuntime` |
| `src/providers/desktop-bridge.ts` | 103 | — | `createDesktopOrWebBridge` |
| `src/providers/hifi/CustomHiFiStreamProvider.ts` | 91 | Провайдер пользовательского Hi-Fi API (инстанс задаётся в настройках, поиск по ISRC и названию). | `CUSTOM_HIFI_MANIFEST`, `CustomHiFiConfigState`, `CustomHiFiStreamProvider` |
| `src/providers/musicbrainz/MusicBrainzEnricher.ts` | 291 | Фоновый обогатитель дискографии через MusicBrainz WS2 API. | `MusicBrainzEnricher` |
| `src/providers/youtube-music/types.ts` | 291 | Типы ответов YouTube Music Innertube (WEB_REMIX) для парсинга каталога 1-в-1. | `YtmThumbnail`, `YtmThumbnailContainer`, `YtmBrowseEndpoint`, `YtmWatchEndpoint`, `YtmWatchPlaylistEndpoint`, `YtmNavigationEndpoint`, `YtmRun`, `YtmText`, `YtmBadge`, `YtmResponsiveListItemRenderer`, `YtmTwoRowItemRenderer`, `YtmNavigationButtonRenderer`, `YtmPlaylistPanelVideoRenderer`, `YtmSectionContentItem`, `YtmHeaderRenderer`, `YtmBrowseResponse`, `YtmSearchResponse`, `YtmNextResponse` |
| `src/providers/youtube-music/YouTubeMusicMetadataProvider.ts` | 582 | — | `YTM_CATALOG_MANIFEST`, `YouTubeMusicMetadataProvider` |
| `src/providers/youtube-music/YouTubeMusicStreamProvider.ts` | 108 | Прямой 1-в-1 аудиопровайдер YouTube Music через нативный Electron Innertube API (Opus / AAC). | `YOUTUBE_MUSIC_MANIFEST`, `resolveTrackVideoId`, `YouTubeMusicStreamProvider` |
| `src/providers/youtube-music/ytm-parser.ts` | 1460 | Чистый парсер и нормализатор сущностей каталога YouTube Music Innertube (WEB_REMIX). | `YTM_ID_PREFIX`, `isValidVideoId`, `stripYtmPrefix`, `formatYtmId`, `runsToText`, `parseDurationText`, `parseHumanDurationPhrase`, `parseAudienceCount`, `extractThumbnailArray`, `buildNormalizedArtwork`, `isAnomalousTrack`, `TrackParseFallback`, `parseTrackListItem`, `parseArtistListItem`, `parseAlbumListItem`, `parsePlaylistListItem`, `ParsedTwoRowResult`, `parseTwoRowItem`, `parseSearchShelfItems`, `parseAlbumBrowseResponse`, `parsePlaylistBrowseResponse`, `ParsedArtistPage`, `parseArtistBrowseResponse`, `parseDiscographyBrowseResponse`, `parseNextRadioResponse`, `parseGenresResponse`, `parseGenrePlaylistsResponse`, `extractBrowseShelves` |

### `src/config/` (1 файл., 71 строк)

| Файл | Строк | Описание | Экспорты |
| --- | ---: | --- | --- |
| `src/config/donations.ts` | 71 | Конфигурация ссылок для поддержки проекта Enal («Поддержать Enal»). | `DonationPlatformLink`, `DonationConfig`, `DONATION_CONFIG` |

### `src/` (2 файл., 118 строк)

| Файл | Строк | Описание | Экспорты |
| --- | ---: | --- | --- |
| `src/index.css` | 104 | — | — |
| `src/main.tsx` | 14 | — | — |

### `src/ui/` (1 файл., 38 строк)

| Файл | Строк | Описание | Экспорты |
| --- | ---: | --- | --- |
| `src/ui/App.tsx` | 38 | — | `App` |

### `src/ui/context/` (5 файл., 1427 строк)

| Файл | Строк | Описание | Экспорты |
| --- | ---: | --- | --- |
| `src/ui/context/LibraryContext.tsx` | 172 | — | `LibraryProvider`, `useLibrary` |
| `src/ui/context/NavigationContext.tsx` | 94 | — | `AppRoute`, `NavigationProvider`, `useNavigation` |
| `src/ui/context/PlayerContext.tsx` | 924 | — | `PlayerProvider`, `usePlayer` |
| `src/ui/context/SettingsContext.tsx` | 186 | — | `SettingsProvider`, `useSettings` |
| `src/ui/context/ToastContext.tsx` | 51 | — | `ToastProvider`, `useToast` |

### `src/ui/shared/` (5 файл., 523 строк)

| Файл | Строк | Описание | Экспорты |
| --- | ---: | --- | --- |
| `src/ui/shared/ArtworkImage.tsx` | 26 | — | `ArtworkImage` |
| `src/ui/shared/DonationsModal.tsx` | 147 | — | `DonationsModal` |
| `src/ui/shared/EnalLogo.tsx` | 22 | — | `EnalLogo` |
| `src/ui/shared/ToastContainer.tsx` | 53 | — | `ToastContainer` |
| `src/ui/shared/TrackRow.tsx` | 275 | — | `TrackRow` |

### `src/ui/desktop/` (15 файл., 4244 строк)

| Файл | Строк | Описание | Экспорты |
| --- | ---: | --- | --- |
| `src/ui/desktop/CinemaModeOverlay.tsx` | 258 | — | `CinemaModeOverlay` |
| `src/ui/desktop/DesktopLayout.tsx` | 74 | — | `DesktopLayout` |
| `src/ui/desktop/PlayerBar.tsx` | 371 | — | `PlayerBar` |
| `src/ui/desktop/QueueDrawer.tsx` | 223 | — | `QueueDrawer` |
| `src/ui/desktop/Sidebar.tsx` | 225 | — | `Sidebar` |
| `src/ui/desktop/TopBar.tsx` | 121 | — | `TopBar` |
| `src/ui/desktop/views/AlbumView.tsx` | 252 | — | `AlbumView` |
| `src/ui/desktop/views/ArtistView.tsx` | 312 | — | `ArtistView` |
| `src/ui/desktop/views/BrowseView.tsx` | 225 | — | `BrowseView` |
| `src/ui/desktop/views/HomeView.tsx` | 563 | — | `HomeView` |
| `src/ui/desktop/views/LibraryView.tsx` | 175 | — | `LibraryView` |
| `src/ui/desktop/views/PlaylistView.tsx` | 209 | — | `PlaylistView` |
| `src/ui/desktop/views/PluginsView.tsx` | 268 | — | `PluginsView` |
| `src/ui/desktop/views/SearchView.tsx` | 409 | — | `SearchView` |
| `src/ui/desktop/views/SettingsView.tsx` | 559 | — | `SettingsView` |

### `src/ui/utils/` (1 файл., 46 строк)

| Файл | Строк | Описание | Экспорты |
| --- | ---: | --- | --- |
| `src/ui/utils/format.ts` | 46 | — | `formatTime`, `formatFans`, `formatTotalDuration`, `formatSampleRate`, `formatBytes` |

## IPC-контракт (`electron/main.ts` ↔ `electron/preload.ts`)

| Канал | Main (`electron`) | Renderer / Preload |
| --- | --- | --- |
| `enal:app-version` | `ipcMain.handle` (electron/main.ts) | `ipcRenderer.invoke` (electron/preload.ts) |
| `enal:audio-cache-clear` | `ipcMain.handle` (electron/main.ts) | `ipcRenderer.invoke` (electron/preload.ts) |
| `enal:get-settings` | `ipcMain.handle` (electron/main.ts) | `ipcRenderer.invoke` (electron/preload.ts) |
| `enal:http-request` | `ipcMain.handle` (electron/main.ts) | `ipcRenderer.invoke` (electron/preload.ts) |
| `enal:media-key` | `webContents.send` (electron/main.ts) | `ipcRenderer.on` (electron/preload.ts) |
| `enal:open-external` | `ipcMain.handle` (electron/main.ts) | `ipcRenderer.invoke` (electron/preload.ts) |
| `enal:run-diagnostics` | `ipcMain.handle` (electron/main.ts) | `ipcRenderer.invoke` (electron/preload.ts) |
| `enal:save-settings` | `ipcMain.handle` (electron/main.ts) | `ipcRenderer.invoke` (electron/preload.ts) |
| `enal:secret-clear` | `ipcMain.handle` (electron/main.ts) | `ipcRenderer.invoke` (electron/preload.ts) |
| `enal:secret-set` | `ipcMain.handle` (electron/main.ts) | `ipcRenderer.invoke` (electron/preload.ts) |
| `enal:secrets-status` | `ipcMain.handle` (electron/main.ts) | `ipcRenderer.invoke` (electron/preload.ts) |
| `enal:stream-resolve` | `ipcMain.handle` (electron/main.ts) | `ipcRenderer.invoke` (electron/preload.ts) |
| `enal:test-hifi` | `ipcMain.handle` (electron/main.ts) | `ipcRenderer.invoke` (electron/preload.ts) |

## CSS-переменные (`:root` токены)

| Токен | Значение | Файл |
| --- | --- | --- |
| `--enal-bg` | `#09090d` | `src/index.css` |
| `--enal-surface` | `#111118` | `src/index.css` |
| `--enal-card` | `#171722` | `src/index.css` |
| `--enal-accent` | `#10e8a0` | `src/index.css` |
| `--enal-accent-2` | `#06b6d4` | `src/index.css` |
