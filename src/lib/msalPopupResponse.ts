export interface MsalPopupResponse {
  channelId: string;
  payload: string;
}

interface MsalLibraryState {
  id?: unknown;
  meta?: unknown;
}

function decodeBase64Url(value: string): string {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padding = '='.repeat((4 - (normalized.length % 4)) % 4);
  const bytes = Uint8Array.from(atob(normalized + padding), (character) =>
    character.charCodeAt(0)
  );

  return new TextDecoder().decode(bytes);
}

export function parseMsalPopupResponse(url: URL): MsalPopupResponse {
  const hashPayload = url.hash.startsWith('#') ? url.hash.slice(1) : url.hash;
  const queryPayload = url.search.startsWith('?')
    ? url.search.slice(1)
    : url.search;
  const hashParams = new URLSearchParams(hashPayload);
  const queryParams = new URLSearchParams(queryPayload);

  let payload: string;
  let params: URLSearchParams;
  if (hashParams.has('state') && queryParams.has('state')) {
    payload = `${queryPayload}&${hashPayload}`;
    params = new URLSearchParams(payload);
  } else if (queryParams.has('state')) {
    payload = queryPayload;
    params = queryParams;
  } else if (hashParams.has('state')) {
    payload = hashPayload;
    params = hashParams;
  } else {
    throw new Error('The Microsoft authentication response did not contain state.');
  }

  const encodedLibraryState = params.get('state')?.split('|', 1)[0];
  if (!encodedLibraryState) {
    throw new Error('The Microsoft authentication response state was empty.');
  }

  const libraryState = JSON.parse(
    decodeBase64Url(encodedLibraryState)
  ) as MsalLibraryState;
  if (
    typeof libraryState.id !== 'string' ||
    libraryState.id.length === 0 ||
    typeof libraryState.meta !== 'object' ||
    libraryState.meta === null
  ) {
    throw new Error('The Microsoft authentication response state was invalid.');
  }

  return { channelId: libraryState.id, payload };
}
