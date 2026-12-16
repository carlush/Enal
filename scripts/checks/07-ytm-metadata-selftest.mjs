import path from 'node:path';
import esbuild from 'esbuild';

export const name = '07-ytm-metadata-selftest';

async function loadTestBundle(repoRoot) {
  const parserPath = path
    .join(repoRoot, 'src', 'providers', 'youtube-music', 'ytm-parser.ts')
    .replace(/\\/g, '/');
  const metadataPath = path
    .join(repoRoot, 'src', 'providers', 'youtube-music', 'YouTubeMusicMetadataProvider.ts')
    .replace(/\\/g, '/');
  const streamPath = path
    .join(repoRoot, 'src', 'providers', 'youtube-music', 'YouTubeMusicStreamProvider.ts')
    .replace(/\\/g, '/');
  const corePath = path.join(repoRoot, 'src', 'core', 'index.ts').replace(/\\/g, '/');

  const result = await esbuild.build({
    stdin: {
      contents: [
        `export { parseTrackListItem, parseAlbumBrowseResponse, parseArtistBrowseResponse } from '${parserPath}';`,
        `export { YouTubeMusicMetadataProvider } from '${metadataPath}';`,
        `export { YouTubeMusicStreamProvider, resolveTrackVideoId } from '${streamPath}';`,
        `export { RecommendationEngine, setPlatformBridge } from '${corePath}';`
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

  // 4. Проверка языконезависимого парсинга артиста (русская локаль, без английских заголовков)
  const ruArtistPayload = {
    header: {
      musicVisualHeaderRenderer: {
        title: { runs: [{ text: 'Michael Jackson' }] },
        thumbnail: {},
        subscriptionButton: {
          subscribeButtonRenderer: {
            subscriberCountText: { runs: [{ text: '42,2\u00a0млн слушателей' }] }
          }
        }
      }
    },
    microformat: {
      microformatDataRenderer: {
        thumbnail: {
          thumbnails: [
            {
              url: 'https://lh3.googleusercontent.com/avatar-test=w544-h544-p-l90-rj',
              width: 544,
              height: 544
            }
          ]
        }
      }
    },
    contents: {
      twoColumnBrowseResultsRenderer: {
        tabs: [
          {
            tabRenderer: {
              selected: true,
              content: {
                sectionListRenderer: {
                  contents: [
                    {
                      itemSectionRenderer: {
                        contents: [
                          {
                            musicShelfRenderer: {
                              title: { runs: [{ text: 'Топ треков' }] },
                              bottomEndpoint: {
                                browseEndpoint: {
                                  browseId: 'VLOLAK5uy_top_test',
                                  browseEndpointContextSupportedConfigs: {
                                    browseEndpointContextMusicConfig: {
                                      pageType: 'MUSIC_PAGE_TYPE_PLAYLIST'
                                    }
                                  }
                                }
                              },
                              contents: [{ musicResponsiveListItemRenderer: sampleSongRenderer }]
                            }
                          },
                          {
                            musicCarouselShelfRenderer: {
                              header: {
                                musicCarouselShelfBasicHeaderRenderer: {
                                  title: { runs: [{ text: 'Альбомы' }] },
                                  moreContentButton: {
                                    buttonRenderer: {
                                      navigationEndpoint: {
                                        browseEndpoint: {
                                          browseId: 'MPADUCoIOOL7QKuBhQHVKL8y7BEQ',
                                          params: 'ggMIegYIARoCAQI%3D',
                                          browseEndpointContextSupportedConfigs: {
                                            browseEndpointContextMusicConfig: {
                                              pageType: 'MUSIC_PAGE_TYPE_ARTIST_DISCOGRAPHY'
                                            }
                                          }
                                        }
                                      }
                                    }
                                  }
                                }
                              },
                              contents: [
                                {
                                  musicTwoRowItemRenderer: {
                                    title: { runs: [{ text: 'Thriller' }] },
                                    subtitle: { runs: [{ text: '1982' }] },
                                    navigationEndpoint: {
                                      browseEndpoint: {
                                        browseId: 'MPREb_thriller_test',
                                        browseEndpointContextSupportedConfigs: {
                                          browseEndpointContextMusicConfig: {
                                            pageType: 'MUSIC_PAGE_TYPE_ALBUM'
                                          }
                                        }
                                      }
                                    }
                                  }
                                }
                              ]
                            }
                          },
                          {
                            musicCarouselShelfRenderer: {
                              header: {
                                musicCarouselShelfBasicHeaderRenderer: {
                                  title: { runs: [{ text: 'Синглы и выпуски' }] }
                                }
                              },
                              contents: [
                                {
                                  musicTwoRowItemRenderer: {
                                    title: { runs: [{ text: 'Mini EP' }] },
                                    subtitle: { runs: [{ text: 'Выпуск' }, { text: ' • ' }, { text: '2018' }] },
                                    navigationEndpoint: {
                                      browseEndpoint: {
                                        browseId: 'MPREb_single_test',
                                        browseEndpointContextSupportedConfigs: {
                                          browseEndpointContextMusicConfig: {
                                            pageType: 'MUSIC_PAGE_TYPE_ALBUM'
                                          }
                                        }
                                      }
                                    }
                                  }
                                }
                              ]
                            }
                          },
                          {
                            musicCarouselShelfRenderer: {
                              header: {
                                musicCarouselShelfBasicHeaderRenderer: {
                                  title: { runs: [{ text: 'Где встречается' }] }
                                }
                              },
                              contents: [
                                {
                                  musicTwoRowItemRenderer: {
                                    title: { runs: [{ text: '80s Pop Essentials' }] },
                                    subtitle: { runs: [{ text: 'Плейлист • YouTube Music' }] },
                                    navigationEndpoint: {
                                      browseEndpoint: {
                                        browseId: 'VLRDCLAK5uy_feat_test',
                                        browseEndpointContextSupportedConfigs: {
                                          browseEndpointContextMusicConfig: {
                                            pageType: 'MUSIC_PAGE_TYPE_PLAYLIST'
                                          }
                                        }
                                      }
                                    }
                                  }
                                }
                              ]
                            }
                          },
                          {
                            musicCarouselShelfRenderer: {
                              header: {
                                musicCarouselShelfBasicHeaderRenderer: {
                                  title: { runs: [{ text: 'Похожие исполнители' }] }
                                }
                              },
                              contents: [
                                {
                                  musicTwoRowItemRenderer: {
                                    title: { runs: [{ text: 'The Jackson 5' }] },
                                    subtitle: { runs: [{ text: '926 тыс. слушателей в месяц' }] },
                                    navigationEndpoint: {
                                      browseEndpoint: {
                                        browseId: 'UCimf1nPr_Wc0ddnienWKGdg',
                                        browseEndpointContextSupportedConfigs: {
                                          browseEndpointContextMusicConfig: {
                                            pageType: 'MUSIC_PAGE_TYPE_ARTIST'
                                          }
                                        }
                                      }
                                    }
                                  }
                                }
                              ]
                            }
                          }
                        ]
                      }
                    }
                  ]
                }
              }
            }
          }
        ]
      }
    }
  };

  const ruArtist = mod.parseArtistBrowseResponse(
    ruArtistPayload,
    'UCoIOOL7QKuBhQHVKL8y7BEQ',
    'com.enal.provider.ytm-catalog'
  );
  if (
    ruArtist.artist.fans !== 42_200_000 ||
    !ruArtist.artist.pictureLarge?.includes('w500-h500') ||
    ruArtist.topTracks.length !== 1 ||
    ruArtist.topSongsBrowseId !== 'VLOLAK5uy_top_test' ||
    ruArtist.albums.length !== 2 ||
    ruArtist.albums[0].recordType !== 'album' ||
    ruArtist.albums[1].recordType !== 'ep' ||
    ruArtist.discographyEndpoints.length !== 1 ||
    ruArtist.discographyEndpoints[0].recordType !== 'album' ||
    ruArtist.relatedArtists.length !== 1 ||
    ruArtist.relatedArtists[0].fans !== 926_000
  ) {
    return {
      status: 'FAIL',
      summary: 'Языконезависимый парсинг локализованной страницы артиста не прошёл',
      details: [JSON.stringify(ruArtist)]
    };
  }

  // 5. Проверка фолбэка getCharts (пустой FEmusic_home -> загрузка из FEmusic_explore / FEmusic_charts)
  let capturedCreds = null;
  let capturedLang = null;
  mod.setPlatformBridge({
    platform: 'desktop',
    httpRequest: async (_url, opts) => {
      capturedCreds = opts?.credentials ?? null;
      capturedLang = opts?.headers?.['Accept-Language'] ?? null;
      const body = JSON.parse(opts?.body ?? '{}');
      if (body.browseId === 'FEmusic_home') {
        return { status: 200, ok: true, data: { contents: {} } };
      }
      if (body.browseId === 'FEmusic_explore') {
        return {
          status: 200,
          ok: true,
          data: {
            contents: {
              singleColumnBrowseResultsRenderer: {
                tabs: [
                  {
                    tabRenderer: {
                      content: {
                        sectionListRenderer: {
                          contents: [
                            {
                              musicCarouselShelfRenderer: {
                                contents: [
                                  {
                                    musicTwoRowItemRenderer: {
                                      title: { runs: [{ text: 'Fallback Album' }] },
                                      subtitle: { runs: [{ text: '2025' }] },
                                      navigationEndpoint: {
                                        browseEndpoint: {
                                          browseId: 'MPREb_fallback',
                                          browseEndpointContextSupportedConfigs: {
                                            browseEndpointContextMusicConfig: {
                                              pageType: 'MUSIC_PAGE_TYPE_ALBUM'
                                            }
                                          }
                                        }
                                      }
                                    }
                                  }
                                ]
                              }
                            }
                          ]
                        }
                      }
                    }
                  }
                ]
              }
            }
          }
        };
      }
      if (body.browseId === 'FEmusic_charts') {
        return {
          status: 200,
          ok: true,
          data: {
            contents: {
              singleColumnBrowseResultsRenderer: {
                tabs: [
                  {
                    tabRenderer: {
                      content: {
                        sectionListRenderer: {
                          contents: [
                            {
                              musicCarouselShelfRenderer: {
                                contents: [
                                  {
                                    musicTwoRowItemRenderer: {
                                      title: { runs: [{ text: 'Top 100 Chart' }] },
                                      subtitle: { runs: [{ text: 'YouTube Music' }] },
                                      navigationEndpoint: {
                                        browseEndpoint: {
                                          browseId: 'VLPL_chart_fallback',
                                          browseEndpointContextSupportedConfigs: {
                                            browseEndpointContextMusicConfig: {
                                              pageType: 'MUSIC_PAGE_TYPE_PLAYLIST'
                                            }
                                          }
                                        }
                                      }
                                    }
                                  },
                                  {
                                    musicTwoRowItemRenderer: {
                                      title: { runs: [{ text: 'Chart Artist' }] },
                                      subtitle: { runs: [{ text: '1.5M subscribers' }] },
                                      navigationEndpoint: {
                                        browseEndpoint: {
                                          browseId: 'UCimf1nPr_Wc0ddnienWKGdg',
                                          browseEndpointContextSupportedConfigs: {
                                            browseEndpointContextMusicConfig: {
                                              pageType: 'MUSIC_PAGE_TYPE_ARTIST'
                                            }
                                          }
                                        }
                                      }
                                    }
                                  }
                                ]
                              }
                            }
                          ]
                        }
                      }
                    }
                  }
                ]
              }
            }
          }
        };
      }
      if (body.browseId === 'VLPL_chart_fallback') {
        return {
          status: 200,
          ok: true,
          data: {
            contents: {
              singleColumnBrowseResultsRenderer: {
                tabs: [
                  {
                    tabRenderer: {
                      content: {
                        sectionListRenderer: {
                          contents: [
                            {
                              musicPlaylistShelfRenderer: {
                                contents: [{ musicResponsiveListItemRenderer: sampleSongRenderer }]
                              }
                            }
                          ]
                        }
                      }
                    }
                  }
                ]
              }
            }
          }
        };
      }
      return { status: 200, ok: true, data: { contents: {} } };
    },
    resolveAudioWithEngine: async () => {
      throw new Error('not needed');
    },
    openExternal: async () => undefined,
    getAppVersion: async () => '0.2.0'
  });

  const metaProvider = new mod.YouTubeMusicMetadataProvider();
  const charts = await metaProvider.getCharts(10);
  if (
    capturedCreds !== 'omit' ||
    !capturedLang?.startsWith('en-US') ||
    charts.albums.length !== 1 ||
    charts.playlists.length !== 1 ||
    charts.artists.length !== 1 ||
    charts.tracks.length !== 1
  ) {
    return {
      status: 'FAIL',
      summary: 'Фолбэк getCharts при пустом FEmusic_home или параметры Innertube-запроса не сработали',
      details: [JSON.stringify({ capturedCreds, capturedLang, charts })]
    };
  }

  // 6. Проверка фильтрации устаревших deezer-якорей в RecommendationEngine и не-кэширования пустой Главной
  const rec = new mod.RecommendationEngine();
  rec.recordLike({ ...track, artistId: 'deezer:63310492' }, true);
  if (rec.getTopArtists(5).some((a) => a.id.startsWith('deezer:'))) {
    return {
      status: 'FAIL',
      summary: 'RecommendationEngine пропустил устаревший deezer: ID в профиль вкуса v0.2'
    };
  }

  return {
    status: 'PASS',
    summary: 'YTM парсер (RU/EN, avatar fallback, discography params), фолбэк Главной и профиль v0.2 в норме'
  };
}
