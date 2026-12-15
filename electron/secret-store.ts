/**
 * Безопасное зашифрованное хранилище секретов (deezerArl, hifiApiToken) поверх Electron safeStorage (DPAPI).
 * Расшифрованные значения никогда не передаются в renderer и не сохраняются в обычный settings.json.
 */
import { app, safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { SecretKeyName, SecretStatus } from '../src/core/types';

interface EncryptedSecretsPayload {
  deezerArl?: string;
  hifiApiToken?: string;
}

type SafeStorageAsyncApi = typeof safeStorage & {
  isAsyncEncryptionAvailable?: () => Promise<boolean>;
  encryptStringAsync?: (plainText: string) => Promise<Buffer>;
  decryptStringAsync?: (encrypted: Buffer) => Promise<{ shouldReEncrypt?: boolean; result: string }>;
};

export class SecretStore {
  private cachedSecrets: EncryptedSecretsPayload | null = null;
  private loaded = false;

  private getSecretsFilePath(): string {
    return path.join(app.getPath('userData'), 'secrets.enc');
  }

  async isEncryptionAvailable(): Promise<boolean> {
    const api = safeStorage as SafeStorageAsyncApi;
    if (typeof api.isAsyncEncryptionAvailable === 'function') {
      try {
        return await api.isAsyncEncryptionAvailable();
      } catch {
        // Fallback to synchronous availability check
      }
    }
    return safeStorage.isEncryptionAvailable();
  }

  private async encryptPayload(plainJson: string): Promise<Buffer> {
    const api = safeStorage as SafeStorageAsyncApi;
    if (typeof api.encryptStringAsync === 'function') {
      return await api.encryptStringAsync(plainJson);
    }
    return safeStorage.encryptString(plainJson);
  }

  private async decryptPayload(encrypted: Buffer): Promise<{
    result: string;
    shouldReEncrypt: boolean;
  }> {
    const api = safeStorage as SafeStorageAsyncApi;
    if (typeof api.decryptStringAsync === 'function') {
      const decrypted = await api.decryptStringAsync(encrypted);
      return {
        result: decrypted.result,
        shouldReEncrypt: Boolean(decrypted.shouldReEncrypt)
      };
    }
    return {
      result: safeStorage.decryptString(encrypted),
      shouldReEncrypt: false
    };
  }

  private async ensureLoaded(): Promise<EncryptedSecretsPayload> {
    if (this.loaded && this.cachedSecrets) {
      return this.cachedSecrets;
    }

    const filePath = this.getSecretsFilePath();
    if (!fs.existsSync(filePath)) {
      this.cachedSecrets = {};
      this.loaded = true;
      return this.cachedSecrets;
    }

    const available = await this.isEncryptionAvailable();
    if (!available) {
      this.cachedSecrets = {};
      this.loaded = true;
      return this.cachedSecrets;
    }

    try {
      const rawBuffer = fs.readFileSync(filePath);
      if (rawBuffer.length === 0) {
        this.cachedSecrets = {};
        this.loaded = true;
        return this.cachedSecrets;
      }

      const { result, shouldReEncrypt } = await this.decryptPayload(rawBuffer);
      const parsed = JSON.parse(result) as Partial<EncryptedSecretsPayload>;
      this.cachedSecrets = {
        ...(typeof parsed.deezerArl === 'string' && parsed.deezerArl.trim()
          ? { deezerArl: parsed.deezerArl.trim() }
          : {}),
        ...(typeof parsed.hifiApiToken === 'string' && parsed.hifiApiToken.trim()
          ? { hifiApiToken: parsed.hifiApiToken.trim() }
          : {})
      };
      this.loaded = true;

      if (shouldReEncrypt) {
        await this.persistSecrets(this.cachedSecrets);
      }
      return this.cachedSecrets;
    } catch {
      this.cachedSecrets = {};
      this.loaded = true;
      return this.cachedSecrets;
    }
  }

  private async persistSecrets(payload: EncryptedSecretsPayload): Promise<void> {
    const filePath = this.getSecretsFilePath();
    const hasAny = Boolean(payload.deezerArl || payload.hifiApiToken);

    if (!hasAny) {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
      return;
    }

    const available = await this.isEncryptionAvailable();
    if (!available) {
      throw new Error(
        'Системное шифрование Electron safeStorage (DPAPI) недоступно в текущей среде'
      );
    }

    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const encrypted = await this.encryptPayload(JSON.stringify(payload));
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, encrypted);
    fs.renameSync(tmpPath, filePath);
  }

  async getStatus(): Promise<SecretStatus> {
    const [encryptionAvailable, secrets] = await Promise.all([
      this.isEncryptionAvailable(),
      this.ensureLoaded()
    ]);

    return {
      hasDeezerArl: Boolean(secrets.deezerArl),
      hasHifiApiToken: Boolean(secrets.hifiApiToken),
      encryptionAvailable
    };
  }

  async getSecret(key: SecretKeyName): Promise<string | null> {
    const secrets = await this.ensureLoaded();
    const val = secrets[key];
    return typeof val === 'string' && val.trim().length > 0 ? val.trim() : null;
  }

  async setSecret(key: SecretKeyName, rawValue: string): Promise<SecretStatus> {
    const trimmed = rawValue.trim();
    if (!trimmed) {
      return this.clearSecret(key);
    }

    const current = { ...(await this.ensureLoaded()) };
    current[key] = trimmed;
    await this.persistSecrets(current);
    this.cachedSecrets = current;
    this.loaded = true;
    return this.getStatus();
  }

  async clearSecret(key: SecretKeyName): Promise<SecretStatus> {
    const current = { ...(await this.ensureLoaded()) };
    delete current[key];
    await this.persistSecrets(current);
    this.cachedSecrets = current;
    this.loaded = true;
    return this.getStatus();
  }
}

export const secretStore = new SecretStore();
