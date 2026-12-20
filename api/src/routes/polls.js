const express = require('express');
const mongoose = require('mongoose');
const { rateLimit } = require('express-rate-limit');

const { Poll, KEEP_AFTER_END_DAYS, EXPIRY_HOURS } = require('../models/poll');
const { Vote } = require('../models/vote');
const { newPollCode, normalizeCode, newCreatorKey, hashKey, keyMatches, hashNetwork } = require('../codes');

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const VOTER_ID = /^[A-Za-z0-9_-]{16,64}$/;

function deleteAtFor(endsAt) {
    return new Date(endsAt.getTime() + KEEP_AFTER_END_DAYS * DAY_MS);
}

function isObjectId(value) {
    return typeof value === 'string' && mongoose.isObjectIdOrHexString(value) && value.length === 24;
}

/** Finds the poll named in the address, or answers 404 and returns null. */
async function findPoll(req, res, { withKey = false } = {}) {
    const code = normalizeCode(req.params.code);
    const query = code ? Poll.findOne({ code }) : null;
    const poll = query ? await (withKey ? query.select('+creatorKeyHash') : query) : null;
    if (!poll) {
        res.status(404).json({ message: "That poll doesn't exist or has been deleted." });
        return null;
    }
    return poll;
}

async function myVoteIn(poll, voterId) {
    if (typeof voterId !== 'string' || !VOTER_ID.test(voterId)) return null;
    const vote = await Vote.findOne({ poll: poll._id, voterId }).lean();
    return vote ? vote.optionId.toString() : null;
}

module.exports = function pollRoutes(config) {
    const router = express.Router();

    const createLimiter = rateLimit({
        windowMs: HOUR_MS,
        limit: config.createLimitPerHour,
        standardHeaders: 'draft-8',
        legacyHeaders: false,
        message: { message: 'Too many polls from your network. Please try again in an hour.' },
    });

    // Create a poll. The creator key comes back once, and only its hash is kept.
    router.post('/', createLimiter, async (req, res) => {
        const body = req.body ?? {};
        const options = Array.isArray(body.options)
            ? body.options.filter((o) => typeof o === 'string' && o.trim()).map((text) => ({ text }))
            : [];
        const hours = Number(body.expiresInHours);
        if (!EXPIRY_HOURS.includes(hours)) {
            return res.status(422).json([`Pick how long the poll stays open: ${EXPIRY_HOURS.join(', ')} hours.`]);
        }
        const expiresAt = new Date(Date.now() + hours * HOUR_MS);
        const creatorKey = newCreatorKey();

        // A code clash is a one-in-a-trillion event, but a retry costs nothing.
        for (let attempt = 0; ; attempt++) {
            try {
                const poll = await Poll.create({
                    code: newPollCode(),
                    title: typeof body.title === 'string' ? body.title : undefined,
                    description: typeof body.description === 'string' ? body.description : '',
                    options,
                    expiresAt,
                    deleteAt: deleteAtFor(expiresAt),
                    creatorKeyHash: hashKey(creatorKey),
                });
                return res.status(201).json({ poll: poll.toPublic(), creatorKey });
            } catch (err) {
                if (err.code === 11000 && attempt < 4) continue;
                throw err;
            }
        }
    });

    // Read a poll and its results. With ?voter=<id>, also says which option that browser picked.
    router.get('/:code', async (req, res) => {
        const poll = await findPoll(req, res);
        if (!poll) return;
        res.set('Cache-Control', 'no-store');
        res.json({ poll: poll.toPublic(), myVote: await myVoteIn(poll, req.query.voter) });
    });

    // Vote. Counting happens here with an atomic $inc, never in the browser.
    router.post('/:code/votes', async (req, res) => {
        const poll = await findPoll(req, res);
        if (!poll) return;
        const { optionId, voterId } = req.body ?? {};

        if (!poll.isOpen()) {
            return res.status(409).json({ message: 'This poll has ended.', poll: poll.toPublic(), myVote: await myVoteIn(poll, voterId) });
        }
        if (typeof voterId !== 'string' || !VOTER_ID.test(voterId)) {
            return res.status(422).json(['Missing or invalid voter id.']);
        }
        if (!isObjectId(optionId) || !poll.options.some((o) => o._id.toString() === optionId)) {
            return res.status(422).json(["That option isn't part of this poll."]);
        }

        const network = hashNetwork(req.ip, config.ipHashSecret);
        const fromNetwork = await Vote.countDocuments({ poll: poll._id, network });
        if (fromNetwork >= config.votesPerNetwork) {
            return res.status(429).json({ message: 'Too many votes from your network in this poll.' });
        }

        let vote;
        try {
            vote = await Vote.create({ poll: poll._id, optionId, voterId, network, deleteAt: poll.deleteAt });
        } catch (err) {
            if (err.code !== 11000) throw err;
            return res.status(409).json({
                message: 'You already voted in this poll.',
                poll: poll.toPublic(),
                myVote: await myVoteIn(poll, voterId),
            });
        }

        const updated = await Poll.findOneAndUpdate(
            { _id: poll._id, 'options._id': optionId, closedAt: null, expiresAt: mongoose.trusted({ $gt: new Date() }) },
            { $inc: { 'options.$.votes': 1, totalVotes: 1 } },
            { returnDocument: 'after' },
        );
        if (!updated) {
            // The poll ended between the check above and now: take the vote back.
            await Vote.deleteOne({ _id: vote._id });
            const latest = await Poll.findById(poll._id);
            return res.status(409).json({ message: 'This poll has ended.', poll: latest?.toPublic() ?? null, myVote: null });
        }
        return res.status(201).json({ poll: updated.toPublic(), myVote: optionId });
    });

    function creatorOnly(handler) {
        return async (req, res) => {
            const poll = await findPoll(req, res, { withKey: true });
            if (!poll) return;
            if (!keyMatches(req.get('X-Creator-Key'), poll.creatorKeyHash)) {
                return res.status(403).json({ message: 'Only the person who made this poll can do that.' });
            }
            return handler(req, res, poll);
        };
    }

    // End voting early.
    router.post(
        '/:code/close',
        creatorOnly(async (req, res, poll) => {
            if (!poll.closedAt) {
                const now = new Date();
                poll.closedAt = now;
                poll.deleteAt = deleteAtFor(now);
                await poll.save();
            }
            res.json({ poll: poll.toPublic() });
        }),
    );

    // Delete the poll and its votes.
    router.delete(
        '/:code',
        creatorOnly(async (req, res, poll) => {
            await Vote.deleteMany({ poll: poll._id });
            await Poll.deleteOne({ _id: poll._id });
            res.status(204).end();
        }),
    );

    return router;
};
