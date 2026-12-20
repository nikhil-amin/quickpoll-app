const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const mongoose = require('mongoose');

const pollRoutes = require('./routes/polls');

// Never let request data be read as a MongoDB query operator such as {"$ne": null}.
mongoose.set('sanitizeFilter', true);
mongoose.set('strictQuery', true);

function createApp(config) {
    const app = express();

    app.disable('x-powered-by');
    // API Gateway adds the visitor's address to X-Forwarded-For, so trust exactly one hop.
    app.set('trust proxy', 1);
    app.use(helmet());
    app.use(cors({ origin: config.corsOrigins, allowedHeaders: ['Content-Type', 'X-Creator-Key'] }));
    app.use(express.json({ limit: '20kb' }));

    app.get('/api/health', (req, res) => {
        const up = mongoose.connection.readyState === 1;
        res.status(up ? 200 : 503).json({ status: up ? 'ok' : 'db-down' });
    });
    app.use('/api/polls', pollRoutes(config));

    app.use('/api', (req, res) => res.status(404).json({ message: 'Not found.' }));

    // Express 5 sends errors from async handlers here.
    // eslint-disable-next-line no-unused-vars
    app.use((err, req, res, next) => {
        if (err instanceof mongoose.Error.ValidationError) {
            return res.status(422).json([...new Set(Object.values(err.errors).map((e) => e.message))]);
        }
        if (err instanceof mongoose.Error.CastError) {
            return res.status(422).json([`Invalid value for ${err.path}.`]);
        }
        if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') {
            return res.status(400).json({ message: 'Invalid request body.' });
        }
        console.error(err);
        return res.status(500).json({ message: 'Something went wrong. Please try again.' });
    });

    return app;
}

module.exports = { createApp };
