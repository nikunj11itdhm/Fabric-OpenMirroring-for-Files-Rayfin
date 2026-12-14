export const POPUP_RELAY_RESPONSE_TYPE = 'msal:popup-relay-response:v1';
export const POPUP_CALLBACK_MESSAGE_TYPE = 'openmirroring:popup-callback:v1';

export type PopupRelayRequest =
  | { id: string; method: 'GET'; url: string }
  | {
      id: string;
      method: 'POST';
      action: string;
      fields: Record<string, string>;
    };

export interface PopupCallbackMessage {
  type: typeof POPUP_CALLBACK_MESSAGE_TYPE;
  id: string;
  payload: string;
}

export function popupResponseStorageKey(id: string): string {
  return `openmirroring.msal.popup.${id}`;
}

export function parsePopupRelayRequest(url: URL): PopupRelayRequest {
  const params = new URLSearchParams(url.hash.replace(/^#/, ''));
  const rawRequest = params.get('req');
  if (!rawRequest) {
    throw new Error('The Microsoft sign-in request was missing.');
  }

  const request = JSON.parse(rawRequest) as Partial<PopupRelayRequest>;
  if (typeof request.id !== 'string' || request.id.length === 0) {
    throw new Error('The Microsoft sign-in request ID was invalid.');
  }

  if (
    request.method === 'GET' &&
    typeof request.url === 'string' &&
    request.url.length > 0
  ) {
    return { id: request.id, method: 'GET', url: request.url };
  }

  if (
    request.method === 'POST' &&
    typeof request.action === 'string' &&
    request.action.length > 0 &&
    typeof request.fields === 'object' &&
    request.fields !== null
  ) {
    return {
      id: request.id,
      method: 'POST',
      action: request.action,
      fields: request.fields,
    };
  }

  throw new Error('The Microsoft sign-in request was invalid.');
}
