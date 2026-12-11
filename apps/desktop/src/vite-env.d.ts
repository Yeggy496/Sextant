/// <reference types="vite/client" />
import type { SextantBridge } from '../electron/preload.js';

declare global {
  interface Window {
    sextant: SextantBridge;
  }
}
