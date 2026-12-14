import {
  BrowserAuthError,
  InteractionRequiredAuthError,
  PublicClientApplication,
  type AccountInfo,
} from '@azure/msal-browser';

import { readEntraConfig } from '@/config/fabric';

const STORAGE_SCOPES = ['https://storage.azure.com/user_impersonation'];

let pcaPromise: Promise<PublicClientApplication> | null = null;
let account: AccountInfo | null = null;
let interactiveTokenPromise: Promise<string> | null = null;

function authCallbackUri(): string {
  return new URL('/auth-callback.html', window.location.origin).toString();
}

function popupRelayUri(): string {
  return new URL('/popup-relay.html', window.location.origin).toString();
}

async function getClient(): Promise<PublicClientApplication> {
  if (!pcaPromise) {
    const { clientId, tenantId } = readEntraConfig();
    const client = new PublicClientApplication({
      auth: {
        clientId,
        authority: `https://login.microsoftonline.com/${tenantId}`,
        redirectUri: authCallbackUri(),
        popupRelayUri: popupRelayUri(),
      },
      cache: { cacheLocation: 'sessionStorage' },
      system: { popupBridgeTimeout: 300_000 },
    });

    pcaPromise = client.initialize().then(() => {
      account = client.getAllAccounts()[0] ?? null;
      return client;
    });
  }

  return pcaPromise;
}

export async function initializeStorageAuth(): Promise<void> {
  await getClient();
}

function describeAuthError(error: unknown): Error {
  if (!(error instanceof Error)) {
    return new Error('OneLake sign-in failed. Try again from the Connect OneLake button.');
  }

  const detail = `${error.name} ${error.message}`;
  if (
    error instanceof BrowserAuthError &&
    (detail.includes('popup_window_error') ||
      detail.includes('empty_window_error') ||
      detail.includes('monitor_window_timeout'))
  ) {
    return new Error(
      'The Microsoft sign-in popup was blocked or closed. Allow popups for app.fabric.microsoft.com and try Connect OneLake again.'
    );
  }
  if (detail.includes('interaction_in_progress')) {
    return new Error(
      'A previous Microsoft sign-in is still open. Close that popup and click Connect OneLake again.'
    );
  }
  if (detail.includes('user_cancelled')) {
    return new Error(
      'Microsoft sign-in closed before OneLake authorization completed. Keep both authentication windows open until they close automatically.'
    );
  }
  if (detail.includes('AADSTS50011')) {
    return new Error(
      `The Entra SPA redirect URI is not registered. Add ${authCallbackUri()} to the app registration's SPA redirect URIs.`
    );
  }
  if (
    detail.includes('AADSTS65001') ||
    detail.includes('consent_required') ||
    detail.includes('AADSTS65004')
  ) {
    return new Error(
      'Azure Storage consent is missing. Grant the app registration the delegated Azure Storage user_impersonation permission and tenant admin consent.'
    );
  }

  return new Error(`OneLake sign-in failed: ${error.message}`);
}

export async function acquireStorageToken(options: {
  interactive: boolean;
  loginHint?: string;
}): Promise<string> {
  const client = await getClient();

  try {
    if (!account && options.loginHint) {
      const result = await client.ssoSilent({
        scopes: STORAGE_SCOPES,
        loginHint: options.loginHint,
        redirectUri: authCallbackUri(),
      });
      account = result.account;
      return result.accessToken;
    }

    if (account) {
      try {
        const result = await client.acquireTokenSilent({
          scopes: STORAGE_SCOPES,
          account,
          redirectUri: authCallbackUri(),
        });
        account = result.account;
        return result.accessToken;
      } catch (error) {
        if (!(error instanceof InteractionRequiredAuthError)) throw error;
      }
    }
  } catch (error) {
    if (
      !(error instanceof InteractionRequiredAuthError) &&
      !(error instanceof BrowserAuthError)
    ) {
      throw describeAuthError(error);
    }
  }

  if (!options.interactive) {
    throw new Error('Connect to OneLake before publishing files.');
  }

  if (!interactiveTokenPromise) {
    interactiveTokenPromise = client
      .acquireTokenPopup({
        scopes: STORAGE_SCOPES,
        loginHint: options.loginHint,
        prompt: 'select_account',
        redirectUri: authCallbackUri(),
        overrideInteractionInProgress: true,
      })
      .then((result) => {
        account = result.account;
        return result.accessToken;
      })
      .catch((error: unknown) => {
        throw describeAuthError(error);
      })
      .finally(() => {
        interactiveTokenPromise = null;
      });
  }

  return interactiveTokenPromise;
}

export function disconnectStorageAccount(): void {
  account = null;
  pcaPromise = null;
  interactiveTokenPromise = null;
}
