'use strict';

const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { requestOriginMiddleware } = require('../lib/request-origin');

async function test() {
    const app = express();
    app.use(requestOriginMiddleware(['https://app.example.test/phone']));
    app.post('/api/example', (_, res) => res.sendStatus(204));

    for (const origin of ['https://app.example.test', 'http://127.0.0.1:3100']) {
        const response = await request(app).post('/api/example')
            .set('Host', '127.0.0.1:3100').set('Origin', origin).expect(204);
        assert.equal(response.headers['access-control-allow-origin'], origin);
        assert.equal(response.headers['access-control-allow-credentials'], 'true');
    }
    for (const origin of ['https://unrelated.example.test', 'http://app.example.test',
        'https://app.example.test:3100', 'http://127.0.0.1:3101', 'null']) {
        const response = await request(app).post('/api/example')
            .set('Host', '127.0.0.1:3100').set('Origin', origin).expect(403);
        assert.equal(response.headers['access-control-allow-origin'], undefined);
    }
    const client = await request(app).post('/api/example').expect(204);
    assert.equal(client.headers['access-control-allow-origin'], undefined);
    await request(app).options('/api/example').set('Origin', 'https://app.example.test')
        .set('Access-Control-Request-Method', 'POST')
        .expect('Access-Control-Allow-Origin', 'https://app.example.test').expect(204);
    console.log('OK exact configured and same-origin browser requests');
}

test().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
