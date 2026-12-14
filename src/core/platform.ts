import type { PlatformBridge } from './types';

let activeBridge: PlatformBridge | null = null;

export function setPlatformBridge(bridge: PlatformBridge): void {
  activeBridge = bridge;
}

export function getPlatformBridge(): PlatformBridge {
  if (!activeBridge) {
    throw new Error('PlatformBridge не инициализирован. Вызовите setPlatformBridge() при запуске.');
  }
  return activeBridge;
}
