// Små DOM-hjälpare. All användartext som hamnar i innerHTML går genom esc().
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const MAP: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => MAP[c]);
