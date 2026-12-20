const mongoose = require('mongoose');

// One document per vote. The unique index on (poll, voterId) is what stops a browser voting twice,
// even when two requests arrive at the same moment on different Lambda instances.
const voteSchema = new mongoose.Schema(
    {
        poll: { type: mongoose.Schema.Types.ObjectId, ref: 'Poll', required: true },
        optionId: { type: mongoose.Schema.Types.ObjectId, required: true },
        voterId: { type: String, required: true },
        network: { type: String, required: true },
        deleteAt: { type: Date, required: true },
    },
    { timestamps: { createdAt: true, updatedAt: false } },
);

voteSchema.index({ poll: 1, voterId: 1 }, { unique: true });
voteSchema.index({ poll: 1, network: 1 });
voteSchema.index({ deleteAt: 1 }, { expireAfterSeconds: 0 });

module.exports = { Vote: mongoose.models.Vote || mongoose.model('Vote', voteSchema) };
