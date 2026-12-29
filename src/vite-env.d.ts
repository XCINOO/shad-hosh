/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the Shad Hosh AI backend (no trailing slash). Empty/undefined = demo mode. */
  readonly VITE_AI_API_BASE_URL?: string;
  readonly VITE_BACKEND_MODE?: 'mock' | 'api';
  readonly VITE_API_BASE_URL?: string;
}
