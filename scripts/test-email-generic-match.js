#!/usr/bin/env node
'use strict';

const assert = require('assert');
const { matchLine, isGenericShopLine } = require('../lib/email-sales/matcher');

assert.strictEqual(isGenericShopLine('ORNAMENT'), true);
assert.strictEqual(isGenericShopLine('3" ORNAMENT'), true);
assert.strictEqual(isGenericShopLine('SILENT NIGHT ORNAMENT'), false);

const line = { description: 'ORNAMENT', price: 5.5, qty: 1, total: 5.5 };
const inventory = [
    { _id: 'a', description: 'Penguin Ornament', price: 5.5, status: 'completed', customer: "Flippin' Happy" },
    { _id: 'b', description: 'Hot Cocoa Ornament', price: 5.5, status: 'sold', customer: "Flippin' Happy" },
    { _id: 'c', description: 'Snow Angel Ornament', price: 5.5, status: 'sold', customer: "Flippin' Happy" }
];
const oneLeft = matchLine(line, inventory, []);
assert.strictEqual(oneLeft.outcome, 'unique_match');
assert.strictEqual(oneLeft.reason, 'generic-tag-single-floor');
assert.strictEqual(oneLeft.item.description, 'Penguin Ornament');

const twoLeft = matchLine(line, [
    ...inventory.filter(i => i._id !== 'a'),
    { _id: 'a', description: 'Penguin Ornament', price: 5.5, status: 'completed', customer: "Flippin' Happy" },
    { _id: 'd', description: 'Jingle all the way ornament', price: 5.5, status: 'completed', customer: "Flippin' Happy" }
], []);
assert.strictEqual(twoLeft.outcome, 'ambiguous');
assert.strictEqual(twoLeft.reason, 'generic-multiple-on-floor');

console.log('OK email generic shop line matcher tests');