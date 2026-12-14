import { describe, expect, it } from 'vitest';

import { parseMsalPopupResponse } from './msalPopupResponse';

function encodeBase64Url(value: string): string {
  return btoa(value).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

describe('parseMsalPopupResponse', () => {
  it('extracts the relay channel and preserves the raw response payload', () => {
    const state = encodeBase64Url(
      JSON.stringify({
        id: 'relay-request-id',
        meta: { interactionType: 'popup' },
      })
    );
    const response = parseMsalPopupResponse(
      new URL(`https://example.test/auth-callback.html?code=abc&state=${state}`)
    );

    expect(response).toEqual({
      channelId: 'relay-request-id',
      payload: `code=abc&state=${state}`,
    });
  });

  it('rejects responses without an MSAL state value', () => {
    expect(() =>
      parseMsalPopupResponse(
        new URL('https://example.test/auth-callback.html?code=abc')
      )
    ).toThrow('did not contain state');
  });
});
