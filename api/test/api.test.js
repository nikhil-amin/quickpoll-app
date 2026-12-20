const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const request = require('supertest');

const { createApp } = require('../src/app');
const { Poll } = require('../src/models/poll');
const { Vote } = require('../src/models/vote');

// Needs a MongoDB to talk to. Start one with: docker run -d -p 27017:27017 mongo:8
const MONGO_URL = process.env.MONGO_TEST_URL || 'mongodb://127.0.0.1:27017/quickpoll-test';

const config = {
    ipHashSecret: 'test-secret-that-is-long-enough-for-the-check',
    votesPerNetwork: 3,
    createLimitPerHour: 1000,
    corsOrigins: ['http://localhost:3000'],
};
const app = createApp(config);

const VOTER_A = 'voter-aaaaaaaaaaaaaaaa';
const VOTER_B = 'voter-bbbbbbbbbbbbbbbb';

before(async () => {
    await mongoose.connect(MONGO_URL);
});

beforeEach(async () => {
    await mongoose.connection.db.dropDatabase();
    await Poll.syncIndexes();
    await Vote.syncIndexes();
});

after(async () => {
    await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
});

async function createPoll(overrides = {}) {
    const res = await request(app)
        .post('/api/polls')
        .send({ title: 'Lunch?', options: ['Dosa', 'Biryani', ''], expiresInHours: 24, ...overrides })
        .expect(201);
    return res.body;
}

function vote(code, optionId, voterId, ip = '203.0.113.7') {
    return request(app).post(`/api/polls/${code}/votes`).set('X-Forwarded-For', ip).send({ optionId, voterId });
}

test('health check reports the database', async () => {
    await request(app).get('/api/health').expect(200, { status: 'ok' });
});

test('creating a poll returns a short code and a creator key, and drops blank options', async () => {
    const { poll, creatorKey } = await createPoll();
    assert.match(poll.code, /^[A-Z2-9]{8}$/);
    assert.equal(typeof creatorKey, 'string');
    assert.deepEqual(poll.options.map((o) => o.text), ['Dosa', 'Biryani']);
    assert.equal(poll.status, 'open');
    assert.equal(poll.creatorKeyHash, undefined);
    const stored = await Poll.findOne({ code: poll.code }).select('+creatorKeyHash').lean();
    assert.notEqual(stored.creatorKeyHash, creatorKey);
});

test('a poll needs a question, 2 to 10 options and a listed expiry', async () => {
    let res = await request(app).post('/api/polls').send({ options: ['a', 'b'], expiresInHours: 1 }).expect(422);
    assert.ok(res.body.includes("The question can't be empty."));
    res = await request(app).post('/api/polls').send({ title: 'x', options: ['a'], expiresInHours: 1 }).expect(422);
    assert.ok(res.body.includes('A poll needs 2 to 10 options.'));
    await request(app).post('/api/polls').send({ title: 'x', options: Array(11).fill('a'), expiresInHours: 1 }).expect(422);
    await request(app).post('/api/polls').send({ title: 'x', options: ['a', 'b'], expiresInHours: 5 }).expect(422);
});

test('the code can be typed in any case, with spaces', async () => {
    const { poll } = await createPoll();
    const typed = `${poll.code.slice(0, 4).toLowerCase()} ${poll.code.slice(4)}`;
    const res = await request(app).get(`/api/polls/${encodeURIComponent(typed)}`).expect(200);
    assert.equal(res.body.poll.code, poll.code);
    await request(app).get('/api/polls/NOPE').expect(404);
});

test('a vote is counted on the server and remembered for that browser', async () => {
    const { poll } = await createPoll();
    const [dosa] = poll.options;
    const res = await vote(poll.code, dosa.id, VOTER_A).expect(201);
    assert.equal(res.body.myVote, dosa.id);
    assert.equal(res.body.poll.totalVotes, 1);
    assert.equal(res.body.poll.options[0].votes, 1);

    const read = await request(app).get(`/api/polls/${poll.code}?voter=${VOTER_A}`).expect(200);
    assert.equal(read.body.myVote, dosa.id);
    const other = await request(app).get(`/api/polls/${poll.code}?voter=${VOTER_B}`).expect(200);
    assert.equal(other.body.myVote, null);
});

