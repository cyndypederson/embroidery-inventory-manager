const express = require('express');
const cors = require('cors');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const MongoStore = require('connect-mongo').default;
const { MongoClient, ObjectId } = require('mongodb');

// Load environment variables
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';

if (IS_PRODUCTION) {
    app.set('trust proxy', 1);
}

// MongoDB connection
// SECURITY: Credentials must be in environment variables only
const MONGODB_URI = process.env.MONGODB_URI;
const DB_NAME = process.env.DB_NAME || 'embroidery_inventory';
const TENANT_ID = process.env.TENANT_ID || 'embroidery';
const PARTNER_USERNAME = process.env.PARTNER_USERNAME || 'akeeler';
const MULTI_USER_ENABLED = TENANT_ID === 'knitting';
const IS_KNITTING_TENANT = MULTI_USER_ENABLED || DB_NAME === 'knitting_inventory';
let db;
let mongoClient;

const ALL_TABS = ['projects', 'inventory', 'customers', 'wip', 'completed', 'sales', 'reports', 'data'];
const SNAPSHOT_COLLECTIONS = ['inventory', 'customers', 'sales', 'invoices'];
const { getSyncMeta, bumpSyncRevision, syncMetaResponse } = require('./lib/sync/meta');
const { applyPatch } = require('./lib/sync/patch');

function resolveSessionSecret() {
    if (process.env.SESSION_SECRET) {
        return process.env.SESSION_SECRET;
    }
    if (IS_PRODUCTION && MONGODB_URI) {
        console.warn('⚠️ SESSION_SECRET unset; using stable derived secret. Set SESSION_SECRET in Vercel when you can.');
        return crypto.createHmac('sha256', 'embroidery-session-v1').update(MONGODB_URI).digest('hex');
    }
    return 'dev-only-insecure-session-secret';
}

const SESSION_SECRET = resolveSessionSecret();

