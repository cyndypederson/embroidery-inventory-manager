const express = require('express');
const { requestOriginMiddleware } = require('./lib/request-origin');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const MongoStore = require('connect-mongo').default;
const { MongoClient, ObjectId } = require('mongodb');

const { accountTestEnabled, requireLocalDevConfig, hostedTestConfig, verifyHostedTestDatabase } = require('./lib/account-test-config');
const localEntrypoint = require.main === module && process.env.VERCEL !== '1';
require('dotenv').config(localEntrypoint ? { path: path.join(__dirname, '.env.dev') } : undefined);

const app = express();
const PORT = process.env.PORT || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';

if (IS_PRODUCTION) {
    app.set('trust proxy', 1);
}

// MongoDB connection
// SECURITY: Credentials must be in environment variables only
const HOSTED_TEST = hostedTestConfig(process.env);
const MONGODB_URI = HOSTED_TEST?.uri || process.env.MONGODB_URI;
const DB_NAME = HOSTED_TEST?.database || process.env.DB_NAME || 'embroidery_inventory';
const ACCOUNT_TEST = Boolean(HOSTED_TEST) || accountTestEnabled(process.env);
if (localEntrypoint && !ACCOUNT_TEST) requireLocalDevConfig(process.env);
const TENANT_ID = process.env.TENANT_ID || 'embroidery';
const PARTNER_USERNAME = process.env.PARTNER_USERNAME || 'akeeler';
const MULTI_USER_ENABLED = TENANT_ID === 'knitting' || ACCOUNT_TEST;
const IS_KNITTING_TENANT = TENANT_ID === 'knitting' || DB_NAME === 'knitting_inventory';
let db;
let mongoClient;
let connectionPromise;

const ALL_TABS = ['projects', 'inventory', 'customers', 'wip', 'completed', 'sales', 'reports', 'data'];
const { getSyncMeta, syncMetaResponse } = require('./lib/sync/meta');
const { applyPatch } = require('./lib/sync/patch');
const { requireBaseRevision } = require('./lib/sync/transaction');
const { readSnapshot, writeSnapshot, replaceCollections } = require('./lib/sync/snapshot');

const SESSION_SECRET = process.env.SESSION_SECRET;
if (!SESSION_SECRET || (IS_PRODUCTION && SESSION_SECRET.trim().length < 32)) {
    throw new Error('Configure a dedicated SESSION_SECRET before startup (at least 32 characters in production)');
}

if (IS_PRODUCTION && !process.env.ADMIN_PASSWORD) {
    console.warn('⚠️ ADMIN_PASSWORD unset — admin login disabled until set in Vercel env.');
}

function getTenantConfig() {
    const enabledTabsRaw = process.env.ENABLED_TABS;
    const enabledTabs = enabledTabsRaw
        ? enabledTabsRaw.split(',').map(t => t.trim()).filter(Boolean)
        : ALL_TABS;

    return {
        tenantId: TENANT_ID,
        appTitle: process.env.APP_TITLE || 'CyndyP StitchCraft Inventory Management',
        enabledTabs,
        defaultShopCustomer: process.env.DEFAULT_SHOP_CUSTOMER || '',
        hideTags: process.env.HIDE_TAGS === 'true' || IS_KNITTING_TENANT,
        multiUserEnabled: MULTI_USER_ENABLED,
        partnerUsername: PARTNER_USERNAME,
        knittingSiteUrl: process.env.KNITTING_SITE_URL || '',
        embroiderySiteUrl: process.env.EMBROIDERY_SITE_URL || 'https://embroidery-inventory-manager.vercel.app/'
    };
}

function isAdminCredential(username, password) {
    const adminUser = process.env.ADMIN_USERNAME || 'admin';
    const adminPass = process.env.ADMIN_PASSWORD;
    if (!adminPass) return false;
    return username === adminUser && password === adminPass;
}

function isSessionAuthenticated(req) {
    return !!(req.session && req.session.authenticated === true);
}

