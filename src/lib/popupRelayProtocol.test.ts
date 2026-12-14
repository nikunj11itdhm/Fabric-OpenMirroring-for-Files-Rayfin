import { describe, expect, it } from 'vitest';

import {
  parsePopupRelayRequest,
  popupResponseStorageKey,
} from './popupRelayProtocol';

describe('popup relay protocol', () => {
  it('parses the MSAL GET relay request', () => {
    const request = encodeURIComponent(
      JSON.stringify({
        id: 'request-id',
        method: 'GET',
        url: 'https://login.microsoftonline.com/authorize',
      })
    );

    expect(
      parsePopupRelayRequest(
        new URL(`https://example.test/popup-relay.html#req=${request}`)
      )
    ).toEqual({
      id: 'request-id',
      method: 'GET',
      url: 'https://login.microsoftonline.com/authorize',
    });
  });

  it('uses a request-specific response key', () => {
    expect(popupResponseStorageKey('request-id')).toBe(
      'openmirroring.msal.popup.request-id'
    );
  });
});
