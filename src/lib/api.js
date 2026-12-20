// Talks to the QuickPoll API (api/ in this repo). Everything here runs in the browser.

const API_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/+$/, '');

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_PATTERN = new RegExp(`^[${CODE_ALPHABET}]{8}$`);

/** Poll codes are typed by people, so case, spaces and dashes don't matter. Returns null if it can't be a code. */
export function normalizeCode(value) {
  const code = String(value ?? '').replace(/[\s-]/g, '').toUpperCase();
  return CODE_PATTERN.test(code) ? code : null;
}

/** Turns a pasted poll link or a typed code into a code. */
export function codeFromInput(value) {
  const text = String(value ?? '').trim();
  const fromLink = text.match(/\/poll\/([^/?#]+)/);
  return normalizeCode(fromLink ? fromLink[1] : text);
}

export function pollPath(code) {
  return `/poll/${code}`;
}

/** A random id kept in this browser, so the API can tell whether this browser has voted. */
export function getVoterId() {
  const key = 'quickpoll.voterId';
  let id = localStorage.getItem(key);
  if (!id) {
    id = crypto.randomUUID().replaceAll('-', '');
    localStorage.setItem(key, id);
  }
  return id;
}

/** The secret that lets this browser close or delete a poll it made. The API only keeps its hash. */
export function getCreatorKey(code) {
  return localStorage.getItem(`quickpoll.creator.${code}`);
}

function saveCreatorKey(code, key) {
  localStorage.setItem(`quickpoll.creator.${code}`, key);
}

function forgetCreatorKey(code) {
  localStorage.removeItem(`quickpoll.creator.${code}`);
}

export class ApiError extends Error {
  constructor(status, body) {
    const message = Array.isArray(body) ? body.join(' ') : body?.message || 'Something went wrong. Please try again.';
    super(message);
    this.status = status;
    this.body = body;
  }
}

async function call(path, { method = 'GET', body, headers = {} } = {}) {
  let res;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(0, { message: "Can't reach QuickPoll right now. Check your connection and try again." });
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

export async function createPoll({ title, description, options, expiresInHours }) {
  const data = await call('/api/polls', { method: 'POST', body: { title, description, options, expiresInHours } });
  saveCreatorKey(data.poll.code, data.creatorKey);
  return data.poll;
}

export function getPoll(code) {
  return call(`/api/polls/${code}?voter=${encodeURIComponent(getVoterId())}`);
}

export function vote(code, optionId) {
  return call(`/api/polls/${code}/votes`, { method: 'POST', body: { optionId, voterId: getVoterId() } });
}

export function closePoll(code) {
  return call(`/api/polls/${code}/close`, { method: 'POST', headers: { 'X-Creator-Key': getCreatorKey(code) ?? '' } });
}

export async function deletePoll(code) {
  await call(`/api/polls/${code}`, { method: 'DELETE', headers: { 'X-Creator-Key': getCreatorKey(code) ?? '' } });
  forgetCreatorKey(code);
}
