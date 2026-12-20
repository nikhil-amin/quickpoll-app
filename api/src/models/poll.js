const mongoose = require('mongoose');

// How long a poll stays in the database after it ends, so its results can still be read.
// MongoDB deletes it after that (TTL index), which keeps the free Atlas cluster's 512 MB in check.
const KEEP_AFTER_END_DAYS = 30;
const EXPIRY_HOURS = [1, 6, 24, 168, 720];

const optionSchema = new mongoose.Schema({
    text: {
        type: String,
        trim: true,
        required: [true, "An option can't be empty."],
        maxlength: [200, 'Keep each option under 200 characters.'],
    },
    votes: { type: Number, default: 0, min: 0 },
});

const pollSchema = new mongoose.Schema(
    {
        code: { type: String, required: true, unique: true },
        title: {
            type: String,
            trim: true,
            required: [true, "The question can't be empty."],
            maxlength: [200, 'Keep the question under 200 characters.'],
        },
        description: {
            type: String,
            trim: true,
            default: '',
            maxlength: [1000, 'Keep the description under 1000 characters.'],
        },
        options: {
            type: [optionSchema],
            validate: {
                validator: (options) => options.length >= 2 && options.length <= 10,
                message: 'A poll needs 2 to 10 options.',
            },
        },
        totalVotes: { type: Number, default: 0, min: 0 },
        expiresAt: { type: Date, required: true },
        closedAt: { type: Date, default: null },
        deleteAt: { type: Date, required: true },
        creatorKeyHash: { type: String, required: true, select: false },
    },
    { timestamps: true },
);

pollSchema.index({ deleteAt: 1 }, { expireAfterSeconds: 0 });

pollSchema.methods.isOpen = function isOpen(now = new Date()) {
    return !this.closedAt && this.expiresAt > now;
};

/** What anyone may see about a poll. */
pollSchema.methods.toPublic = function toPublic(now = new Date()) {
    return {
        code: this.code,
        title: this.title,
        description: this.description,
        options: this.options.map((o) => ({ id: o._id.toString(), text: o.text, votes: o.votes })),
        totalVotes: this.totalVotes,
        expiresAt: this.expiresAt.toISOString(),
        closedAt: this.closedAt ? this.closedAt.toISOString() : null,
        status: this.closedAt ? 'closed' : this.expiresAt <= now ? 'expired' : 'open',
        createdAt: this.createdAt?.toISOString(),
    };
};

module.exports = {
    Poll: mongoose.models.Poll || mongoose.model('Poll', pollSchema),
    KEEP_AFTER_END_DAYS,
    EXPIRY_HOURS,
};
