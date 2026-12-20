const crypto = require('node:crypto');

// Poll codes are short enough to read out or type: 8 characters from an alphabet without
// look-alikes (no 0/O, 1/I/L). That is 32^8, about a trillion codes, so guessing one is hopeless.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 8;
const CODE_PATTERN = new RegExp(`^[${ALPHABET}]{${CODE_LENGTH}}$`);

function newPollCode() {
    let code = '';
    for (let i = 0; i < CODE_LENGTH; i++) code += ALPHABET[crypto.randomInt(ALPHABET.length)];
    return code;
}

/** Codes are typed by people, so case and spaces don't matter. Returns null for anything that can't be a code. */
function normalizeCode(value) {
    if (typeof value !== 'string') return null;
    const code = value.replace(/[\s-]/g, '').toUpperCase();
    return CODE_PATTERN.test(code) ? code : null;
}

/** The poll creator's key: shown to their browser once, stored only as a hash. */
function newCreatorKey() {
    return crypto.randomBytes(24).toString('base64url');
}

function hashKey(key) {
    return crypto.createHash('sha256').update(key).digest('hex');
}

function keyMatches(key, hash) {
    if (typeof key !== 'string' || !key || typeof hash !== 'string') return false;
    const a = Buffer.from(hashKey(key), 'hex');
    const b = Buffer.from(hash, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** A keyed hash of a network address, so votes can be capped per network without storing addresses. */
function hashNetwork(ip, secret) {
    return crypto.createHmac('sha256', secret).update(String(ip)).digest('base64url').slice(0, 22);
}

module.exports = { ALPHABET, CODE_LENGTH, newPollCode, normalizeCode, newCreatorKey, hashKey, keyMatches, hashNetwork };
