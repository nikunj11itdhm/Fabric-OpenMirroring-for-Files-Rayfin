function readRequiredEnv(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(`Fabric resource configuration is missing ${name}.`);
  }

  return value;
}

export const FABRIC_RESOURCES = {
  workspaceId: readRequiredEnv(
    'VITE_TARGET_WORKSPACE_ID',
    import.meta.env.VITE_TARGET_WORKSPACE_ID
  ),
  mirroredDatabaseId: readRequiredEnv(
    'VITE_MIRRORED_DATABASE_ID',
    import.meta.env.VITE_MIRRORED_DATABASE_ID
  ),
  lakehouseId: readRequiredEnv(
    'VITE_LAKEHOUSE_ID',
    import.meta.env.VITE_LAKEHOUSE_ID
  ),
} as const;

export const FABRIC_LINKS = {
  mirroredDatabase: `https://app.fabric.microsoft.com/groups/${FABRIC_RESOURCES.workspaceId}/mirroreddatabases/${FABRIC_RESOURCES.mirroredDatabaseId}?experience=fabric-developer`,
  lakehouse: `https://app.fabric.microsoft.com/groups/${FABRIC_RESOURCES.workspaceId}/lakehouses/${FABRIC_RESOURCES.lakehouseId}?experience=fabric-developer`,
} as const;

export function readEntraConfig(): { clientId: string; tenantId: string } {
  const clientId = import.meta.env.VITE_FABRIC_ENTRA_CLIENT_ID;
  const tenantId = import.meta.env.VITE_FABRIC_ENTRA_TENANT_ID;

  if (!clientId || !tenantId) {
    throw new Error(
      'OneLake sign-in is not configured. Set VITE_FABRIC_ENTRA_CLIENT_ID and VITE_FABRIC_ENTRA_TENANT_ID.'
    );
  }

  return { clientId, tenantId };
}