function requireSessionAuth(req, res, next) {
    if (isSessionAuthenticated(req)) {
        return next();
    }
    res.status(401).json({ error: 'Authentication required', message: 'You must be logged in to perform this action' });
}

function requireBusinessSession(req, res, next) {
    return requireSessionAuth(req, res, () => {
        if (ACCOUNT_TEST && (req.session.isDbUser !== true || !/^[a-f0-9]{24}$/.test(req.session.accountId))) {
            return res.status(403).json({ error: 'Account access required' });
        }
        return next();
    });
}

async function connectToBusinessDatabase(req) {
    const database = await connectToDatabase();
    if (!database || !ACCOUNT_TEST) return database;
    return mongoClient.db(`${DB_NAME}_${req.session.accountId}`);
}

function requireAdminSession(req, res, next) {
    if (!isSessionAuthenticated(req)) {
        return res.status(401).json({ error: 'Authentication required' });
    }
    const adminUser = process.env.ADMIN_USERNAME || 'admin';
    if (req.session.isDbUser !== false || req.session.username !== adminUser) {
        return res.status(403).json({ error: 'Admin access required' });
    }
    next();
}

async function findUserByUsername(username) {
    const database = await connectToDatabase();
    if (!database) return null;
    return database.collection('users').findOne({ username: username.toLowerCase() });
}

async function verifyUserPassword(username, password) {
    const user = await findUserByUsername(username);
    if (!user || !user.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) return null;
    return user;
}

async function hashPassword(password) {
    return bcrypt.hash(password, 10);
}

function hashSetupToken(token) {
    return crypto.createHash('sha256').update(token).digest('hex');
}

function saveSession(req) {
    return new Promise((resolve, reject) => {
        req.session.save((err) => {
            if (err) reject(err);
            else resolve();
        });
    });
}

async function sendLoginSuccess(req, res, { username, isDbUser, accountId }) {
    await new Promise((resolve, reject) => {
        req.session.regenerate(error => error ? reject(error) : resolve());
    });
    Object.assign(req.session, { authenticated: true, username, isDbUser });
    if (accountId) req.session.accountId = accountId;
    try {
        await saveSession(req);
    } catch (error) {
        req.session.destroy(() => {});
        throw error;
    }
    return res.json({ success: true, message: 'Login successful', username, isDbUser });
}

if (!MONGODB_URI) {
    console.error('❌ CRITICAL: MONGODB_URI environment variable is not set!');
    console.error('Please set MONGODB_URI in your .env file or environment variables.');
    process.exit(1);
}

// Connect to MongoDB (lazy connection)
function connectToDatabase() {
    if (connectionPromise) return connectionPromise;
    if (db) return Promise.resolve(db);
    connectionPromise = openDatabaseConnection().finally(() => { connectionPromise = undefined; });
    return connectionPromise;
}

async function openDatabaseConnection() {
    const client = new MongoClient(MONGODB_URI, {
        serverSelectionTimeoutMS: 5000,
        connectTimeoutMS: 5000
    });
    try {
        console.log('🔄 Attempting to connect to MongoDB...');
        await client.connect();
        const database = client.db(DB_NAME);
        if (HOSTED_TEST) await verifyHostedTestDatabase(database, HOSTED_TEST.marker);
        mongoClient = client;
        db = database;
        console.log('✅ Connected to MongoDB Atlas');
        
        // Initialize collections with sample data if empty
        if (!ACCOUNT_TEST && !localEntrypoint) await initializeCollections();
        return db;
    } catch (error) {
        logServerError('❌ MongoDB connection error:', error);
        await client.close();
        return null;
    }
}

