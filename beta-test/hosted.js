'use strict';

const { hostedTestConfig } = require('../lib/account-test-config');

if (!hostedTestConfig(process.env)) {
    throw new Error('The dedicated hosted TEST entry point requires hosted TEST configuration');
}

module.exports = require('../server');
