# Enal — Карта кода (`CODEMAP.md`)

> Сгенерировано автоматически командой `npm run codemap`. Не редактируйте вручную.

## Общая статистика

- **Исходных файлов**: 51 | **Строк кода**: 10868 | **Слоёв**: 10 | **IPC-каналов**: 12 | **CSS-токенов (`:root`)**: 5
- **Слои**: `electron/`, `src/core/`, `src/providers/`, `src/config/`, `src/`, `src/ui/`, `src/ui/context/`, `src/ui/shared/`, `src/ui/desktop/`, `src/ui/utils/`

## Модули по слоям

### `electron/` (7 файл., 2978 строк)

| Файл | Строк | Описание | Экспорты |
| --- | ---: | --- | --- |
| `electron/innertube-player.ts` | 905 | Быстрый 2-этапный резолвер студийного аудио через прямой YouTube / YouTube Music InnerTube API. | `TrackMatchRecord`, `YtmSongCandidate`, `ANTI_STUDIO_KEYWORDS`, `InnerTubeStage1Result`, `InnerTubeResolveOutput`, `InnerTubeAudioPlayer`, `rankCandidates`, `scoreStudioCandidate`, `normalizeText`, `stripParentheticals`, `tokenOverlap` |
| `electron/main.ts` | 274 | — | — |
| `electron/net-fetch.ts` | 183 | — | `formatNetworkError`, `electronFetch` |
| `electron/preload.ts` | 61 | — | `EnalNativeApi` |
| `electron/proxy-manager.ts` | 169 | — | `DEFAULT_APP_SETTINGS`, `loadAppSettings`, `validateAppSettings`, `saveAppSettings`, `applyAppSettings`, `resolveProxyForYtDlp` |
| `electron/stream-proxy.ts` | 300 | — | `LocalAudioStreamProxy` |
| `electron/ytdlp-engine.ts` | 1086 | — | `StreamRegistrationPayload`, `YtDlpEngine` |

### `src/core/` (8 файл., 1234 строк)

| Файл | Строк | Описание | Экспорты |
| --- | ---: | --- | --- |
| `src/core/artwork-resolver.ts` | 177 | — | `upgradeDeezerArtworkUrl`, `getTrackThumbUrl`, `getTrackHqUrl`, `getAlbumHqUrl`, `getArtistHqUrl`, `getPlaylistHqUrl`, `ArtworkResolver` |
| `src/core/index.ts` | 7 | — | `* (./types)`, `* (./providers)`, `* (./plugin-registry)`, `* (./stream-resolver)`, `* (./platform)`, `* (./artwork-resolver)`, `* (./recommendations)` |
| `src/core/platform.ts` | 14 | — | `setPlatformBridge`, `getPlatformBridge` |
| `src/core/plugin-registry.ts` | 133 | — | `PluginStatus`, `RegisteredPluginKind`, `RegisteredPlugin`, `PluginRegistry` |
| `src/core/providers.ts` | 81 | — | `PluginCapability`, `PluginTargetPlatform`, `PluginManifest`, `StreamResolveOptions`, `MetadataProvider`, `AudioStreamProvider`, `DspPlugin`, `IntegrationPlugin` |
| `src/core/recommendations.ts` | 348 | — | `HomeFeedData`, `RecommendationEngine` |
| `src/core/stream-resolver.ts` | 208 | — | `StreamCacheStats`, `StreamResolver` |
| `src/core/types.ts` | 266 | — | `ArtistRef`, `ArtworkSet`, `Track`, `Album`, `Artist`, `Genre`, `Playlist`, `SearchResults`, `ChartData`, `ResolvedStream`, `RepeatMode`, `PlaybackStatus`, `MediaKeyAction`, `ToastItem`, `HttpRequestOptions`, `HttpResponse`, `ProxyMode`, `BrowserCookieSource`, `AudioQualityMode`, `DspPresetId`, `ProxySettings`, `AppSettings`, `EngineStatus`, `YtDlpResolveRequest`, `YtDlpResolveResponse`, `ServiceCheckResult`, `DiagnosticsReport`, `PlatformBridge` |

### `src/providers/` (6 файл., 745 строк)