// Initialize collections with sample data
async function initializeCollections() {
    try {
        if (IS_KNITTING_TENANT) {
            await initializeKnittingDefaults();
            return;
        }

        // Check if inventory collection is empty
        const inventoryCount = await db.collection('inventory').countDocuments();
        if (inventoryCount === 0) {
            // Load sample data from files
            const fs = require('fs');
            const inventoryPath = path.join(__dirname, 'data', 'inventory.json');
            const customersPath = path.join(__dirname, 'data', 'customers.json');
            const salesPath = path.join(__dirname, 'data', 'sales.json');
            if (fs.existsSync(inventoryPath)) {
                const inventoryData = JSON.parse(fs.readFileSync(inventoryPath, 'utf8'));
                await db.collection('inventory').insertMany(inventoryData);
                console.log('📦 Loaded inventory sample data');
            }
            
            if (fs.existsSync(customersPath)) {
                const customersData = JSON.parse(fs.readFileSync(customersPath, 'utf8'));
                await db.collection('customers').insertMany(customersData);
                console.log('👥 Loaded customers sample data');
            }
            
            if (fs.existsSync(salesPath)) {
                const salesData = JSON.parse(fs.readFileSync(salesPath, 'utf8'));
                await db.collection('sales').insertMany(salesData);
                console.log('💰 Loaded sales sample data');
            }
            
        }
    } catch (error) {
        logServerError('Error initializing collections:', error);
    }
}

async function initializeKnittingDefaults() {
    try {
        const config = getTenantConfig();
        const customersCount = await db.collection('customers').countDocuments();
        if (customersCount === 0 && config.defaultShopCustomer) {
            await db.collection('customers').insertOne({
                name: config.defaultShopCustomer,
                contact: '',
                location: '',
                dateAdded: new Date().toISOString(),
                status: 'active'
            });
            console.log(`👥 Knitting default shop customer: ${config.defaultShopCustomer}`);
        }
        console.log('🧶 Knitting tenant initialized (empty inventory, no sample seed data)');
    } catch (error) {
        logServerError('Error initializing knitting defaults:', error);
    }
}

const ALLOWED_CORS_ORIGINS = [
    'https://embroidery-inventory-manager.vercel.app',
    process.env.EMBROIDERY_SITE_URL,
    process.env.KNITTING_SITE_URL,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null
].filter(Boolean);

const loginRateLimit = new Map();
const LOGIN_RATE_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_RATE_MAX = 30;

function checkLoginRateLimit(req) {
    const ip = req.ip || req.headers['x-forwarded-for'] || 'unknown';
    const key = String(ip).split(',')[0].trim();
    const now = Date.now();
    let entry = loginRateLimit.get(key);
    if (!entry || now > entry.resetAt) {
        entry = { count: 0, resetAt: now + LOGIN_RATE_WINDOW_MS };
    }
    entry.count += 1;
    loginRateLimit.set(key, entry);
    return entry.count <= LOGIN_RATE_MAX;
}

const MIN_PARTNER_PASSWORD_LENGTH = 8;

// Middleware
if (HOSTED_TEST) {
    const testHost = new URL(HOSTED_TEST.origin).host;
    app.use((req, res, next) => {
        if (req.get('Host') !== testHost) return res.sendStatus(404);
        res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        return next();
    });
}
app.use(requestOriginMiddleware(HOSTED_TEST ? [HOSTED_TEST.origin] : ALLOWED_CORS_ORIGINS));
app.use(express.json({ limit: '50mb' })); // Increase payload limit
app.use(express.urlencoded({ limit: '50mb', extended: true })); // Add URL encoded support

// Session middleware — MongoDB store so sessions survive Vercel serverless restarts
const session = require('express-session');
function sessionMiddleware(connection) {
    return session({
        ...(HOSTED_TEST ? { name: '__Host-embroidery-test' } : {}),
        secret: SESSION_SECRET,
        resave: false,
        saveUninitialized: false,
        rolling: true,
        store: MongoStore.create({
            ...connection,
            dbName: DB_NAME,
            collectionName: 'sessions',
            ttl: 24 * 60 * 60
        }),
        cookie: {
            secure: IS_PRODUCTION,
            httpOnly: true,
            sameSite: 'lax',
            maxAge: 24 * 60 * 60 * 1000
        }
    });
}

