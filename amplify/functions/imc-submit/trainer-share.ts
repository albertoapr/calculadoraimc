import { createHash } from 'node:crypto'

type SharedTrainer = { name: string; slug: string; graduacao?: string; tagline?: string; aboutMe?: string; canBeHired?: boolean }
const redirectScript = "location.replace(document.getElementById('profile-link').href)"
const scriptHash = createHash('sha256').update(redirectScript).digest('base64')
export const sharePageHeaders = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'content-security-policy': "default-src 'none'; script-src 'sha256-" + scriptHash + "'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
}
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch))
export function publicSiteOrigin(configured?: string) {
  try {
    const origin = new URL(configured ?? '').origin
    if (origin === 'https://fitpeso.com.br' || origin === 'https://develop.fitpeso.com.br') return origin
  } catch { /* use the production origin only when configuration is missing */ }
  return 'https://fitpeso.com.br'
}
export function renderTrainerShare(trainer: SharedTrainer, siteOrigin: string, shareUrl: string) {
  if (!/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(trainer.slug)) throw new Error('Invalid slug')
  const origin = publicSiteOrigin(siteOrigin)
  const destination = origin + '/personal/' + encodeURIComponent(trainer.slug)
  const title = trainer.name.trim() + (trainer.graduacao === 'estagiario' ? ' — Estagiário de Educação Física' : ' — Personal Trainer') + ' | FitPeso'
  const description = (trainer.tagline?.trim() || trainer.aboutMe?.trim() || 'Conheça o perfil profissional na FitPeso.').replace(/\s+/g, ' ').slice(0, 180)
  const image = origin + '/fitpeso-share.jpg'
  return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, follow">' +
    '<title>' + escapeHtml(title) + '</title><meta name="description" content="' + escapeHtml(description) + '">' +
    '<link rel="canonical" href="' + escapeHtml(destination) + '">' +
    '<meta property="og:type" content="website"><meta property="og:site_name" content="FitPeso">' +
    '<meta property="og:title" content="' + escapeHtml(title) + '"><meta property="og:description" content="' + escapeHtml(description) + '">' +
    '<meta property="og:url" content="' + escapeHtml(shareUrl || destination) + '"><meta property="og:image" content="' + escapeHtml(image) + '">' +
    '<meta property="og:image:type" content="image/jpeg"><meta name="twitter:card" content="summary_large_image">' +
    '</head><body><h1>' + escapeHtml(title) + '</h1><p>' + escapeHtml(description) + '</p>' +
    '<a id="profile-link" href="' + escapeHtml(destination) + '">Abrir página profissional na FitPeso</a><script>' + redirectScript + '</script></body></html>'
}
