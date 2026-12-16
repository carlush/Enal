/**
 * Типы ответов YouTube Music Innertube (WEB_REMIX) для парсинга каталога 1-в-1.
 */
export interface YtmThumbnail {
  url?: string;
  width?: number;
  height?: number;
}

export interface YtmThumbnailContainer {
  musicThumbnailRenderer?: {
    thumbnail?: {
      thumbnails?: YtmThumbnail[];
    };
  };
  croppedSquareThumbnailRenderer?: {
    thumbnail?: {
      thumbnails?: YtmThumbnail[];
    };
  };
  thumbnail?: {
    thumbnails?: YtmThumbnail[];
  };
  thumbnails?: YtmThumbnail[];
}

export interface YtmBrowseEndpoint {
  browseId?: string;
  params?: string;
  browseEndpointContextSupportedConfigs?: {
    browseEndpointContextMusicConfig?: {
      pageType?: string;
    };
  };
}

export interface YtmWatchEndpoint {
  videoId?: string;
  playlistId?: string;
  params?: string;
  watchEndpointMusicSupportedConfigs?: {
    watchEndpointMusicConfig?: {
      musicVideoType?: string;
    };
  };
}

export interface YtmWatchPlaylistEndpoint {
  playlistId?: string;
  params?: string;
}

export interface YtmNavigationEndpoint {
  browseEndpoint?: YtmBrowseEndpoint;
  watchEndpoint?: YtmWatchEndpoint;
  watchPlaylistEndpoint?: YtmWatchPlaylistEndpoint;
}

export interface YtmRun {
  text?: string;
  navigationEndpoint?: YtmNavigationEndpoint;
}

export interface YtmText {
  runs?: YtmRun[];
  simpleText?: string;
}

export interface YtmBadge {
  musicInlineBadgeRenderer?: {
    icon?: {
      iconType?: string;
    };
  };
}

export interface YtmResponsiveListItemRenderer {
  musicItemRendererDisplayPolicy?: string;
  playlistItemData?: {
    videoId?: string;
    playlistSetVideoId?: string;
  };
  index?: YtmText;
  thumbnail?: YtmThumbnailContainer;
  overlay?: {
    musicItemThumbnailOverlayRenderer?: {
      content?: {
        musicPlayButtonRenderer?: {
          playNavigationEndpoint?: YtmNavigationEndpoint;
        };
      };
    };
  };
  navigationEndpoint?: YtmNavigationEndpoint;
  doubleTapCommand?: YtmNavigationEndpoint;
  menu?: {
    menuRenderer?: {
      items?: Array<{
        menuNavigationItemRenderer?: {
          navigationEndpoint?: YtmNavigationEndpoint;
        };
      }>;
    };
  };
  flexColumns?: Array<{
    musicResponsiveListItemFlexColumnRenderer?: {
      text?: YtmText;
    };
  }>;
  fixedColumns?: Array<{
    musicResponsiveListItemFixedColumnRenderer?: {
      text?: YtmText;
    };
  }>;
  badges?: YtmBadge[];
}

export interface YtmTwoRowItemRenderer {
  thumbnailRenderer?: YtmThumbnailContainer;
  title?: YtmText;
  subtitle?: YtmText;
  navigationEndpoint?: YtmNavigationEndpoint;
  thumbnailOverlay?: {
    musicItemThumbnailOverlayRenderer?: {
      content?: {
        musicPlayButtonRenderer?: {
          playNavigationEndpoint?: YtmNavigationEndpoint;
        };
      };
    };
  };
  subtitleBadges?: YtmBadge[];
}

export interface YtmNavigationButtonRenderer {
  buttonText?: YtmText;
  clickCommand?: YtmNavigationEndpoint;
}

