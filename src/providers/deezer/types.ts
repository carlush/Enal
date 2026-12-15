export interface DeezerErrorPayload {
  type?: string;
  message?: string;
  code?: number;
}

export interface DeezerArtistRaw {
  id: number;
  name: string;
  link?: string;
  picture?: string;
  picture_small?: string;
  picture_medium?: string;
  picture_big?: string;
  picture_xl?: string;
  nb_album?: number;
  nb_fan?: number;
}

export interface DeezerAlbumRaw {
  id: number;
  title: string;
  link?: string;
  cover?: string;
  cover_small?: string;
  cover_medium?: string;
  cover_big?: string;
  cover_xl?: string;
  md5_image?: string;
  release_date?: string;
  record_type?: string;
  explicit_lyrics?: boolean;
  nb_tracks?: number;
  duration?: number;
  fans?: number;
  artist?: DeezerArtistRaw;
  genres?: { data?: Array<{ id: number; name: string }> };
  tracks?: { data?: DeezerTrackRaw[] };
}

export interface DeezerTrackRaw {
  id: number;
  title: string;
  title_short?: string;
  link?: string;
  duration: number;
  rank?: number;
  explicit_lyrics?: boolean;
  track_position?: number;
  isrc?: string;
  preview?: string;
  md5_image?: string;
  artist?: DeezerArtistRaw;
  contributors?: DeezerArtistRaw[];
  album?: DeezerAlbumRaw;
}

export interface DeezerPlaylistRaw {
  id: number;
  title: string;
  description?: string;
  nb_tracks?: number;
  picture?: string;
  picture_small?: string;
  picture_medium?: string;
  picture_big?: string;
  picture_xl?: string;
  user?: { id: number; name: string };
  tracks?: { data?: DeezerTrackRaw[] };
}

export interface DeezerListResponse<T> {
  data?: T[];
  total?: number;
  next?: string;
  error?: DeezerErrorPayload;
}

export interface DeezerChartResponse {
  tracks?: DeezerListResponse<DeezerTrackRaw>;
  albums?: DeezerListResponse<DeezerAlbumRaw>;
  artists?: DeezerListResponse<DeezerArtistRaw>;
  playlists?: DeezerListResponse<DeezerPlaylistRaw>;
  error?: DeezerErrorPayload;
}
