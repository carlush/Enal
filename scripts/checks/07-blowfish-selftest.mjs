import fs from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';

export const name = '07-blowfish-selftest';

export async function run({ repoRoot }) {
  const blowfishPath = path.join(repoRoot, 'electron', 'blowfish.ts');
  if (!fs.existsSync(blowfishPath)) {
    return {
      status: 'FAIL',
      summary: 'Файл electron/blowfish.ts не найден'
    };
  }

  const tsCode = fs.readFileSync(blowfishPath, 'utf8');
  const jsCode = esbuild.transformSync(tsCode, { loader: 'ts', format: 'esm' }).code;
  const modUrl = `data:text/javascript;base64,${Buffer.from(jsCode, 'utf8').toString('base64')}`;
  const mod = await import(modUrl);

  // Тест-вектор 1: базовый стандартный вектор Шнайера (нулевой ключ + нулевой блок)
  const v1Cipher = mod.encryptBlowfishCbc(Buffer.alloc(8, 0), Buffer.alloc(8, 0), Buffer.alloc(8, 0));
  const v1Hex = Buffer.from(v1Cipher).toString('hex');
  if (v1Hex !== '4ef997456198dd78') {
    return {
      status: 'FAIL',
      summary: 'Провален базовый вектор Blowfish ECB',
      details: [`Ожидалось 4ef997456198dd78, получено ${v1Hex}`]
    };
  }

  // Тест-вектор 2: официальный CBC тест-вектор ("7654321 Now is the time for ")
  const key2 = Buffer.from('0123456789abcdeff0e1d2c3b4a59687', 'hex');
  const iv2 = Buffer.from('fedcba9876543210', 'hex');
  const plain2 = Buffer.from(
    '37363534333231204e6f77206973207468652074696d6520666f722000000000',
    'hex'
  );
  const expectedCipher2 = '6b77b4d63006dee605b156e27403979358deb9e7154616d959f1652bd5ff92cc';
  const actualCipher2 = Buffer.from(mod.encryptBlowfishCbc(plain2, key2, iv2)).toString('hex');
  const actualPlain2 = mod.decryptBlowfishCbc(Buffer.from(expectedCipher2, 'hex'), key2, iv2);

  if (actualCipher2 !== expectedCipher2 || !Buffer.from(actualPlain2).equals(plain2)) {
    return {
      status: 'FAIL',
      summary: 'Провален официальный тест-вектор Blowfish-CBC',
      details: [`encrypt=${actualCipher2}, expected=${expectedCipher2}`]
    };
  }

  // Тест-вектор 3: генерация ключа Deezer MD5 XOR и расшифровка чанка 2048 байт (индекс % 3 === 0)
  const dzKey = mod.computeDeezerBlowfishKey('3135556');
  const rawChunk = Buffer.alloc(2048);
  for (let i = 0; i < 2048; i += 1) rawChunk[i] = (i * 7 + 3) & 0xff;
  const encChunk = mod.encryptBlowfishCbc(rawChunk, dzKey, mod.DEEZER_BF_IV);
  const decChunk0 = mod.decryptDeezerChunk(encChunk, 0, dzKey);
  const passChunk1 = mod.decryptDeezerChunk(encChunk, 1, dzKey);
  const partialTail = encChunk.subarray(0, 512);
  const passTail = mod.decryptDeezerChunk(partialTail, 3, dzKey);

  if (
    !Buffer.from(decChunk0).equals(rawChunk) ||
    !Buffer.from(passChunk1).equals(encChunk) ||
    !Buffer.from(passTail).equals(partialTail)
  ) {
    return {
      status: 'FAIL',
      summary: 'Провалена проверка дешифрования чанков Deezer (index % 3 === 0)'
    };
  }

  return {
    status: 'PASS',
    summary: 'Pure-TS Blowfish-CBC (векторы Шнайера + чанки Deezer 2048 B) без ошибок'
  };
}