if (HOSTED_TEST) {
    let hostedSession;
    app.use(async (req, res, next) => {
        try {
            if (!hostedSession) {
                if (!(await connectToDatabase())) return res.status(503).json({ error: 'TEST is unavailable' });
                hostedSession ||= sessionMiddleware({ client: mongoClient });
            }
            return hostedSession(req, res, next);
        } catch (error) {
            next(error);
        }
    });
} else {
    app.use(sessionMiddleware({ mongoUrl: MONGODB_URI }));
}

// NUCLEAR CACHE CONTROL - Force no caching whatsoever
app.use((req, res, next) => {
    // Force no cache for all files to prevent version mismatches
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate, max-age=0, private, no-transform');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Last-Modified', new Date().toUTCString());
    res.setHeader('ETag', `"${Date.now()}-${Math.random()}"`);
    res.setHeader('Vary', '*');
    res.setHeader('Surrogate-Control', 'no-store');
    res.setHeader('X-Accel-Expires', '0');
    res.setHeader('X-Cache', 'MISS');
    res.setHeader('X-Cache-Lookup', 'MISS');
    
    // Add timestamp to all responses
    res.locals.timestamp = Date.now();
    res.locals.random = Math.random().toString(36).substring(7);
    
    next();
});

if (ACCOUNT_TEST) {
    // The legacy UI caches by deployment. Keep it out of the account TEST until
    // its draft and browser storage paths are scoped to the authenticated account.
    app.use('/api/users', (_, res) => res.sendStatus(404));
    app.get('/', (_, res) => res.sendFile(path.join(__dirname, 'beta-test', 'index.html')));
    app.get('/beta-test/app.js', (_, res) => res.sendFile(path.join(__dirname, 'beta-test', 'app.js')));
    app.use('/api/beta', require('./lib/beta-test').betaTestRouter({
        allowInvitations: !HOSTED_TEST,
        requireAdmin: requireAdminSession,
        requireAccount: requireBusinessSession,
        async databaseContext() {
            const database = await connectToDatabase();
            return database && { database, client: mongoClient };
        }
    }));
} else {
    app.use(require('./lib/public-assets'));
}

// Version check endpoint for debugging
app.get('/version.json', (req, res) => {
    const packageJson = require('./package.json');
    res.json({
        version: packageJson.version,
        timestamp: new Date().toISOString(),
        build: process.env.VERCEL_GIT_COMMIT_SHA || 'local',
        environment: process.env.NODE_ENV || 'development'
    });
});


// A cached MongoDB connection alone does not establish readiness.
app.get('/health', async (_, res) => {
    try {
        const database = await connectToDatabase();
        if (database) {
            await database.command({ ping: 1 }, { timeoutMS: 2000 });
            return res.json({ status: 'OK', timestamp: new Date().toISOString(), database: 'Connected' });
        }
    } catch (error) {
        logServerError('database-health', error);
    }
    return res.status(503).json({
        status: 'Unavailable', timestamp: new Date().toISOString(), database: 'Disconnected'
    });
});

// Tenant configuration (public)
app.get('/api/config', (req, res) => {
    res.json(getTenantConfig());
});

// Authentication endpoints
app.get('/api/auth/status', (req, res) => {
    const config = getTenantConfig();
    res.json({
        authenticated: isSessionAuthenticated(req),
        username: req.session && req.session.username,
        authEnabled: true,
        isDbUser: !!(req.session && req.session.isDbUser),
        multiUserEnabled: config.multiUserEnabled,
        partnerUsername: config.partnerUsername
    });
});

