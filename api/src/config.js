const fs = require('node:fs');
const path = require('node:path');

// Load api/.env when it exists. Real environment variables win.
const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

function required(name) {
    const value = process.env[name];
    if (!value) {
        throw new Error(`Missing required environment variable ${name}. See api/.env.example.`);
    }
    return value;
}

function load() {
    const ipHashSecret = required('IP_HASH_SECRET');
    if (ipHashSecret.length < 32) {
        throw new Error('IP_HASH_SECRET must be at least 32 characters long.');
    }
    return {
        port: Number(process.env.PORT) || 3001,
        mongoUrl: required('MONGO_URL'),
        ipHashSecret,
        votesPerNetwork: Number(process.env.VOTES_PER_NETWORK) || 50,
        createLimitPerHour: Number(process.env.CREATE_LIMIT_PER_HOUR) || 30,
        corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000')
            .split(',')
            .map((origin) => origin.trim())
            .filter(Boolean),
    };
}

module.exports = { load };
