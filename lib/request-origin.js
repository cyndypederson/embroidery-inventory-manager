'use strict';

const cors = require('cors');

function requestOriginMiddleware(configuredUrls) {
    const allowedOrigins = new Set(configuredUrls.filter(Boolean).map(url => {
        const parsed = new URL(url);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
            throw new Error('Browser origins must use HTTP or HTTPS');
        }
        return parsed.origin;
    }));
    const corsHeaders = cors({ origin: true, credentials: true });

    return (req, res, next) => {
        const origin = req.get('Origin');
        if (!origin) return next();

        const sameOrigin = origin === `${req.protocol}://${req.get('Host')}`;
        if (!sameOrigin && !allowedOrigins.has(origin)) {
            return res.status(403).json({ error: 'Request origin is not allowed' });
        }
        return corsHeaders(req, res, next);
    };
}

module.exports = { requestOriginMiddleware };
