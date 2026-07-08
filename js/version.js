// Single source of truth for the displayed app version.
export const APP_VERSION = '2.1.0';

// Shown on the Backup screen next to the version. Keep in sync with
// CACHE_NAME in sw.js — the service worker is a classic (non-module)
// script and cannot import this file.
export const CACHE_LABEL = 'rft-cache-v4';
