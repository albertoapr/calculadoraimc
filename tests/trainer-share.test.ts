import { test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { renderTrainerShare, publicSiteOrigin, sharePageHeaders } from '../amplify/functions/imc-submit/trainer-share'
import { trainerPublicPath } from '../src/utils/trainerPageLinks'

test('shared link has server-rendered personalized Open Graph and branch-correct destination', () => {
  const link = 'https://abc.execute-api.us-east-1.amazonaws.com/prod/api/trainers/share/ana-silva'
  const html = renderTrainerShare({ name: 'Ana Silva', slug: 'ana-silva', graduacao: 'graduado', tagline: 'Treine com foco' }, 'https://develop.fitpeso.com.br/', link)
  const dom = new JSDOM(html)
  try {
    const doc = dom.window.document
    const meta = (key: string) => doc.querySelector('meta[property="' + key + '"]')?.getAttribute('content')
    assert.equal(meta('og:title'), 'Ana Silva — Personal Trainer | FitPeso')
    assert.equal(meta('og:description'), 'Treine com foco')
    assert.equal(meta('og:url'), link)
    assert.equal(meta('og:image'), 'https://develop.fitpeso.com.br/fitpeso-share.jpg')
    assert.equal(doc.querySelector('#profile-link')?.getAttribute('href'), 'https://develop.fitpeso.com.br/personal/ana-silva')
    assert.match(sharePageHeaders['content-type'], /^text\/html/)
    assert.match(sharePageHeaders['content-security-policy'], /script-src 'sha256-/)
  } finally { dom.window.close() }
})
test('public profile metadata escapes user content and identifies interns', () => {
  const html = renderTrainerShare({ name: 'Ana & Silva', slug: 'ana-silva', graduacao: 'estagiario', tagline: '"><script>bad()</script>' }, 'https://evil.example/', '')
  const dom = new JSDOM(html)
  try {
    const doc = dom.window.document
    assert.equal(doc.querySelectorAll('script').length, 1)
    assert.match(doc.title, /Ana & Silva — Estagiário/)
    assert.equal(doc.querySelector('meta[property="og:description"]')?.getAttribute('content'), '"><script>bad()</script>')
    assert.equal(doc.querySelector('#profile-link')?.getAttribute('href'), 'https://fitpeso.com.br/personal/ana-silva')
  } finally { dom.window.close() }
  assert.equal(publicSiteOrigin('https://develop.fitpeso.com.br/'), 'https://develop.fitpeso.com.br')
  assert.throws(() => renderTrainerShare({ name: 'Ana', slug: '../other' }, 'https://fitpeso.com.br', ''))
})
test('only valid saved slugs produce links', () => {
  assert.equal(trainerPublicPath('ana-silva'), '/personal/ana-silva')
  for (const invalid of ['', 'ab', '../other', 'ana?token=123', 'Ana Silva', 'ana/other']) assert.equal(trainerPublicPath(invalid), '')
})
