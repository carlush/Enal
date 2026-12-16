import path from 'node:path';
import esbuild from 'esbuild';

export const name = '08-discography-selftest';

async function loadBundledTs(entryPath) {
  const result = await esbuild.build({
    entryPoints: [entryPath],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral'
  });
  const code = result.outputFiles[0].text;
  return import(`data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`);
}

export async function run({ repoRoot }) {
  const searchMod = await loadBundledTs(path.join(repoRoot, 'src', 'core', 'search-ranking.ts'));
  const discoMod = await loadBundledTs(path.join(repoRoot, 'src', 'core', 'discography.ts'));

  // 1. Проверка computeTopResult: артист / трек / альбом
  const fakeResults = {
    artists: [
      { id: 'a-obscure', sourceId: '2', providerId: 'ytm', name: 'Michael Jackson', fans: 12 },
      { id: 'a-mj', sourceId: '259', providerId: 'ytm', name: 'Michael Jackson', fans: 13367427 }
    ],
    tracks: [
      {
        id: 't-billie',
        sourceId: '10',
        providerId: 'ytm',
        title: 'Billie Jean',
        artist: 'Michael Jackson',
        durationSec: 294,
        rank: 950000
      },
      {
        id: 't-smooth',
        sourceId: '11',
        providerId: 'ytm',
        title: 'Smooth Criminal (2012 Remaster)',
        artist: 'Michael Jackson',
        durationSec: 258,
        rank: 900000
      }
    ],
    albums: [
      {
        id: 'al-ram',
        sourceId: '20',
        providerId: 'ytm',
        title: 'Random Access Memories',
        artist: 'Daft Punk',
        releaseDate: '2013-05-17',
        fans: 450000
      }
    ]
  };

  const topArtist = searchMod.computeTopResult('Michael Jackson', fakeResults);
  if (!topArtist || topArtist.kind !== 'artist' || topArtist.item.id !== 'a-mj') {
    return {
      status: 'FAIL',
      summary: 'computeTopResult не выбрал популярного артиста для "Michael Jackson"',
      details: [JSON.stringify(topArtist)]
    };
  }

  const topTrack = searchMod.computeTopResult('Smooth Criminal', fakeResults);
  if (!topTrack || topTrack.kind !== 'track' || topTrack.item.id !== 't-smooth') {
    return {
      status: 'FAIL',
      summary: 'computeTopResult не выбрал трек для "Smooth Criminal"',
      details: [JSON.stringify(topTrack)]
    };
  }

  const topAlbum = searchMod.computeTopResult('Random Access Memories', fakeResults);
  if (!topAlbum || topAlbum.kind !== 'album' || topAlbum.item.id !== 'al-ram') {
    return {
      status: 'FAIL',
      summary: 'computeTopResult не выбрал альбом для "Random Access Memories"',
      details: [JSON.stringify(topAlbum)]
    };
  }

  // 2. Проверка normalizeAlbumGroupKey и deduplicateAlbums на Deluxe/Remaster/Anniversary дублях
  const sampleAlbums = [
    { id: '1', sourceId: '1', providerId: 'ytm', title: 'Thriller 25 Super Deluxe Edition', artist: 'Michael Jackson', releaseDate: '2008-02-08', recordType: 'album', fans: 130000 },
    { id: '2', sourceId: '2', providerId: 'ytm', title: 'Thriller', artist: 'Michael Jackson', releaseDate: '1983-08-01', recordType: 'album', fans: 400000 },
    { id: '3', sourceId: '3', providerId: 'ytm', title: 'Thriller 40', artist: 'Michael Jackson', releaseDate: '2022-11-18', recordType: 'album', fans: 16000 },
    { id: '4', sourceId: '4', providerId: 'ytm', title: 'Bad (Remastered)', artist: 'Michael Jackson', releaseDate: '2012-09-17', recordType: 'album', fans: 136000 },
    { id: '5', sourceId: '5', providerId: 'ytm', title: 'Bad 25th Anniversary', artist: 'Michael Jackson', releaseDate: '2012-09-17', recordType: 'album', fans: 200000 },
    { id: '6', sourceId: '6', providerId: 'ytm', title: 'Plastic Beach', artist: 'Gorillaz', releaseDate: '2010-03-03', recordType: 'album', fans: 250000 },
    { id: '7', sourceId: '7', providerId: 'ytm', title: 'Plastic Beach (Deluxe Version)', artist: 'Gorillaz', releaseDate: '2010-03-03', recordType: 'album', fans: 90000 }
  ];

  const deduped = discoMod.deduplicateAlbums(sampleAlbums);
  if (deduped.length !== 3) {
    return {
      status: 'FAIL',
      summary: `deduplicateAlbums должен вернуть 3 группы, получено ${deduped.length}`,
      details: deduped.map((a) => `${a.title} (editions=${a.editions?.length ?? 1})`)
    };
  }

  const thrillerGroup = deduped.find((a) => a.canonicalGroupTitle === 'thriller');
  if (!thrillerGroup || thrillerGroup.id !== '2' || (thrillerGroup.editions?.length ?? 0) !== 3) {
    return {
      status: 'FAIL',
      summary: 'Некорректная склейка изданий Thriller',
      details: [JSON.stringify(thrillerGroup)]
    };
  }

  // 3. Проверка classifyAlbumCategory на сборниках, EP и концертных/ремикс релизах
  const catEss = discoMod.classifyAlbumCategory({ id: 'c1', sourceId: 'c1', providerId: 'ytm', title: 'The Essential Michael Jackson', artist: 'Michael Jackson', recordType: 'album' });
  const catNum = discoMod.classifyAlbumCategory({ id: 'c2', sourceId: 'c2', providerId: 'ytm', title: 'Number Ones', artist: 'Michael Jackson', recordType: 'album' });
  const catDs = discoMod.classifyAlbumCategory({ id: 'c3', sourceId: 'c3', providerId: 'ytm', title: 'D-Sides', artist: 'Gorillaz', recordType: 'album' });
  const catEp = discoMod.classifyAlbumCategory({ id: 'c4', sourceId: 'c4', providerId: 'ytm', title: 'Meanwhile EP', artist: 'Gorillaz', recordType: 'ep' });
  const catRemix = discoMod.classifyAlbumCategory(
    { id: 'c5', sourceId: 'c5', providerId: 'ytm', title: 'Blood on the Dance Floor: HIStory in the Mix', artist: 'Michael Jackson', recordType: 'album' },
    { primaryType: 'Album', secondaryTypes: ['Remix'] }
  );

  if (
    catEss !== 'compilation' ||
    catNum !== 'compilation' ||
    catDs !== 'compilation' ||
    catEp !== 'single' ||
    catRemix !== 'live_remix'
  ) {
    return {
      status: 'FAIL',
      summary: 'Ошибка классификации категорий дискографии',
      details: [`ess=${catEss}, num=${catNum}, ds=${catDs}, ep=${catEp}, remix=${catRemix}`]
    };
  }

  return {
    status: 'PASS',
    summary: 'search-ranking (artist/track/album) и discography (склейка изданий + классификация) без ошибок'
  };
}
