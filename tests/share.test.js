import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanLink, withoutSignInParts, tidyAddress } from '../src/share.js';

const loc = { origin: 'https://netthabelo03-arch.github.io', pathname: '/pluger/' };

test('a shared link is the app address and the screen, nothing about the person sharing', () => {
  assert.equal(cleanLink('#/shop/abc', loc), 'https://netthabelo03-arch.github.io/pluger/#/shop/abc');
  assert.equal(cleanLink('#/shop/abc?reference=pay_123', loc), 'https://netthabelo03-arch.github.io/pluger/#/shop/abc');
  assert.equal(cleanLink('', loc), 'https://netthabelo03-arch.github.io/pluger/#/');
  assert.equal(cleanLink('#access_token=xyz', loc), 'https://netthabelo03-arch.github.io/pluger/#/');
  const link = cleanLink('#/shop/abc', { ...loc, search: '?code=one-time-code', href: 'https://netthabelo03-arch.github.io/pluger/?code=one-time-code#/shop/abc' });
  assert.doesNotMatch(link, /code=|token|\?/);
});

test('the sign-in code is taken out of the address bar', () => {
  assert.equal(withoutSignInParts('https://x.co/pluger/?code=abc123#/shop/1'), 'https://x.co/pluger/#/shop/1');
  assert.equal(withoutSignInParts('https://x.co/pluger/?error=access_denied&error_description=expired#/'), 'https://x.co/pluger/#/');
  assert.equal(withoutSignInParts('https://x.co/pluger/?m=1&code=abc#/'), 'https://x.co/pluger/?m=1#/', 'other parts stay');
  assert.equal(withoutSignInParts('https://x.co/pluger/#access_token=aaa&refresh_token=bbb&type=recovery'), 'https://x.co/pluger/#/');
  assert.equal(withoutSignInParts('https://x.co/pluger/#/shop/1'), null, 'nothing to do');
  assert.equal(withoutSignInParts('https://x.co/pluger/#/orders/9?reference=pay_1'), null, 'a payment reference after the screen is left alone');
  const calls = [];
  const win = { location: { href: 'https://x.co/pluger/?code=abc#/' }, history: { state: null, replaceState: (...a) => calls.push(a[2]) } };
  assert.equal(tidyAddress(win), true);
  assert.deepEqual(calls, ['https://x.co/pluger/#/']);
});

test('no screen shares the address bar as it is', () => {
  for (const file of ['shop', 'live', 'activity', 'contacts', 'admin', 'run', 'special']) {
    const text = readFileSync(new URL(`../src/screens/${file}.js`, import.meta.url), 'utf8');
    assert.doesNotMatch(text, /(share|writeText)\([^)]*location\.href/, file);
    assert.doesNotMatch(text, /const url = window\.location\.href/, file);
  }
  assert.match(readFileSync(new URL('../src/app.js', import.meta.url), 'utf8'), /session = await currentSession\(\);\n\s+tidyAddress\(\);/);
  assert.match(readFileSync(new URL('../src/auth/client.js', import.meta.url), 'utf8'), /flowType: 'pkce'/, 'sign-in never puts a session in a link');
});