test('the same browser cannot vote twice, even at the same moment', async () => {
    const { poll } = await createPoll();
    const [dosa, biryani] = poll.options;
    const results = await Promise.all([vote(poll.code, dosa.id, VOTER_A), vote(poll.code, biryani.id, VOTER_A)]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
    const read = await request(app).get(`/api/polls/${poll.code}`).expect(200);
    assert.equal(read.body.poll.totalVotes, 1);
});

test('votes cast at the same moment are all counted', async () => {
    const { poll } = await createPoll();
    const [dosa] = poll.options;
    const voters = Array.from({ length: 10 }, (_, i) => `voter-${String(i).padStart(16, '0')}`);
    await Promise.all(voters.map((v, i) => vote(poll.code, dosa.id, v, `198.51.100.${i}`).expect(201)));
    const read = await request(app).get(`/api/polls/${poll.code}`).expect(200);
    assert.equal(read.body.poll.options[0].votes, 10);
    assert.equal(read.body.poll.totalVotes, 10);
});

test('one network address can only cast so many votes in a poll', async () => {
    const { poll } = await createPoll();
    const id = poll.options[0].id;
    for (let i = 0; i < config.votesPerNetwork; i++) {
        await vote(poll.code, id, `voter-net-${String(i).padStart(12, '0')}`).expect(201);
    }
    await vote(poll.code, id, 'voter-net-one-too-many').expect(429);
    await vote(poll.code, id, 'voter-net-other-network', '192.0.2.50').expect(201);
});

test('a vote needs a real option and a voter id', async () => {
    const { poll } = await createPoll();
    const { poll: other } = await createPoll();
    await vote(poll.code, other.options[0].id, VOTER_A).expect(422);
    await vote(poll.code, { $ne: null }, VOTER_A).expect(422);
    await vote(poll.code, poll.options[0].id, 'short').expect(422);
});

test('votes are refused after the poll expires', async () => {
    const { poll } = await createPoll();
    await Poll.updateOne({ code: poll.code }, { expiresAt: new Date(Date.now() - 1000) });
    const res = await vote(poll.code, poll.options[0].id, VOTER_A).expect(409);
    assert.equal(res.body.poll.status, 'expired');
});

test('only the creator can close or delete a poll', async () => {
    const { poll, creatorKey } = await createPoll();
    await request(app).post(`/api/polls/${poll.code}/close`).expect(403);
    await request(app).post(`/api/polls/${poll.code}/close`).set('X-Creator-Key', 'wrong').expect(403);
    const closed = await request(app).post(`/api/polls/${poll.code}/close`).set('X-Creator-Key', creatorKey).expect(200);
    assert.equal(closed.body.poll.status, 'closed');
    await vote(poll.code, poll.options[0].id, VOTER_A).expect(409);

    await request(app).delete(`/api/polls/${poll.code}`).set('X-Creator-Key', 'wrong').expect(403);
    await request(app).delete(`/api/polls/${poll.code}`).set('X-Creator-Key', creatorKey).expect(204);
    await request(app).get(`/api/polls/${poll.code}`).expect(404);
});

test('nobody can change a poll through the vote or read routes', async () => {
    const { poll } = await createPoll();
    await request(app).put(`/api/polls/${poll.code}`).send({ totalVotes: 999 }).expect(404);
    await request(app).patch(`/api/polls/${poll.code}`).send({ title: 'hacked' }).expect(404);
    const read = await request(app).get(`/api/polls/${poll.code}`).expect(200);
    assert.equal(read.body.poll.title, 'Lunch?');
    assert.equal(read.body.poll.totalVotes, 0);
});

test('unknown addresses and broken JSON get clear answers', async () => {
    await request(app).get('/api/nope').expect(404);
    await request(app).post('/api/polls').set('Content-Type', 'application/json').send('{bad').expect(400);
});