export interface YtmPlaylistPanelVideoRenderer {
  videoId?: string;
  title?: YtmText;
  longBylineText?: YtmText;
  shortBylineText?: YtmText;
  lengthText?: YtmText;
  thumbnail?: {
    thumbnails?: YtmThumbnail[];
  };
  badges?: YtmBadge[];
  navigationEndpoint?: YtmNavigationEndpoint;
}

export interface YtmSectionContentItem {
  musicResponsiveListItemRenderer?: YtmResponsiveListItemRenderer;
  musicTwoRowItemRenderer?: YtmTwoRowItemRenderer;
  musicNavigationButtonRenderer?: YtmNavigationButtonRenderer;
}

export interface YtmHeaderRenderer {
  title?: YtmText;
  subtitle?: YtmText;
  secondSubtitle?: YtmText;
  straplineTextOne?: YtmText;
  description?: {
    musicDescriptionShelfRenderer?: {
      description?: YtmText;
    };
  } & YtmText;
  thumbnail?: YtmThumbnailContainer;
  foregroundThumbnail?: YtmThumbnailContainer;
  backgroundThumbnail?: YtmThumbnailContainer;
  subscriptionButton?: {
    subscribeButtonRenderer?: {
      subscriberCountText?: YtmText;
      channelId?: string;
    };
  };
  startRadioButton?: {
    buttonRenderer?: {
      navigationEndpoint?: YtmNavigationEndpoint;
    };
  };
  playButton?: {
    buttonRenderer?: {
      navigationEndpoint?: YtmNavigationEndpoint;
    };
  };
}

export interface YtmBrowseResponse {
  responseContext?: {
    visitorData?: string;
  };
  header?: {
    musicImmersiveHeaderRenderer?: YtmHeaderRenderer;
    musicVisualHeaderRenderer?: YtmHeaderRenderer;
    musicDetailHeaderRenderer?: YtmHeaderRenderer;
    musicResponsiveHeaderRenderer?: YtmHeaderRenderer;
    musicHeaderRenderer?: YtmHeaderRenderer;
  };
  contents?: {
    singleColumnBrowseResultsRenderer?: {
      tabs?: Array<{
        tabRenderer?: {
          selected?: boolean;
          content?: {
            sectionListRenderer?: {
              contents?: Array<Record<string, unknown>>;
            };
          };
        };
      }>;
    };
    twoColumnBrowseResultsRenderer?: {
      tabs?: Array<{
        tabRenderer?: {
          selected?: boolean;
          content?: {
            sectionListRenderer?: {
              contents?: Array<Record<string, unknown>>;
            };
          };
        };
      }>;
      secondaryContents?: {
        sectionListRenderer?: {
          contents?: Array<Record<string, unknown>>;
        };
      };
    };
    sectionListRenderer?: {
      contents?: Array<Record<string, unknown>>;
    };
  };
  microformat?: {
    microformatDataRenderer?: {
      thumbnail?: {
        thumbnails?: YtmThumbnail[];
      };
    };
  };
}

export interface YtmSearchResponse {
  responseContext?: {
    visitorData?: string;
  };
  contents?: {
    tabbedSearchResultsRenderer?: {
      tabs?: Array<{
        tabRenderer?: {
          selected?: boolean;
          content?: {
            sectionListRenderer?: {
              contents?: Array<Record<string, unknown>>;
            };
          };
        };
      }>;
    };
    sectionListRenderer?: {
      contents?: Array<Record<string, unknown>>;
    };
  };
}

export interface YtmNextResponse {
  contents?: {
    singleColumnMusicWatchNextResultsRenderer?: {
      tabbedRenderer?: {
        watchNextTabbedResultsRenderer?: {
          tabs?: Array<{
            tabRenderer?: {
              content?: {
                musicQueueRenderer?: {
                  content?: {
                    playlistPanelRenderer?: {
                      contents?: Array<{
                        playlistPanelVideoRenderer?: YtmPlaylistPanelVideoRenderer;
                      }>;
                    };
                  };
                };
              };
            };
          }>;
        };
      };
    };
  };
}
