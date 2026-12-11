'use strict';

function loopbackMongoPort(uri) {
    const match = /^mongodb:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})\/\?directConnection=true$/.exec(uri);
    return match && Number(match[1]) <= 65535 ? Number(match[1]) : null;
}

function accountTestEnabled(env) {
    if (env.EMBROIDERY_ACCOUNT_TEST !== '1') return false;
    if (env.NODE_ENV !== 'test' || env.VERCEL || !loopbackMongoPort(env.MONGODB_URI)
        || !/^embroidery_test_[a-f0-9]{12}$/.test(env.DB_NAME) || !env.SESSION_SECRET
        || (env.EMBROIDERY_BIND_HOST && env.EMBROIDERY_BIND_HOST !== '127.0.0.1')) {
        throw new Error('Account TEST requires a disposable loopback MongoDB, a generated TEST database name and a separate SESSION_SECRET');
    }
    return true;
}

function requireLocalDevConfig(env) {
    if (env.NODE_ENV !== 'development' || !loopbackMongoPort(env.MONGODB_URI)
        || !/^embroidery_dev(?:_[a-f0-9]{12})?$/.test(env.DB_NAME)
        || !env.SESSION_SECRET || !env.ADMIN_USERNAME || !env.ADMIN_PASSWORD
        || (env.EMBROIDERY_BIND_HOST && env.EMBROIDERY_BIND_HOST !== '127.0.0.1')) {
        throw new Error('Local DEV requires a loopback replica set, an embroidery_dev database, and separate DEV credentials. See .env.dev.example.');
    }
}

function hostedTestConfig(env) {
    if (env.EMBROIDERY_HOSTED_TEST !== '1') return null;
    const project = env.EMBROIDERY_TEST_PROJECT_ID;
    const origin = env.EMBROIDERY_TEST_ORIGIN;
    const database = env.EMBROIDERY_TEST_DB_NAME;
    if (env.VERCEL !== '1' || env.EMBROIDERY_ACCOUNT_TEST === '1' || !/^prj_[A-Za-z0-9]+$/.test(project)
        || project !== env.VERCEL_PROJECT_ID || !/^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(origin)
        || origin !== `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`
        || !/^embroidery_test_[a-f0-9]{12}$/.test(database)
        || !/^mongodb\+srv:\/\/.+@[^/]+\.mongodb\.net\//.test(env.EMBROIDERY_TEST_MONGODB_URI)
        || env.MONGODB_URI || env.DB_NAME
        || !/^[a-f0-9]{64}$/.test(env.EMBROIDERY_TEST_DB_MARKER)
        || !env.ADMIN_USERNAME || !env.ADMIN_PASSWORD || (env.SESSION_SECRET || '').length < 32) {
        throw new Error('Hosted TEST requires its dedicated Vercel project, TEST origin, database and credentials');
    }
    return { database, origin, uri: env.EMBROIDERY_TEST_MONGODB_URI, marker: env.EMBROIDERY_TEST_DB_MARKER };
}

async function verifyHostedTestDatabase(database, marker) {
    const record = await database.collection('environment').findOne({ _id: 'embroidery-hosted-test' });
    if (record?.purpose !== 'test' || record.marker !== marker) {
        throw new Error('Hosted TEST database marker mismatch');
    }
}

module.exports = { accountTestEnabled, requireLocalDevConfig, hostedTestConfig, verifyHostedTestDatabase };