app.post('/api/login', async (req, res) => {
    const { username, password } = req.body || {};
    if (typeof username !== 'string' || !username || typeof password !== 'string' || !password) {
        return res.status(400).json({ success: false, message: 'Username and password are required' });
    }
    if (!checkLoginRateLimit(req)) {
        return res.status(429).json({ success: false, message: 'Too many login attempts. Try again later.' });
    }

    try {
        if (isAdminCredential(username, password)) {
            return await sendLoginSuccess(req, res, { username, isDbUser: false });
        }

        if (MULTI_USER_ENABLED) {
            const user = await verifyUserPassword(username, password);
            if (user && (!ACCOUNT_TEST || user._id instanceof ObjectId)) {
                return await sendLoginSuccess(req, res, {
                    username: username.toLowerCase(),
                    isDbUser: true,
                    accountId: ACCOUNT_TEST ? user._id.toHexString() : undefined
                });
            }
        }

        res.status(401).json({ success: false, message: 'Invalid username or password' });
    } catch (error) {
        logServerError('Login error:', error);
        res.status(500).json({ success: false, message: 'Login failed' });
    }
});

app.post('/api/change-password', requireSessionAuth, async (req, res) => {
    if (!req.session.isDbUser) {
        return res.status(403).json({
            success: false,
            message: 'Admin password is managed via server environment variables'
        });
    }

    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
        return res.status(400).json({ success: false, message: 'Current and new password are required' });
    }
    if (newPassword.length < MIN_PARTNER_PASSWORD_LENGTH) {
        return res.status(400).json({ success: false, message: `New password must be at least ${MIN_PARTNER_PASSWORD_LENGTH} characters` });
    }

    try {
        const database = await connectToDatabase();
        if (!database) {
            return res.status(500).json({ success: false, message: 'Database not connected' });
        }

        const user = await findUserByUsername(req.session.username);
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        const valid = await bcrypt.compare(currentPassword, user.passwordHash);
        if (!valid) {
            return res.status(401).json({ success: false, message: 'Current password is incorrect' });
        }

        const passwordHash = await hashPassword(newPassword);
        await database.collection('users').updateOne(
            { username: req.session.username },
            { $set: { passwordHash, updatedAt: new Date().toISOString() } }
        );

        res.json({ success: true, message: 'Password changed successfully' });
    } catch (error) {
        logServerError('Change password error:', error);
        res.status(500).json({ success: false, message: 'Failed to change password' });
    }
});

app.get('/api/users/status', async (req, res) => {
    const config = getTenantConfig();
    if (!config.multiUserEnabled) {
        return res.json({ multiUserEnabled: false, partnerExists: false });
    }

    try {
        const partner = await findUserByUsername(config.partnerUsername);
        res.json({
            multiUserEnabled: true,
            partnerUsername: config.partnerUsername,
            partnerExists: !!partner
        });
    } catch (error) {
        logServerError('User status error:', error);
        res.status(500).json({ error: 'Failed to check user status' });
    }
});

app.post('/api/users/create', requireAdminSession, async (req, res) => {
    if (!MULTI_USER_ENABLED) {
        return res.status(404).json({ error: 'Multi-user is not enabled on this deployment' });
    }

    const { username, password } = req.body;
    const partnerName = (username || PARTNER_USERNAME).toLowerCase();
    if (!password || password.length < MIN_PARTNER_PASSWORD_LENGTH) {
        return res.status(400).json({ error: 'Password must be at least 4 characters' });
    }

    try {
        const database = await connectToDatabase();
        if (!database) {
            return res.status(500).json({ error: 'Database not connected' });
        }

        const existing = await findUserByUsername(partnerName);
        if (existing) {
            return res.status(409).json({ error: `User "${partnerName}" already exists` });
        }

        const passwordHash = await hashPassword(password);
        await database.collection('users').insertOne({
            username: partnerName,
            passwordHash,
            role: 'partner',
            createdAt: new Date().toISOString(),
            createdBy: req.session.username
        });

        res.json({ success: true, username: partnerName, message: 'Partner account created' });
    } catch (error) {
        logServerError('Create user error:', error);
        res.status(500).json({ error: 'Failed to create user' });
    }
});