| Файл | Строк | Описание | Экспорты |
| --- | ---: | --- | --- |
| `src/providers/bootstrap.ts` | 84 | — | `EnalRuntime`, `getEnalRuntime` |
| `src/providers/deezer/DeezerMetadataProvider.ts` | 342 | — | `DEEZER_MANIFEST`, `DeezerMetadataProvider` |
| `src/providers/deezer/types.ts` | 81 | — | `DeezerErrorPayload`, `DeezerArtistRaw`, `DeezerAlbumRaw`, `DeezerTrackRaw`, `DeezerPlaylistRaw`, `DeezerListResponse`, `DeezerChartResponse` |
| `src/providers/desktop-bridge.ts` | 90 | — | `createDesktopOrWebBridge` |
| `src/providers/soundcloud/SoundCloudStreamProvider.ts` | 74 | — | `SOUNDCLOUD_MANIFEST`, `SoundCloudStreamProvider` |
| `src/providers/youtube-music/YouTubeMusicStreamProvider.ts` | 74 | — | `YOUTUBE_MUSIC_MANIFEST`, `YouTubeMusicStreamProvider` |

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

### `src/ui/context/` (5 файл., 1381 строк)

| Файл | Строк | Описание | Экспорты |
| --- | ---: | --- | --- |
| `src/ui/context/LibraryContext.tsx` | 172 | — | `LibraryProvider`, `useLibrary` |
| `src/ui/context/NavigationContext.tsx` | 93 | — | `AppRoute`, `NavigationProvider`, `useNavigation` |
| `src/ui/context/PlayerContext.tsx` | 916 | — | `PlayerProvider`, `usePlayer` |
| `src/ui/context/SettingsContext.tsx` | 149 | — | `SettingsProvider`, `useSettings` |
| `src/ui/context/ToastContext.tsx` | 51 | — | `ToastProvider`, `useToast` |

### `src/ui/shared/` (5 файл., 521 строк)

| Файл | Строк | Описание | Экспорты |
| --- | ---: | --- | --- |
| `src/ui/shared/ArtworkImage.tsx` | 26 | — | `ArtworkImage` |
| `src/ui/shared/DonationsModal.tsx` | 145 | — | `DonationsModal` |
| `src/ui/shared/EnalLogo.tsx` | 22 | — | `EnalLogo` |
| `src/ui/shared/ToastContainer.tsx` | 53 | — | `ToastContainer` |
| `src/ui/shared/TrackRow.tsx` | 275 | — | `TrackRow` |

### `src/ui/desktop/` (15 файл., 3736 строк)

| Файл | Строк | Описание | Экспорты |
| --- | ---: | --- | --- |
| `src/ui/desktop/CinemaModeOverlay.tsx` | 258 | — | `CinemaModeOverlay` |
| `src/ui/desktop/DesktopLayout.tsx` | 74 | — | `DesktopLayout` |
| `src/ui/desktop/PlayerBar.tsx` | 339 | — | `PlayerBar` |
| `src/ui/desktop/QueueDrawer.tsx` | 223 | — | `QueueDrawer` |
| `src/ui/desktop/Sidebar.tsx` | 203 | — | `Sidebar` |
| `src/ui/desktop/TopBar.tsx` | 130 | — | `TopBar` |
| `src/ui/desktop/views/AlbumView.tsx` | 175 | — | `AlbumView` |
| `src/ui/desktop/views/ArtistView.tsx` | 187 | — | `ArtistView` |
| `src/ui/desktop/views/BrowseView.tsx` | 225 | — | `BrowseView` |
| `src/ui/desktop/views/HomeView.tsx` | 536 | — | `HomeView` |
| `src/ui/desktop/views/LibraryView.tsx` | 175 | — | `LibraryView` |
| `src/ui/desktop/views/PlaylistView.tsx` | 209 | — | `PlaylistView` |
| `src/ui/desktop/views/PluginsView.tsx` | 268 | — | `PluginsView` |
| `src/ui/desktop/views/SearchView.tsx` | 282 | — | `SearchView` |
| `src/ui/desktop/views/SettingsView.tsx` | 452 | — | `SettingsView` |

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
| `enal:ytdlp-resolve` | `ipcMain.handle` (electron/main.ts) | `ipcRenderer.invoke` (electron/preload.ts) |

## CSS-переменные (`:root` токены)

| Токен | Значение | Файл |
| --- | --- | --- |
| `--enal-bg` | `#09090d` | `src/index.css` |
| `--enal-surface` | `#111118` | `src/index.css` |
| `--enal-card` | `#171722` | `src/index.css` |
| `--enal-accent` | `#10e8a0` | `src/index.css` |
| `--enal-accent-2` | `#06b6d4` | `src/index.css` |
