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
            contents:
              'export const app = { getPath: () => "." }; export const net = { fetch: async () => { throw new Error("stub"); } };',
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
  const artworkMod = await loadBundledTs(path.join(repoRoot, 'src', 'core', 'artwork-resolver.ts'));

  // 1. Жёсткая дисквалификация часового альбома (3988s) для трека длиной 240s
  const reqMountain = {
    trackId: 'deezer:999',
    title: 'The Mountain',
    artist: 'Gorillaz',
    album: 'The Mountain',
    durationSec: 240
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
      trackId: 'deezer:888',
      title: 'when you go',
      artist: 'Blurred Figures',
      durationSec: 185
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

  // 4. Проверка лёгких обложек по умолчанию (500px-85 вместо 1800px-100)
  const sampleUrl = 'https://e-cdns-images.dzcdn.net/images/cover/abc123/1000x1000-000000-80-0-0.jpg';
  const defaultHq = artworkMod.upgradeDeezerArtworkUrl(sampleUrl);
  const xlUrl = artworkMod.upgradeDeezerArtworkUrl(sampleUrl, 1000, 85);
  if (
    !defaultHq?.includes('500x500-000000-85-0-0.jpg') ||
    !xlUrl?.includes('1000x1000-000000-85-0-0.jpg')
  ) {
    return {
      status: 'FAIL',
      summary: 'upgradeDeezerArtworkUrl использует неверные размеры по умолчанию',
      details: [`defaultHq=${defaultHq}`, `xlUrl=${xlUrl}`]
    };
  }

  return {
    status: 'PASS',
    summary: `duration gate (${hourAlbumScore}), studio/indie (${studioScore}/${indieScore}) и 500px/1000px обложки в норме`
  };
}