app.post('/api/users/setup-token', requireAdminSession, async (req, res) => {
    if (!MULTI_USER_ENABLED) {
        return res.status(404).json({ error: 'Multi-user is not enabled on this deployment' });
    }

    try {
        const database = await connectToDatabase();
        if (!database) {
            return res.status(500).json({ error: 'Database not connected' });
        }

        const partnerName = PARTNER_USERNAME.toLowerCase();
        const existing = await findUserByUsername(partnerName);
        if (existing) {
            return res.status(409).json({ error: 'Partner account already exists' });
        }

        const token = crypto.randomBytes(32).toString('hex');
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

        await database.collection('users').insertOne({
            username: partnerName,
            passwordHash: null,
            setupTokenHash: hashSetupToken(token),
            setupTokenExpires: expiresAt.toISOString(),
            role: 'partner',
            createdAt: new Date().toISOString(),
            createdBy: req.session.username
        });

        res.json({
            success: true,
            token,
            username: partnerName,
            expiresAt: expiresAt.toISOString(),
            setupPath: `/?setup=${token}`
        });
    } catch (error) {
        logServerError('Setup token error:', error);
        res.status(500).json({ error: 'Failed to generate setup token' });
    }
});

app.post('/api/users/set-password', async (req, res) => {
    if (!MULTI_USER_ENABLED) {
        return res.status(404).json({ error: 'Multi-user is not enabled on this deployment' });
    }

    const { token, password } = req.body || {};
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)
        || typeof password !== 'string' || password.length < MIN_PARTNER_PASSWORD_LENGTH) {
        return res.status(400).json({ error: `A valid setup link and a password of at least ${MIN_PARTNER_PASSWORD_LENGTH} characters are required` });
    }

    try {
        const database = await connectToDatabase();
        if (!database) {
            return res.status(500).json({ error: 'Database not connected' });
        }

        const tokenMatch = {
            $or: [
                { setupTokenHash: hashSetupToken(token) },
                { setupTokenHash: { $exists: false }, setupToken: token }
            ]
        };
        const user = await database.collection('users').findOne({
            username: PARTNER_USERNAME.toLowerCase(),
            ...tokenMatch
        });

        if (!user) {
            return res.status(400).json({ error: 'Invalid or expired setup link' });
        }
        const expiresAt = Date.parse(user.setupTokenExpires);
        if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
            return res.status(400).json({ error: 'Setup link has expired. Ask admin for a new one.' });
        }
        if (user.passwordHash) {
            return res.status(409).json({ error: 'Account already set up. Use Change Password or login.' });
        }

        const passwordHash = await hashPassword(password);
        const result = await database.collection('users').updateOne(
            {
                _id: user._id,
                passwordHash: null,
                ...tokenMatch,
                setupTokenExpires: { $eq: user.setupTokenExpires, $gt: new Date().toISOString() }
            },
            {
                $set: { passwordHash, updatedAt: new Date().toISOString() },
                $unset: { setupToken: '', setupTokenHash: '', setupTokenExpires: '' }
            }
        );
        if (result.modifiedCount !== 1) {
            return res.status(400).json({ error: 'Invalid or expired setup link' });
        }

        res.json({ success: true, message: 'Password set successfully. You can now log in.' });
    } catch (error) {
        logServerError('Set password error:', error);
        res.status(500).json({ error: 'Failed to set password' });
    }
});

// Logout endpoint
app.post('/api/logout', (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            res.status(500).json({
                success: false,
                message: 'Logout failed'
            });
        } else {
            res.json({
                success: true,
                message: 'Logged out successfully'
            });
        }
    });
});

function logServerError(event, error) {
    // Driver errors can contain rejected records, request data or connection details.
    console.error({
        event,
        ...(Number.isInteger(error?.code) ? { code: error.code } : {})
    });
}

function sendWriteError(res, error, message) {
    if (error.status === 409) return res.status(409).json({ error: error.message, meta: error.meta });
    if (error.status === 400) return res.status(400).json({ error: error.message });
    logServerError(message, error);
    return res.status(500).json({ error: message });
}

app.get('/api/snapshot', requireBusinessSession, async (req, res) => {
    try {
        const database = await connectToBusinessDatabase(req);
        if (!database) {
            return res.status(500).json({ error: 'Database not connected' });
        }
        res.json(await readSnapshot(database, mongoClient));
    } catch (error) {
        logServerError('Error fetching snapshot:', error);
        res.status(500).json({ error: 'Failed to fetch snapshot' });
    }
});

