import path from 'node:path';
import esbuild from 'esbuild';

export const name = '07-ytm-metadata-selftest';

async function loadTestBundle(repoRoot) {
  const parserPath = path
    .join(repoRoot, 'src', 'providers', 'youtube-music', 'ytm-parser.ts')
    .replace(/\\/g, '/');
  const streamPath = path
    .join(repoRoot, 'src', 'providers', 'youtube-music', 'YouTubeMusicStreamProvider.ts')
    .replace(/\\/g, '/');
  const corePath = path.join(repoRoot, 'src', 'core', 'index.ts').replace(/\\/g, '/');

  const result = await esbuild.build({
    stdin: {
      contents: [
        `export { parseTrackListItem, parseAlbumBrowseResponse, parseArtistBrowseResponse } from '${parserPath}';`,
        `export { YouTubeMusicStreamProvider, resolveTrackVideoId } from '${streamPath}';`,
        `export { setPlatformBridge } from '${corePath}';`
      ].join('\n'),
      resolveDir: repoRoot,
      loader: 'ts'
    },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
    alias: {
      '@core': path.join(repoRoot, 'src', 'core', 'index.ts')
    }
  });
  const code = result.outputFiles[0].text;
  return import(`data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`);
}

export async function run({ repoRoot }) {
  const mod = await loadTestBundle(repoRoot);

  // 1. Проверка парсинга YTM-трека: точный videoId, browseId артиста/альбома, длительность и апгрейд w60-h60 -> w500-h500
  const sampleSongRenderer = {
    playlistItemData: { videoId: 'NxxjLD2pmlk' },
    thumbnail: {
      musicThumbnailRenderer: {
        thumbnail: {
          thumbnails: [
            {
              url: 'https://yt3.googleusercontent.com/abc123=w60-h60-l90-rj',
              width: 60,
              height: 60
            },
            {
              url: 'https://yt3.googleusercontent.com/abc123=w120-h120-l90-rj',
              width: 120,
              height: 120
            }
          ]
        }
      }
    },
    flexColumns: [
      {
        musicResponsiveListItemFlexColumnRenderer: {
          text: {
            runs: [
              {
                text: 'Feel Good Inc.',
                navigationEndpoint: {
                  watchEndpoint: { videoId: 'NxxjLD2pmlk' }
                }
              }
            ]
          }
        }
      },
      {
        musicResponsiveListItemFlexColumnRenderer: {
          text: {
            runs: [
              {
                text: 'Gorillaz',
                navigationEndpoint: {
                  browseEndpoint: {
                    browseId: 'UCNIV5B_aJnLrKDSnW_MOmcQ',
                    browseEndpointContextSupportedConfigs: {
                      browseEndpointContextMusicConfig: { pageType: 'MUSIC_PAGE_TYPE_ARTIST' }
                    }
                  }
                }
              },
              { text: ' • ' },
              {
                text: 'Demon Days',
                navigationEndpoint: {
                  browseEndpoint: {
                    browseId: 'MPREb_2az20wG4HxN',
                    browseEndpointContextSupportedConfigs: {
                      browseEndpointContextMusicConfig: { pageType: 'MUSIC_PAGE_TYPE_ALBUM' }
                    }
                  }
                }
              },
              { text: ' • ' },
              { text: '3:43' }
            ]
          }
        }
      }
    ]
  };

  const track = mod.parseTrackListItem(
    sampleSongRenderer,
    'com.enal.provider.ytm-catalog',
    { mode: 'search' }
  );

  if (
    !track ||
    track.id !== 'ytm:NxxjLD2pmlk' ||
    track.videoId !== 'NxxjLD2pmlk' ||
    track.artistId !== 'ytm:UCNIV5B_aJnLrKDSnW_MOmcQ' ||
    track.albumId !== 'ytm:MPREb_2az20wG4HxN' ||
    track.durationSec !== 223 ||
    !track.coverLarge?.includes('w500-h500') ||
    track.coverLarge.includes('w60-h60')
  ) {
    return {
      status: 'FAIL',
      summary: 'Некорректный маппинг YTM-трека (videoId / browseId / artwork)',
      details: [JSON.stringify(track)]
    };
  }

  // 2. Проверка фильтрации аномальной длительности (> 30 мин в поиске) и битых записей без videoId
  const hourMixRenderer = {
    playlistItemData: { videoId: 'abcDEF12345' },
    flexColumns: [
      {
        musicResponsiveListItemFlexColumnRenderer: {
          text: { runs: [{ text: 'Chill Beats Mix (1 Hour)' }] }
        }
      },
      {
        musicResponsiveListItemFlexColumnRenderer: {
          text: { runs: [{ text: 'Various Artists • 62:15' }] }
        }
      }
    ]
  };
  const brokenRenderer = {
    flexColumns: [
      {
        musicResponsiveListItemFlexColumnRenderer: {
          text: { runs: [{ text: 'Broken Track' }] }
        }
      }
    ]
  };

  if (
    mod.parseTrackListItem(hourMixRenderer, 'com.enal.provider.ytm-catalog', { mode: 'search' }) !== null ||
    mod.parseTrackListItem(brokenRenderer, 'com.enal.provider.ytm-catalog', { mode: 'search' }) !== null
  ) {
    return {
      status: 'FAIL',
      summary: 'Фильтр аномальных / битых YTM-треков пропустил невалидный элемент'
    };
  }

  // 3. Проверка 1-в-1 проброса videoId из YouTubeMusicStreamProvider в нативный резолвер
  let capturedReq = null;
  mod.setPlatformBridge({
    platform: 'desktop',
    httpRequest: async () => ({ status: 200, ok: true, data: {} }),
    resolveAudioWithEngine: async (req) => {
      capturedReq = req;
      return {
        streamUrl: 'http://127.0.0.1:9999/audio?id=test',
        mimeType: 'audio/webm; codecs="opus"',
        isHls: false,
        codec: 'opus',
        codecLabel: 'OPUS',
        bitrateKbps: 160,
        sampleRateHz: 48000,
        lossless: false,
        sourceProvider: 'YouTube Music',
        cacheMode: 'stream',
        engine: 'innertube',
        sourceId: req.videoId || 'fallback',
        matchedTitle: req.title,
        matchedArtist: req.artist,
        matchedDurationSec: req.durationSec,
        matchScore: 1000,
        matchLabel: 'YouTube Music · 1:1',
        expiresAt: Date.now() + 3600_000
      };
    },
    openExternal: async () => undefined,
    getAppVersion: async () => '0.2.0'
  });

  const streamProvider = new mod.YouTubeMusicStreamProvider();
  const resolved = await streamProvider.resolveStream(track);
  if (
    !capturedReq ||
    capturedReq.videoId !== 'NxxjLD2pmlk' ||
    capturedReq.source !== 'youtube' ||
    resolved.sourceVideoId !== 'NxxjLD2pmlk' ||
    resolved.engine !== 'innertube'
  ) {
    return {
      status: 'FAIL',
      summary: 'YouTubeMusicStreamProvider не передал точный videoId 1-в-1',
      details: [JSON.stringify({ capturedReq, resolved })]
    };
  }

  return {
    status: 'PASS',
    summary: 'YTM парсер (videoId/browseId/w500 обложки, фильтр аномалий) и 1-в-1 маппинг потока в норме'
  };
}
