/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Full URL of the API including /api, for production builds. Unset in development. */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