app.post('/api/snapshot', requireBusinessSession, async (req, res) => {
    try {
        const database = await connectToBusinessDatabase(req);
        if (!database) {
            return res.status(500).json({ error: 'Database not connected' });
        }
        const meta = await writeSnapshot(database, mongoClient, req.body || {});
        res.json({ success: true, meta });
    } catch (error) {
        sendWriteError(res, error, 'Failed to save snapshot');
    }
});

app.get('/api/sync-status', requireBusinessSession, async (req, res) => {
    try {
        const database = await connectToBusinessDatabase(req);
        if (!database) {
            return res.status(500).json({ error: 'Database not connected' });
        }
        const doc = await getSyncMeta(database);
        res.json(syncMetaResponse(doc));
    } catch (error) {
        logServerError('Error reading sync status:', error);
        res.status(500).json({ error: 'Failed to read sync status' });
    }
});

app.post('/api/sync/patch', requireBusinessSession, async (req, res) => {
    try {
        const database = await connectToBusinessDatabase(req);
        if (!database) {
            return res.status(500).json({ error: 'Database not connected' });
        }
        const { baseRevision, changes } = req.body || {};
        const meta = await applyPatch(database, baseRevision, changes, { mongoClient });
        res.json({ success: true, meta });
    } catch (error) {
        if (error.status === 409) {
            return res.status(409).json({
                error: 'Revision conflict',
                meta: error.meta || null
            });
        }
        if (error.status === 400 || (error.message && /required|Invalid/i.test(error.message))) {
            return res.status(400).json({ error: error.message });
        }
        logServerError('Error applying sync patch:', error);
        res.status(500).json({ error: 'Failed to apply sync patch' });
    }
});

const { parseKeeraEmail } = require('./lib/email-sales/parser');

app.post('/api/shop-statement/parse', requireBusinessSession, async (req, res) => {
    try {
        const { html, text, subject, dateSold } = req.body || {};
        if (!html && !text) {
            return res.status(400).json({ error: 'html or text is required' });
        }
        const parsed = await parseKeeraEmail({
            subject: subject || 'Monthly shop sales',
            html: html || '',
            text: text || '',
            date: dateSold || null,
            emailDate: dateSold || null
        });
        res.json(parsed);
    } catch (error) {
        logServerError('Shop statement parse error:', error);
        res.status(500).json({ error: 'Failed to parse statement' });
    }
});

function legacyBaseRevision(req) {
    const header = req.get('X-Base-Revision');
    if (header === undefined && !ACCOUNT_TEST) return undefined;
    const revision = typeof header === 'string' && /^\d+$/.test(header) ? Number(header) : NaN;
    requireBaseRevision(revision);
    return revision;
}

function markLegacyCollectionApi(res) {
    res.setHeader('X-Deprecated-Api', 'Use GET/POST /api/snapshot instead');
}

['/api/inventory', '/api/customers', '/api/sales', '/api/invoices'].forEach((legacyPath) => {
    app.use(legacyPath, (req, res, next) => {
        markLegacyCollectionApi(res);
        next();
    });
});

// API endpoints for data persistence (legacy per-collection; auth required on reads)
app.get('/api/inventory', requireBusinessSession, async (req, res) => {
    try {
        const database = await connectToBusinessDatabase(req);
        if (!database) {
            return res.status(500).json({ error: 'Database not connected' });
        }
        const inventory = await database.collection('inventory').find({}).toArray();
        res.json(inventory);
    } catch (error) {
        logServerError('Error fetching inventory:', error);
        res.status(500).json({ error: 'Failed to fetch inventory data' });
    }
});

