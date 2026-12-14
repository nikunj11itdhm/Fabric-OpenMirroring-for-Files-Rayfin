import {
  POPUP_CALLBACK_MESSAGE_TYPE,
  POPUP_RELAY_RESPONSE_TYPE,
  parsePopupRelayRequest,
  popupResponseStorageKey,
  type PopupCallbackMessage,
} from '@/lib/popupRelayProtocol';

const button = document.getElementById('continue') as HTMLButtonElement | null;
const status = document.getElementById('status');
const RELAY_TIMEOUT_MS = 300_000;

function openPostRequest(
  request: Extract<
    ReturnType<typeof parsePopupRelayRequest>,
    { method: 'POST' }
  >
): Window | null {
  const popup = window.open(
    'about:blank',
    'msalPopupRelayChild',
    'width=520,height=640,scrollbars=yes'
  );
  if (!popup) return null;

  const form = popup.document.createElement('form');
  form.method = 'POST';
  form.action = request.action;
  for (const [name, value] of Object.entries(request.fields)) {
    const input = popup.document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }
  popup.document.body.appendChild(form);
  form.submit();

  return popup;
}

button?.addEventListener(
  'click',
  () => {
    button.disabled = true;
    if (status) status.textContent = 'Opening Microsoft sign-in...';

    try {
      const request = parsePopupRelayRequest(new URL(window.location.href));
      const opener = window.opener;
      if (!opener) throw new Error('The Fabric app connection was lost.');

      window.history.replaceState(
        null,
        '',
        `${window.location.origin}${window.location.pathname}`
      );

      const storageKey = popupResponseStorageKey(request.id);
      localStorage.removeItem(storageKey);
      let settled = false;

      const finish = (payload: string) => {
        if (settled) return;
        settled = true;
        window.clearInterval(storagePoll);
        window.clearTimeout(timeout);
        window.removeEventListener('message', onMessage);
        localStorage.removeItem(storageKey);
        opener.postMessage(
          { type: POPUP_RELAY_RESPONSE_TYPE, id: request.id, payload },
          window.location.origin
        );
        if (status) status.textContent = 'OneLake authorization completed.';
        window.setTimeout(() => window.close(), 250);
      };

      const onMessage = (event: MessageEvent<PopupCallbackMessage>) => {
        if (
          event.origin === window.location.origin &&
          event.data?.type === POPUP_CALLBACK_MESSAGE_TYPE &&
          event.data.id === request.id
        ) {
          finish(event.data.payload);
        }
      };
      window.addEventListener('message', onMessage);

      const storagePoll = window.setInterval(() => {
        const payload = localStorage.getItem(storageKey);
        if (payload) finish(payload);
      }, 100);

      const timeout = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        window.clearInterval(storagePoll);
        window.removeEventListener('message', onMessage);
        localStorage.removeItem(storageKey);
        button.disabled = false;
        if (status) {
          status.textContent =
            'Microsoft sign-in timed out. Close this window and try again.';
        }
      }, RELAY_TIMEOUT_MS);

      const childPopup =
        request.method === 'GET'
          ? window.open(
              request.url,
              'msalPopupRelayChild',
              'width=520,height=640,scrollbars=yes'
            )
          : openPostRequest(request);

      if (!childPopup) {
        settled = true;
        window.clearInterval(storagePoll);
        window.clearTimeout(timeout);
        window.removeEventListener('message', onMessage);
        throw new Error(
          'The Microsoft sign-in popup was blocked. Allow popups and try again.'
        );
      }
    } catch (error) {
      button.disabled = false;
      if (status) {
        status.textContent =
          error instanceof Error
            ? `Unable to continue: ${error.message}`
            : 'Unable to continue to Microsoft sign-in.';
      }
    }
  },
  { once: true }
);
