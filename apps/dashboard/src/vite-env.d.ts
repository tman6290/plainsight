/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Origin of the observer app, for invite links. Defaults to the dashboard's own host on port 5173 in development. */
  readonly VITE_OBSERVER_ORIGIN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