app.post('/api/inventory', requireBusinessSession, async (req, res) => {
    try {
        const database = await connectToBusinessDatabase(req);
        if (!database) {
            return res.status(500).json({ error: 'Database not connected' });
        }
        const baseRevision = legacyBaseRevision(req);
        const meta = await replaceCollections(database, mongoClient, { inventory: req.body }, baseRevision);
        res.json({ success: true, meta });
    } catch (error) {
        sendWriteError(res, error, 'Failed to save inventory data');
    }
});


app.get('/api/customers', requireBusinessSession, async (req, res) => {
    try {
        const database = await connectToBusinessDatabase(req);
        if (!database) {
            return res.status(500).json({ error: 'Database not connected' });
        }
        const customers = await database.collection('customers').find({}).toArray();
        res.json(customers);
    } catch (error) {
        logServerError('Error fetching customers:', error);
        res.status(500).json({ error: 'Failed to fetch customers data' });
    }
});

app.post('/api/customers', requireBusinessSession, async (req, res) => {
    try {
        const database = await connectToBusinessDatabase(req);
        if (!database) {
            return res.status(500).json({ error: 'Database not connected' });
        }
        const baseRevision = legacyBaseRevision(req);
        const meta = await replaceCollections(database, mongoClient, { customers: req.body }, baseRevision);
        res.json({ success: true, meta });
    } catch (error) {
        sendWriteError(res, error, 'Failed to save customers data');
    }
});

app.get('/api/sales', requireBusinessSession, async (req, res) => {
    try {
        const database = await connectToBusinessDatabase(req);
        if (!database) {
            return res.status(500).json({ error: 'Database not connected' });
        }
        const sales = await database.collection('sales').find({}).toArray();
        res.json(sales);
    } catch (error) {
        logServerError('Error fetching sales:', error);
        res.status(500).json({ error: 'Failed to fetch sales data' });
    }
});

app.post('/api/sales', requireBusinessSession, async (req, res) => {
    try {
        const database = await connectToBusinessDatabase(req);
        if (!database) {
            return res.status(500).json({ error: 'Database not connected' });
        }
        const baseRevision = legacyBaseRevision(req);
        const meta = await replaceCollections(database, mongoClient, { sales: req.body }, baseRevision);
        res.json({ success: true, meta });
    } catch (error) {
        sendWriteError(res, error, 'Failed to save sales data');
    }
});

app.get('/api/invoices', requireBusinessSession, async (req, res) => {
    try {
        const database = await connectToBusinessDatabase(req);
        if (!database) return res.status(500).json({ error: 'Database not connected' });
        const invoices = await database.collection('invoices').find({}).toArray();
        res.json(invoices);
    } catch (error) {
        logServerError('Error fetching invoices:', error);
        res.status(500).json({ error: 'Failed to fetch invoices' });
    }
});

app.post('/api/invoices', requireBusinessSession, async (req, res) => {
    try {
        const database = await connectToBusinessDatabase(req);
        if (!database) return res.status(500).json({ error: 'Database not connected' });
        const baseRevision = legacyBaseRevision(req);
        const meta = await replaceCollections(database, mongoClient, { invoices: req.body }, baseRevision);
        res.json({ success: true, meta });
    } catch (error) {
        sendWriteError(res, error, 'Failed to save invoices data');
    }
});

app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large' });
    if (error.type === 'entity.parse.failed' || error.type === 'request.aborted') {
        return res.status(400).json({ error: 'Invalid or incomplete request' });
    }
    logServerError('request-failed', error);
    return res.status(500).json({ error: 'Request could not be completed' });
});

if (require.main === module && process.env.VERCEL !== '1') {
    connectToDatabase().then(() => {
        const host = process.env.EMBROIDERY_BIND_HOST || '127.0.0.1';
        app.listen(PORT, host, () => {
            console.log(`\n🚀 Embroidery Inventory Manager Server Running!`);
            console.log(`   Local:   http://localhost:${PORT}`);
            if (host !== '127.0.0.1' && host !== '::1' && host !== 'localhost') {
                console.log(`   Listening on ${host}:${PORT}`);
            }
        });
    });
}

// Export for Vercel
module.exports = app;
