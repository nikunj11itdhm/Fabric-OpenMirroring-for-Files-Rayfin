/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FABRIC_ENTRA_CLIENT_ID?: string;
  readonly VITE_FABRIC_ENTRA_TENANT_ID?: string;
  readonly VITE_TARGET_WORKSPACE_ID?: string;
  readonly VITE_MIRRORED_DATABASE_ID?: string;
  readonly VITE_LAKEHOUSE_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
