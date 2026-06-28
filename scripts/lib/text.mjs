export function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderInlineStrong(text) {
  const raw = String(text ?? '');
  const parts = raw.split('**');
  if (parts.length < 3) return escapeHtml(raw);

  return parts
    .map((part, idx) => {
      const escaped = escapeHtml(part);
      if (idx % 2 === 1) return `<strong>${escaped}</strong>`;
      return escaped;
    })
    .join('');
}

export function stripProtocol(url) {
  const u = String(url || '').trim();
  return u.replace(/^https?:\/\//i, '').replace(/\/$/, '');
}
