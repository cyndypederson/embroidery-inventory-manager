'use strict';

const crypto = require('node:crypto');
const express = require('express');
const bcrypt = require('bcrypt');
const { syncTransaction } = require('./sync/transaction');

const invitationLifetime = 24 * 60 * 60 * 1000;
const feedbackKinds = new Set(['problem', 'suggestion']);
const feedbackAreas = new Set(['sign-in', 'projects', 'sales', 'patterns', 'other']);
const hash = token => crypto.createHash('sha256').update(token).digest('hex');
const approvedUsername = value => typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{2,39}$/.test(value);

function betaTestRouter({ databaseContext, requireAdmin, requireAccount, allowInvitations }) {
    const router = express.Router();

    function respond(handler) {
        return async (req, res) => {
            try {
                const context = await databaseContext();
                if (!context) return res.status(503).json({ error: 'TEST database is unavailable' });
                return await handler(req, res, context);
            } catch (error) {
                if (error.code === 11000) return res.status(409).json({ error: 'An account or invitation already exists' });
                console.error('Beta TEST request failed:', error.name);
                return res.status(500).json({ error: 'The TEST request could not be completed' });
            }
        };
    }

    router.post('/invites', requireAdmin, respond(async (req, res, { database }) => {
        if (!allowInvitations) return res.status(403).json({ error: 'Hosted invitation issuance is disabled' });
        const { username } = req.body || {};
        if (!approvedUsername(username) || username === (process.env.ADMIN_USERNAME || 'admin').toLowerCase()) {
            return res.status(400).json({ error: 'Choose a TEST username with 3–40 letters, digits, dashes or underscores' });
        }
        if (await database.collection('users').findOne({ username }, { projection: { _id: 1 } })) {
            return res.status(409).json({ error: 'An account already exists' });
        }
        const token = crypto.randomBytes(32).toString('hex');
        const expiresAt = new Date(Date.now() + invitationLifetime);
        // One active invitation per name. Reissuing an expired invitation invalidates its token.
        await database.collection('betaInvites').updateOne(
            { _id: username, expiresAt: { $lte: new Date() } },
            { $set: { tokenHash: hash(token), expiresAt } },
            { upsert: true }
        );
        res.status(201).json({ username, token, expiresAt });
    }));

    router.post('/register', respond(async (req, res, { database, client }) => {
        const { username, token, password } = req.body || {};
        if (!approvedUsername(username) || typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)
            || typeof password !== 'string' || password.length < 12 || Buffer.byteLength(password) > 72) {
            return res.status(400).json({ error: 'Enter a valid invitation and a password of at least 12 characters and at most 72 bytes' });
        }
        const invitations = database.collection('betaInvites');
        const match = () => ({ _id: username, tokenHash: hash(token), expiresAt: { $gt: new Date() } });
        if (!(await invitations.findOne(match(), { projection: { _id: 1 } }))) {
            return res.status(400).json({ error: 'Invitation is invalid, expired or used' });
        }
        const passwordHash = await bcrypt.hash(password, 12);
        const registered = await syncTransaction(client, async session => {
            const invitation = await invitations.findOneAndDelete(match(), { session });
            if (!invitation) return false;
            await database.collection('users').insertOne({ username, passwordHash, createdAt: new Date() }, { session });
            return true;
        });
        if (!registered) return res.status(400).json({ error: 'Invitation is invalid, expired or used' });
        res.status(201).json({ success: true });
    }));

    router.post('/feedback', requireAccount, respond(async (req, res, { database }) => {
        const { kind, area, message, account } = req.body || {};
        if (account !== req.session.username) {
            return res.status(409).json({ error: 'The signed-in account changed. Sign in again before sending feedback.' });
        }
        if (!feedbackKinds.has(kind) || !feedbackAreas.has(area)
            || typeof message !== 'string' || !message.trim() || message.length > 3000) {
            return res.status(400).json({ error: 'Select a feedback type and area and enter up to 3,000 characters' });
        }
        const revision = process.env.APP_BUILD_REVISION;
        await database.collection('betaFeedback').insertOne({
            kind, area, message: message.trim(), createdAt: new Date(),
            environment: 'test', version: require('../package.json').version,
            ...(typeof revision === 'string' && /^[a-f0-9]{7,40}$/.test(revision) ? { build: revision } : {})
        });
        res.status(201).json({ success: true });
    }));

    router.get('/feedback', requireAdmin, respond(async (_, res, { database }) => {
        res.json(await database.collection('betaFeedback').find({}).sort({ createdAt: -1 }).limit(100).toArray());
    }));

    return router;
}

module.exports = { betaTestRouter };
