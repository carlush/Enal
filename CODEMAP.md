# Enal — Карта кода (`CODEMAP.md`)

> Сгенерировано автоматически командой `npm run codemap`. Не редактируйте вручную.

## Общая статистика

- **Исходных файлов**: 60 | **Строк кода**: 14721 | **Слоёв**: 10 | **IPC-каналов**: 16 | **CSS-токенов (`:root`)**: 5
- **Слои**: `electron/`, `src/core/`, `src/providers/`, `src/config/`, `src/`, `src/ui/`, `src/ui/context/`, `src/ui/shared/`, `src/ui/desktop/`, `src/ui/utils/`

## Модули по слоям

### `electron/` (11 файл., 4913 строк)

| Файл | Строк | Описание | Экспорты |
| --- | ---: | --- | --- |
| `electron/blowfish.ts` | 373 | Компактная pure-TypeScript реализация Blowfish-CBC и потокового дешифрования чанков Deezer. | `DEEZER_CHUNK_SIZE`, `DEEZER_STRIPE_INTERVAL`, `DEEZER_BF_IV`, `BlowfishState`, `createBlowfishState`, `encryptBlowfishCbcWithState`, `decryptBlowfishCbcWithState`, `encryptBlowfishCbc`, `decryptBlowfishCbc`, `computeDeezerBlowfishKey`, `decryptDeezerChunk` |
| `electron/deezer-stream.ts` | 433 | Deezer Hi-Fi аудиодвижок (FLAC / MP3 320 / MP3 128) по точному Deezer trackId. | `DeezerHiFiStreamEngine`, `deezerHiFiEngine` |
| `electron/hifi-api-stream.ts` | 480 | Провайдер пользовательского Hi-Fi API (инстанс задаётся пользователем в настройках, без захардкоженных доме... | `CustomHiFiStreamEngine`, `customHiFiEngine` |
| `electron/innertube-player.ts` | 1081 | Быстрый 2-этапный резолвер студийного аудио через прямой YouTube / YouTube Music InnerTube API. | `TrackMatchRecord`, `YtmSongCandidate`, `ANTI_STUDIO_KEYWORDS`, `InnerTubeStage1Result`, `InnerTubeResolveOutput`, `InnerTubeAudioPlayer`, `rankCandidates`, `extractTitleCore`, `isDurationMismatch`, `scoreStudioCandidate`, `normalizeText`, `stripParentheticals`, `tokenOverlap` |
| `electron/main.ts` | 328 | — | — |
| `electron/net-fetch.ts` | 183 | — | `formatNetworkError`, `electronFetch` |
| `electron/preload.ts` | 76 | — | `EnalNativeApi` |
| `electron/proxy-manager.ts` | 197 | — | `DEFAULT_APP_SETTINGS`, `loadAppSettings`, `validateAppSettings`, `saveAppSettings`, `applyAppSettings`, `resolveProxyForYtDlp` |
| `electron/secret-store.ts` | 185 | Безопасное зашифрованное хранилище секретов (deezerArl, hifiApiToken) поверх Electron safeStorage (DPAPI). | `SecretStore`, `secretStore` |
| `electron/stream-proxy.ts` | 463 | Локальный HTTP-прокси аудиопотоков (127.0.0.1) с Range-запросами (HTTP 206), | `LocalAudioStreamProxy` |
| `electron/ytdlp-engine.ts` | 1114 | — | `StreamRegistrationPayload`, `YtDlpEngine` |

### `src/core/` (10 файл., 1731 строк)

| Файл | Строк | Описание | Экспорты |
| --- | ---: | --- | --- |
| `src/core/artwork-resolver.ts` | 182 | — | `upgradeDeezerArtworkUrl`, `getTrackThumbUrl`, `getTrackHqUrl`, `getAlbumHqUrl`, `getArtistHqUrl`, `getPlaylistHqUrl`, `ArtworkResolver` |
| `src/core/discography.ts` | 197 | Нормализация, классификация (альбомы/синглы/сборники/концерты) и склейка Deluxe/Remaster дублей дискографии. | `AlbumCategory`, `MusicBrainzReleaseMeta`, `parseYearFromDate`, `normalizeAlbumGroupKey`, `classifyAlbumCategory`, `getEffectiveReleaseYear`, `sortAlbumsByReleaseYear`, `deduplicateAlbums` |
| `src/core/index.ts` | 9 | — | `* (./types)`, `* (./providers)`, `* (./plugin-registry)`, `* (./stream-resolver)`, `* (./platform)`, `* (./artwork-resolver)`, `* (./recommendations)`, `* (./search-ranking)`, `* (./discography)` |
| `src/core/platform.ts` | 14 | — | `setPlatformBridge`, `getPlatformBridge` |
| `src/core/plugin-registry.ts` | 133 | — | `PluginStatus`, `RegisteredPluginKind`, `RegisteredPlugin`, `PluginRegistry` |
| `src/core/providers.ts` | 84 | — | `PluginCapability`, `PluginTargetPlatform`, `PluginManifest`, `StreamResolveOptions`, `MetadataProvider`, `AudioStreamProvider`, `DspPlugin`, `IntegrationPlugin` |
| `src/core/recommendations.ts` | 386 | — | `HomeFeedData`, `RecommendationEngine` |
| `src/core/search-ranking.ts` | 191 | Ранжирование результатов поиска и выбор карточки «Лучший результат» (Top Result). | `TopResult`, `normalizeSearchText`, `rankArtistsByPopularity`, `computeTopResult` |
| `src/core/stream-resolver.ts` | 230 | — | `StreamCacheStats`, `StreamResolver` |
| `src/core/types.ts` | 305 | — | `ArtistRef`, `ArtworkSet`, `Track`, `Album`, `Artist`, `Genre`, `Playlist`, `SearchResults`, `ChartData`, `ResolvedStream`, `RepeatMode`, `PlaybackStatus`, `MediaKeyAction`, `ToastItem`, `HttpRequestOptions`, `HttpResponse`, `ProxyMode`, `BrowserCookieSource`, `AudioQualityMode`, `DspPresetId`, `SecretKeyName`, `SecretStatus`, `HiFiConnectionTestReport`, `ProxySettings`, `AppSettings`, `EngineStatus`, `YtDlpResolveRequest`, `YtDlpResolveResponse`, `ServiceCheckResult`, `DiagnosticsReport`, `PlatformBridge` |

### `src/providers/` (9 файл., 1409 строк)

| Файл | Строк | Описание | Экспорты |
| --- | ---: | --- | --- |
| `src/providers/bootstrap.ts` | 128 | — | `HiFiRuntimeCapabilities`, `EnalRuntime`, `getEnalRuntime` |
| `src/providers/deezer/DeezerMetadataProvider.ts` | 449 | — | `DEEZER_MANIFEST`, `DeezerMetadataProvider` |
| `src/providers/deezer/DeezerStreamProvider.ts` | 93 | Аудиопровайдер Deezer Hi-Fi (FLAC / MP3 320), использующий сохранённый в DPAPI Deezer ARL. | `DEEZER_HIFI_MANIFEST`, `DeezerHiFiConfigState`, `DeezerStreamProvider` |
| `src/providers/deezer/types.ts` | 85 | — | `DeezerErrorPayload`, `DeezerArtistRaw`, `DeezerAlbumRaw`, `DeezerTrackRaw`, `DeezerPlaylistRaw`, `DeezerListResponse`, `DeezerChartResponse` |
| `src/providers/desktop-bridge.ts` | 114 | — | `createDesktopOrWebBridge` |
| `src/providers/hifi/CustomHiFiStreamProvider.ts` | 91 | Провайдер пользовательского Hi-Fi API (инстанс задаётся в настройках, поиск по ISRC и названию). | `CUSTOM_HIFI_MANIFEST`, `CustomHiFiConfigState`, `CustomHiFiStreamProvider` |
| `src/providers/musicbrainz/MusicBrainzEnricher.ts` | 291 | Фоновый обогатитель дискографии через MusicBrainz WS2 API. | `MusicBrainzEnricher` |
| `src/providers/soundcloud/SoundCloudStreamProvider.ts` | 79 | — | `SOUNDCLOUD_MANIFEST`, `SoundCloudStreamProvider` |
| `src/providers/youtube-music/YouTubeMusicStreamProvider.ts` | 79 | — | `YOUTUBE_MUSIC_MANIFEST`, `YouTubeMusicStreamProvider` |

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

### `src/ui/context/` (5 файл., 1474 строк)

| Файл | Строк | Описание | Экспорты |
| --- | ---: | --- | --- |
| `src/ui/context/LibraryContext.tsx` | 172 | — | `LibraryProvider`, `useLibrary` |
| `src/ui/context/NavigationContext.tsx` | 94 | — | `AppRoute`, `NavigationProvider`, `useNavigation` |
| `src/ui/context/PlayerContext.tsx` | 924 | — | `PlayerProvider`, `usePlayer` |
| `src/ui/context/SettingsContext.tsx` | 233 | — | `SettingsProvider`, `useSettings` |
| `src/ui/context/ToastContext.tsx` | 51 | — | `ToastProvider`, `useToast` |

### `src/ui/shared/` (5 файл., 521 строк)

| Файл | Строк | Описание | Экспорты |
| --- | ---: | --- | --- |
| `src/ui/shared/ArtworkImage.tsx` | 26 | — | `ArtworkImage` |
| `src/ui/shared/DonationsModal.tsx` | 145 | — | `DonationsModal` |
| `src/ui/shared/EnalLogo.tsx` | 22 | — | `EnalLogo` |
| `src/ui/shared/ToastContainer.tsx` | 53 | — | `ToastContainer` |
| `src/ui/shared/TrackRow.tsx` | 275 | — | `TrackRow` |

### `src/ui/desktop/` (15 файл., 4400 строк)

| Файл | Строк | Описание | Экспорты |
| --- | ---: | --- | --- |
| `src/ui/desktop/CinemaModeOverlay.tsx` | 258 | — | `CinemaModeOverlay` |
| `src/ui/desktop/DesktopLayout.tsx` | 74 | — | `DesktopLayout` |
| `src/ui/desktop/PlayerBar.tsx` | 375 | — | `PlayerBar` |
| `src/ui/desktop/QueueDrawer.tsx` | 223 | — | `QueueDrawer` |
| `src/ui/desktop/Sidebar.tsx` | 225 | — | `Sidebar` |
| `src/ui/desktop/TopBar.tsx` | 130 | — | `TopBar` |
| `src/ui/desktop/views/AlbumView.tsx` | 252 | — | `AlbumView` |
| `src/ui/desktop/views/ArtistView.tsx` | 302 | — | `ArtistView` |
| `src/ui/desktop/views/BrowseView.tsx` | 225 | — | `BrowseView` |
| `src/ui/desktop/views/HomeView.tsx` | 539 | — | `HomeView` |
| `src/ui/desktop/views/LibraryView.tsx` | 175 | — | `LibraryView` |
| `src/ui/desktop/views/PlaylistView.tsx` | 209 | — | `PlaylistView` |
| `src/ui/desktop/views/PluginsView.tsx` | 268 | — | `PluginsView` |
| `src/ui/desktop/views/SearchView.tsx` | 409 | — | `SearchView` |
| `src/ui/desktop/views/SettingsView.tsx` | 736 | — | `SettingsView` |

### `src/ui/utils/` (1 файл., 46 строк)

| Файл | Строк | Описание | Экспорты |
| --- | ---: | --- | --- |
| `src/ui/utils/format.ts` | 46 | — | `formatTime`, `formatFans`, `formatTotalDuration`, `formatSampleRate`, `formatBytes` |

## IPC-контракт (`electron/main.ts` ↔ `electron/preload.ts`)

| Канал | Main (`electron`) | Renderer / Preload |
| --- | --- | --- |
| `enal:app-version` | `ipcMain.handle` (electron/main.ts) | `ipcRenderer.invoke` (electron/preload.ts) |
| `enal:audio-cache-clear` | `ipcMain.handle` (electron/main.ts) | `ipcRenderer.invoke` (electron/preload.ts) |
| `enal:engine-status` | `webContents.send` (electron/main.ts) | `ipcRenderer.on` (electron/preload.ts) |
| `enal:engine-status-get` | `ipcMain.handle` (electron/main.ts) | `ipcRenderer.invoke` (electron/preload.ts) |
| `enal:engine-update` | `ipcMain.handle` (electron/main.ts) | `ipcRenderer.invoke` (electron/preload.ts) |
| `enal:get-settings` | `ipcMain.handle` (electron/main.ts) | `ipcRenderer.invoke` (electron/preload.ts) |
| `enal:http-request` | `ipcMain.handle` (electron/main.ts) | `ipcRenderer.invoke` (electron/preload.ts) |
| `enal:media-key` | `webContents.send` (electron/main.ts) | `ipcRenderer.on` (electron/preload.ts) |
| `enal:open-external` | `ipcMain.handle` (electron/main.ts) | `ipcRenderer.invoke` (electron/preload.ts) |
| `enal:run-diagnostics` | `ipcMain.handle` (electron/main.ts) | `ipcRenderer.invoke` (electron/preload.ts) |
| `enal:save-settings` | `ipcMain.handle` (electron/main.ts) | `ipcRenderer.invoke` (electron/preload.ts) |
| `enal:secret-clear` | `ipcMain.handle` (electron/main.ts) | `ipcRenderer.invoke` (electron/preload.ts) |
| `enal:secret-set` | `ipcMain.handle` (electron/main.ts) | `ipcRenderer.invoke` (electron/preload.ts) |
| `enal:secrets-status` | `ipcMain.handle` (electron/main.ts) | `ipcRenderer.invoke` (electron/preload.ts) |
| `enal:test-hifi` | `ipcMain.handle` (electron/main.ts) | `ipcRenderer.invoke` (electron/preload.ts) |
| `enal:ytdlp-resolve` | `ipcMain.handle` (electron/main.ts) | `ipcRenderer.invoke` (electron/preload.ts) |

## CSS-переменные (`:root` токены)

| Токен | Значение | Файл |
| --- | --- | --- |
| `--enal-bg` | `#09090d` | `src/index.css` |
| `--enal-surface` | `#111118` | `src/index.css` |
| `--enal-card` | `#171722` | `src/index.css` |
| `--enal-accent` | `#10e8a0` | `src/index.css` |
| `--enal-accent-2` | `#06b6d4` | `src/index.css` |