if (IS_PRODUCTION && !process.env.SESSION_SECRET && !MONGODB_URI) {
    console.error('❌ CRITICAL: Set SESSION_SECRET or MONGODB_URI in production');
    process.exit(1);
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

function requireAdminSession(req, res, next) {
    if (!isSessionAuthenticated(req)) {
        return res.status(401).json({ error: 'Authentication required' });
    }
    const adminUser = process.env.ADMIN_USERNAME || 'admin';
    if (req.session.username !== adminUser) {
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
    if (!user || !user.passwordHash) return false;
    return bcrypt.compare(password, user.passwordHash);
}

async function hashPassword(password) {
    return bcrypt.hash(password, 10);
}

function saveSession(req) {
    return new Promise((resolve, reject) => {
        req.session.save((err) => {
            if (err) reject(err);
            else resolve();
        });
    });
}

function sendLoginSuccess(req, res, payload) {
    saveSession(req)
        .then(() => res.json({ success: true, message: 'Login successful', ...payload }))
        .catch((err) => {
            console.error('Session save error:', err);
            res.status(500).json({ success: false, message: 'Login succeeded but session could not be saved' });
        });
}

if (!MONGODB_URI) {
    console.error('❌ CRITICAL: MONGODB_URI environment variable is not set!');
    console.error('Please set MONGODB_URI in your .env file or environment variables.');
    process.exit(1);
}

// Connect to MongoDB (lazy connection)
async function connectToDatabase() {
    if (db) return db; // Already connected
    
    try {
        console.log('🔄 Attempting to connect to MongoDB...');
        const client = new MongoClient(MONGODB_URI, {
            serverSelectionTimeoutMS: 5000, // 5 second timeout
            connectTimeoutMS: 5000,
        });
        await client.connect();
        mongoClient = client;
        db = client.db(DB_NAME);
        console.log('✅ Connected to MongoDB Atlas');
        
        // Initialize collections with sample data if empty
        await initializeCollections();
        return db;
    } catch (error) {
        console.error('❌ MongoDB connection error:', error.message);
        console.error('❌ Full error:', error);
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
        console.error('Error initializing collections:', error);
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
        console.error('Error initializing knitting defaults:', error);
    }
}

const ALLOWED_CORS_ORIGINS = [
    'https://embroidery-inventory-manager.vercel.app',
    process.env.EMBROIDERY_SITE_URL,
    process.env.KNITTING_SITE_URL,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null
].filter(Boolean);

function isAllowedCorsOrigin(origin) {
    if (!origin) return true;
    if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return true;
    return ALLOWED_CORS_ORIGINS.some((allowed) => origin === allowed || origin.startsWith(String(allowed).replace(/\/$/, '')));
}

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
app.use(cors({
    origin(origin, callback) {
        if (isAllowedCorsOrigin(origin)) {
            callback(null, origin || true);
        } else {
            callback(new Error('Not allowed by CORS'));
        }
    },
    credentials: true
}));
app.use(express.json({ limit: '50mb' })); // Increase payload limit
app.use(express.urlencoded({ limit: '50mb', extended: true })); // Add URL encoded support

// Session middleware — MongoDB store so sessions survive Vercel serverless restarts
const session = require('express-session');
app.use(session({
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    store: MongoStore.create({
        mongoUrl: MONGODB_URI,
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
}));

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

// Special endpoint for script.js with aggressive cache busting
app.get('/script.js', (req, res) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate, max-age=0, private, no-transform');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Last-Modified', new Date().toUTCString());
    res.setHeader('ETag', `"${Date.now()}-${Math.random()}"`);
    res.sendFile(path.join(__dirname, 'script.js'));
});

app.get(['/m', '/m/'], (req, res) => {
    res.sendFile(path.join(__dirname, 'm', 'index.html'));
});

// Specific routes first (before general static)
app.use('/logos', express.static(path.join(__dirname, 'public', 'logos')));
// General static route last
app.use(express.static(path.join(__dirname)));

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


// Health check endpoint
app.get('/health', async (req, res) => {
    const database = await connectToDatabase();
    res.json({ 
        status: 'OK', 
        timestamp: new Date().toISOString(),
        database: database ? 'Connected' : 'Disconnected'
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
    const { username, password } = req.body;
    if (!username || !password) {
        return res.status(400).json({ success: false, message: 'Username and password are required' });
    }
    if (!checkLoginRateLimit(req)) {
        return res.status(429).json({ success: false, message: 'Too many login attempts. Try again later.' });
    }

    try {
        if (isAdminCredential(username, password)) {
            req.session.authenticated = true;
            req.session.username = username;
            req.session.isDbUser = false;
            return sendLoginSuccess(req, res, { username, isDbUser: false });
        }

        if (MULTI_USER_ENABLED) {
            const validUser = await verifyUserPassword(username, password);
            if (validUser) {
                req.session.authenticated = true;
                req.session.username = username.toLowerCase();
                req.session.isDbUser = true;
                return sendLoginSuccess(req, res, {
                    username: username.toLowerCase(),
                    isDbUser: true
                });
            }
        }

        res.status(401).json({ success: false, message: 'Invalid username or password' });
    } catch (error) {
        console.error('Login error:', error);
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
        console.error('Change password error:', error);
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
        console.error('User status error:', error);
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
        console.error('Create user error:', error);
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
            setupToken: token,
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
        console.error('Setup token error:', error);
        res.status(500).json({ error: 'Failed to generate setup token' });
    }
});

app.post('/api/users/set-password', async (req, res) => {
    if (!MULTI_USER_ENABLED) {
        return res.status(404).json({ error: 'Multi-user is not enabled on this deployment' });
    }

    const { token, password } = req.body;
    if (!token || !password || password.length < MIN_PARTNER_PASSWORD_LENGTH) {
        return res.status(400).json({ error: 'Valid token and password (4+ chars) are required' });
    }

    try {
        const database = await connectToDatabase();
        if (!database) {
            return res.status(500).json({ error: 'Database not connected' });
        }

        const user = await database.collection('users').findOne({
            username: PARTNER_USERNAME.toLowerCase(),
            setupToken: token
        });

        if (!user) {
            return res.status(400).json({ error: 'Invalid or expired setup link' });
        }
        if (user.setupTokenExpires && new Date(user.setupTokenExpires) < new Date()) {
            return res.status(400).json({ error: 'Setup link has expired. Ask admin for a new one.' });
        }
        if (user.passwordHash) {
            return res.status(409).json({ error: 'Account already set up. Use Change Password or login.' });
        }

        const passwordHash = await hashPassword(password);
        await database.collection('users').updateOne(
            { _id: user._id },
            {
                $set: { passwordHash, updatedAt: new Date().toISOString() },
                $unset: { setupToken: '', setupTokenExpires: '' }
            }
        );

        res.json({ success: true, message: 'Password set successfully. You can now log in.' });
    } catch (error) {
        console.error('Set password error:', error);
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

async function replaceCollectionInTransaction(database, name, data, session) {
    const col = database.collection(name);
    await col.deleteMany({}, { session });
    const rows = Array.isArray(data) ? data : [];
    if (rows.length > 0) {
        await col.insertMany(rows, { session });
    }
}

async function saveSnapshotCollections(database, payload) {
    const runSequential = async () => {
        for (const name of SNAPSHOT_COLLECTIONS) {
            const col = database.collection(name);
            await col.deleteMany({});
            const rows = Array.isArray(payload[name]) ? payload[name] : [];
            if (rows.length > 0) {
                await col.insertMany(rows);
            }
        }
    };

    if (!mongoClient) {
        await runSequential();
        return;
    }

    try {
        const session = mongoClient.startSession();
        try {
            await session.withTransaction(async () => {
                for (const name of SNAPSHOT_COLLECTIONS) {
                    await replaceCollectionInTransaction(database, name, payload[name], session);
                }
            });
        } finally {
            await session.endSession();
        }
    } catch (error) {
        console.error('Snapshot transaction failed:', error.message);
        const err = new Error('Snapshot save failed — database left unchanged');
        err.cause = error;
        throw err;
    }
}

app.get('/api/snapshot', requireSessionAuth, async (req, res) => {
    try {
        const database = await connectToDatabase();
        if (!database) {
            return res.status(500).json({ error: 'Database not connected' });
        }
        const metaDoc = await getSyncMeta(database);
        const [inventory, customers, sales, invoices] = await Promise.all(
            SNAPSHOT_COLLECTIONS.map((name) => database.collection(name).find({}).toArray())
        );
        res.json({
            meta: syncMetaResponse(metaDoc),
            inventory,
            customers,
            sales,
            invoices
        });
    } catch (error) {
        console.error('Error fetching snapshot:', error);
        res.status(500).json({ error: 'Failed to fetch snapshot' });
    }
});

app.post('/api/snapshot', requireSessionAuth, async (req, res) => {
    try {
        const database = await connectToDatabase();
        if (!database) {
            return res.status(500).json({ error: 'Database not connected' });
        }
        const payload = req.body || {};
        await saveSnapshotCollections(database, payload);
        const meta = await bumpSyncRevision(database);
        res.json({ success: true, meta });
    } catch (error) {
        console.error('Error saving snapshot:', error);
        res.status(500).json({ error: 'Failed to save snapshot' });
    }
});

app.get('/api/sync-status', requireSessionAuth, async (req, res) => {
    try {
        const database = await connectToDatabase();
        if (!database) {
            return res.status(500).json({ error: 'Database not connected' });
        }
        const doc = await getSyncMeta(database);
        res.json(syncMetaResponse(doc));
    } catch (error) {
        console.error('Error reading sync status:', error);
        res.status(500).json({ error: 'Failed to read sync status' });
    }
});

app.post('/api/sync/patch', requireSessionAuth, async (req, res) => {
    try {
        const database = await connectToDatabase();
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
        console.error('Error applying sync patch:', error);
        res.status(500).json({ error: 'Failed to apply sync patch' });
    }
});

const { parseKeeraEmail } = require('./lib/email-sales/parser');

app.post('/api/shop-statement/parse', requireSessionAuth, async (req, res) => {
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
        console.error('Shop statement parse error:', error);
        res.status(500).json({ error: 'Failed to parse statement' });
    }
});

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
app.get('/api/inventory', requireSessionAuth, async (req, res) => {
    try {
        const database = await connectToDatabase();
        if (!database) {
            return res.status(500).json({ error: 'Database not connected' });
        }
        const inventory = await database.collection('inventory').find({}).toArray();
        res.json(inventory);
    } catch (error) {
        console.error('Error fetching inventory:', error);
        res.status(500).json({ error: 'Failed to fetch inventory data' });
    }
});

app.post('/api/inventory', requireSessionAuth, async (req, res) => {
    try {
        const database = await connectToDatabase();
        if (!database) {
            return res.status(500).json({ error: 'Database not connected' });
        }
        await database.collection('inventory').deleteMany({});
        if (req.body && req.body.length > 0) {
            await database.collection('inventory').insertMany(req.body);
        }
        res.json({ success: true });
    } catch (error) {
        console.error('Error saving inventory:', error);
        res.status(500).json({ error: 'Failed to save inventory data' });
    }
});


app.get('/api/customers', requireSessionAuth, async (req, res) => {
    try {
        const database = await connectToDatabase();
        if (!database) {
            return res.status(500).json({ error: 'Database not connected' });
        }
        const customers = await database.collection('customers').find({}).toArray();
        res.json(customers);
    } catch (error) {
        console.error('Error fetching customers:', error);
        res.status(500).json({ error: 'Failed to fetch customers data' });
    }
});

app.post('/api/customers', requireSessionAuth, async (req, res) => {
    try {
        const database = await connectToDatabase();
        if (!database) {
            return res.status(500).json({ error: 'Database not connected' });
        }
        await database.collection('customers').deleteMany({});
        if (req.body && req.body.length > 0) {
            await database.collection('customers').insertMany(req.body);
        }
        res.json({ success: true });
    } catch (error) {
        console.error('Error saving customers:', error);
        res.status(500).json({ error: 'Failed to save customers data' });
    }
});

app.get('/api/sales', requireSessionAuth, async (req, res) => {
    try {
        const database = await connectToDatabase();
        if (!database) {
            return res.status(500).json({ error: 'Database not connected' });
        }
        const sales = await database.collection('sales').find({}).toArray();
        res.json(sales);
    } catch (error) {
        console.error('Error fetching sales:', error);
        res.status(500).json({ error: 'Failed to fetch sales data' });
    }
});

app.post('/api/sales', requireSessionAuth, async (req, res) => {
    try {
        const database = await connectToDatabase();
        if (!database) {
            return res.status(500).json({ error: 'Database not connected' });
        }
        await database.collection('sales').deleteMany({});
        if (req.body && req.body.length > 0) {
            await database.collection('sales').insertMany(req.body);
        }
        res.json({ success: true });
    } catch (error) {
        console.error('Error saving sales:', error);
        res.status(500).json({ error: 'Failed to save sales data' });
    }
});

app.get('/api/invoices', requireSessionAuth, async (req, res) => {
    try {
        const database = await connectToDatabase();
        if (!database) return res.status(500).json({ error: 'Database not connected' });
        const invoices = await database.collection('invoices').find({}).toArray();
        res.json(invoices);
    } catch (error) {
        console.error('Error fetching invoices:', error);
        res.status(500).json({ error: 'Failed to fetch invoices' });
    }
});

app.post('/api/invoices', requireSessionAuth, async (req, res) => {
    try {
        const database = await connectToDatabase();
        if (!database) return res.status(500).json({ error: 'Database not connected' });
        await database.collection('invoices').deleteMany({});
        if (req.body && req.body.length > 0) {
            await database.collection('invoices').insertMany(req.body);
        }
        res.json({ success: true });
    } catch (error) {
        console.error('Error saving invoices:', error);
        res.status(500).json({ error: 'Failed to save invoices' });
    }
});

// Connect to database and start server
connectToDatabase().then(() => {
    // Start server only if not in Vercel environment
    if (process.env.NODE_ENV !== 'production' || process.env.VERCEL !== '1') {
        app.listen(PORT, () => {
            console.log(`\n🚀 Embroidery Inventory Manager Server Running!`);
            console.log(`   Local:   http://localhost:${PORT}`);
            console.log(`   Network: http://${getLocalIP()}:${PORT}`);
            console.log(`\n📱 Access from any device on your network using the Network URL`);
        });
    }
});

function getLocalIP() {
    const { networkInterfaces } = require('os');
    const nets = networkInterfaces();
    for (const name of Object.keys(nets)) {
        for (const net of nets[name]) {
            if (net.family === 'IPv4' && !net.internal) {
                return net.address;
            }
        }
    }
    return 'localhost';
}

// Export for Vercel
module.exports = app;