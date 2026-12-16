import path from 'node:path';
import esbuild from 'esbuild';

export const name = '09-stability-selftest';

async function loadBundledTs(entryPath) {
  const result = await esbuild.build({
    entryPoints: [entryPath],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    plugins: [
      {
        name: 'mock-electron',
        setup(build) {
          build.onResolve({ filter: /^electron$/ }, () => ({
            path: 'electron-stub',
            namespace: 'electron-stub'
          }));
          build.onLoad({ filter: /.*/, namespace: 'electron-stub' }, () => ({
            contents: [
              'export const app = { getPath: () => ".", getVersion: () => "0.2.0" };',
              'export const net = { fetch: async () => { throw new Error("stub"); } };',
              'export const safeStorage = { isEncryptionAvailable: () => false, encryptString: (s) => Buffer.from(s), decryptString: (b) => b.toString() };',
              'export const session = { defaultSession: { setProxy: async () => {}, closeAllConnections: async () => {} } };'
            ].join(' '),
            loader: 'js'
          }));
        }
      }
    ]
  });
  const code = result.outputFiles[0].text;
  return import(`data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`);
}

export async function run({ repoRoot }) {
  const innertubeMod = await loadBundledTs(path.join(repoRoot, 'electron', 'innertube-player.ts'));
  const streamResolverMod = await loadBundledTs(path.join(repoRoot, 'electron', 'stream-resolver.ts'));
  const artworkMod = await loadBundledTs(path.join(repoRoot, 'src', 'core', 'artwork-resolver.ts'));

  // 1. Жёсткая дисквалификация часового альбома (3988s) для трека длиной 240s
  const reqMountain = {
    trackId: 'ytm:test999',
    title: 'The Mountain',
    artist: 'Gorillaz',
    album: 'The Mountain',
    durationSec: 240,
    source: 'youtube'
  };

  const hourAlbumScore = innertubeMod.scoreStudioCandidate(
    {
      id: 'hour-vid',
      title: 'The Mountain',
      artist: 'Gorillaz',
      channel: 'Gorillaz - Topic',
      album: 'The Mountain',
      durationSec: 3988,
      isTopic: true,
      isYtmSong: true
    },
    reqMountain
  );

  if (hourAlbumScore > -5000) {
    return {
      status: 'FAIL',
      summary: `scoreStudioCandidate должен жёстко дисквалифицировать 3988s видео для 240s трека (получено ${hourAlbumScore})`,
      details: [`expected <= -5000, got ${hourAlbumScore}`]
    };
  }

  // 2. Студийная версия близкой длительности и инди-ролик без "- Topic" проходят отбор
  const studioScore = innertubeMod.scoreStudioCandidate(
    {
      id: 'studio-vid',
      title: 'The Mountain',
      artist: 'Gorillaz',
      channel: 'Gorillaz - Topic',
      album: 'The Mountain',
      durationSec: 241,
      isTopic: true,
      isYtmSong: true
    },
    reqMountain
  );

  const indieScore = innertubeMod.scoreStudioCandidate(
    {
      id: 'indie-vid',
      title: 'Blurred Figures - when you go',
      artist: 'Blurred Figures',
      channel: 'Blurred Figures',
      durationSec: 184,
      isTopic: false,
      isYtmSong: false
    },
    {
      trackId: 'ytm:test888',
      title: 'when you go',
      artist: 'Blurred Figures',
      durationSec: 185,
      source: 'youtube'
    }
  );

  if (studioScore <= 0 || indieScore <= 0) {
    return {
      status: 'FAIL',
      summary: 'Ошибка скоринга студийной или инди-версии',
      details: [`studioScore=${studioScore}, indieScore=${indieScore}`]
    };
  }

  // 3. Проверка маркеров сборников/полных альбомов в ANTI_STUDIO_KEYWORDS
  const requiredKeywords = ['full album', 'full lp', 'album stream', 'compilation', 'megamix', '1 hour'];
  const missingKeywords = requiredKeywords.filter(
    (kw) => !innertubeMod.ANTI_STUDIO_KEYWORDS.includes(kw)
  );
  if (missingKeywords.length > 0) {
    return {
      status: 'FAIL',
      summary: 'Отсутствуют маркеры сборников в ANTI_STUDIO_KEYWORDS',
      details: missingKeywords
    };
  }

  // 4. Проверка нормализации YTM обложек (из w60-h60 и s192 в 500px / 1000px без мыла)
  const sampleGoogleUrl =
    'https://yt3.googleusercontent.com/abc123=w60-h60-l90-rj';
  const samplePortraitUrl =
    'https://lh3.googleusercontent.com/xyz789=w60-h60-p-l90-rj';
  const samplePlaylistUrl =
    'https://yt3.ggpht.com/pl456=s192';

  const defaultHq = artworkMod.normalizeYtmArtworkUrl(sampleGoogleUrl);
  const portraitXl = artworkMod.normalizeYtmArtworkUrl(samplePortraitUrl, 1000);
  const plHq = artworkMod.normalizeYtmArtworkUrl(samplePlaylistUrl, 500);

  if (
    defaultHq !== 'https://yt3.googleusercontent.com/abc123=w500-h500-l90-rj' ||
    portraitXl !== 'https://lh3.googleusercontent.com/xyz789=w1000-h1000-p-l90-rj' ||
    plHq !== 'https://yt3.ggpht.com/pl456=s500'
  ) {
    return {
      status: 'FAIL',
      summary: 'normalizeYtmArtworkUrl неверно нормализует размеры обложек YTM',
      details: [`defaultHq=${defaultHq}`, `portraitXl=${portraitXl}`, `plHq=${plHq}`]
    };
  }

  // 5. Проверка инициализации ElectronStreamResolver
  if (typeof streamResolverMod.ElectronStreamResolver !== 'function') {
    return {
      status: 'FAIL',
      summary: 'ElectronStreamResolver не экспортирован из electron/stream-resolver.ts'
    };
  }

  return {
    status: 'PASS',
    summary: `duration gate (${hourAlbumScore}), studio/indie (${studioScore}/${indieScore}) и YTM 500px/1000px обложки в норме`
  };
}
