import { parseMsalPopupResponse } from '@/lib/msalPopupResponse';
import {
  POPUP_CALLBACK_MESSAGE_TYPE,
  popupResponseStorageKey,
  type PopupCallbackMessage,
} from '@/lib/popupRelayProtocol';

const status = document.getElementById('status');

try {
  const response = parseMsalPopupResponse(new URL(window.location.href));
  const channel = new BroadcastChannel(response.channelId);
  const broadcastMessage = { v: 1, payload: response.payload };
  const callbackMessage: PopupCallbackMessage = {
    type: POPUP_CALLBACK_MESSAGE_TYPE,
    id: response.channelId,
    payload: response.payload,
  };

  window.history.replaceState(
    null,
    '',
    `${window.location.origin}${window.location.pathname}`
  );

  localStorage.setItem(
    popupResponseStorageKey(response.channelId),
    response.payload
  );
  channel.postMessage(broadcastMessage);
  window.opener?.postMessage(callbackMessage, window.location.origin);

  if (status) status.textContent = 'Microsoft sign-in completed. Finishing connection...';

  window.setTimeout(() => {
    channel.close();
    window.close();
  }, 5_000);
} catch (error) {
  if (status) {
    status.textContent =
      error instanceof Error
        ? `Microsoft sign-in could not complete: ${error.message}`
        : 'Microsoft sign-in could not complete.';
  }
}
