const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const { loadSecrets } = require('../src/secrets');

// Needs a MongoDB, like api.test.js. Start one with: docker run -d -p 27017:27017 mongo:8
const MONGO_URL = process.env.MONGO_TEST_URL || 'mongodb://127.0.0.1:27017/quickpoll-test';

// An API Gateway HTTP API (payload 2.0) event, the shape Lambda receives in production.
function httpEvent(method, path, { headers = {}, body } = {}) {
    return {
        version: '2.0',
        routeKey: '$default',
        rawPath: path,
        rawQueryString: '',
        headers: {
            host: 'abc123.execute-api.ap-southeast-2.amazonaws.com',
            'x-forwarded-for': '203.0.113.7',
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
            ...headers,
        },
        requestContext: {
            http: { method, path, protocol: 'HTTP/1.1', sourceIp: '203.0.113.7', userAgent: 'test' },
            requestId: 'test-request',
            stage: '$default',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        isBase64Encoded: false,
    };
}

let handler;

before(() => {
    process.env.MONGO_URL = MONGO_URL;
    process.env.IP_HASH_SECRET = 'test-secret-that-is-long-enough-for-the-check';
    process.env.CORS_ORIGINS = 'https://quickpoll.example.com';
    delete process.env.SSM_PARAMETER_PATH;
    ({ handler } = require('../src/lambda'));
});

after(async () => {
    await mongoose.connection.db?.dropDatabase();
    await mongoose.disconnect();
});

test('lambda handler answers the health check', async () => {
    const res = await handler(httpEvent('GET', '/api/health'), {});
    assert.equal(res.statusCode, 200);
    assert.deepEqual(JSON.parse(res.body), { status: 'ok' });
});

test('lambda handler creates a poll and reuses one MongoDB connection', async () => {
    const connection = mongoose.connection;
    const res = await handler(
        httpEvent('POST', '/api/polls', { body: { title: 'Tea or coffee?', options: ['Tea', 'Coffee'], expiresInHours: 1 } }),
        {},
    );
    assert.equal(res.statusCode, 201);
    assert.match(JSON.parse(res.body).poll.code, /^[A-Z2-9]{8}$/);
    assert.equal(mongoose.connection, connection);
    assert.equal(mongoose.connection.readyState, 1);
});

test('lambda handler only allows the configured site in CORS', async () => {
    const ok = await handler(httpEvent('GET', '/api/health', { headers: { origin: 'https://quickpoll.example.com' } }), {});
    assert.equal(ok.headers['access-control-allow-origin'], 'https://quickpoll.example.com');
    const other = await handler(httpEvent('GET', '/api/health', { headers: { origin: 'https://evil.example.com' } }), {});
    assert.equal(other.headers['access-control-allow-origin'], undefined);
});

test('secrets load from Parameter Store without overriding local settings', async () => {
    process.env.LOCAL_ONLY = 'from-env';
    const pages = [
        { Parameters: [{ Name: '/quickpoll/LOCAL_ONLY', Value: 'from-ssm' }, { Name: '/quickpoll/NEW_ONE', Value: 'a' }], NextToken: 't' },
        { Parameters: [{ Name: '/quickpoll/SECOND_PAGE', Value: 'b' }] },
    ];
    const loaded = await loadSecrets({ path: '/quickpoll/', fetchPage: async (token) => pages[token ? 1 : 0] });
    assert.deepEqual(loaded, ['NEW_ONE', 'SECOND_PAGE']);
    assert.equal(process.env.LOCAL_ONLY, 'from-env');
    assert.equal(process.env.SECOND_PAGE, 'b');
});
