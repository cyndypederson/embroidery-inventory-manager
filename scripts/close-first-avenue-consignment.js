#!/usr/bin/env node
/**
 * Mark First Avenue Market consignment rows sold (email match) or discontinued.
 * Live MongoDB only — uses MONGODB_URI from .env.
 */
'use strict';

require('dotenv').config();
const { MongoClient } = require('mongodb');
const { generateSaleId } = require('../lib/email-sales/sale-builder');

const CUSTOMER_RE = /first avenue/i;
const NOTE = 'First Avenue Market — consignment ended; synced from shop email or marked discontinued.';

/** Strong email matches (name score verified manually). */
const SOLD_BY_ID = {
    '68eaf4891ceb3071ebf1bc3e': { dateSold: '2026-10-17', register: 25, emailLine: 'Black dragon' },
    '68eaf4891ceb3071ebf1bc43': { dateSold: '2025-11-08', register: 19.8, emailLine: 'ds uno family v2v' },
    '68eaf4891ceb3071ebf1bc3b': { dateSold: '2026-10-12', register: 25, emailLine: 'PURPLE BEADED DRAGON' }
};

function shopSale(item, dateSold, register) {
    const listedPrice = (Number(item.price) || 0) * (Number(item.quantity) || 1);
    const registerAmount = Number(register);
    const discount = Math.max(0, listedPrice - registerAmount);
    return {
        id: generateSaleId(),
        saleSource: 'first-avenue-closeout',
        inventoryItemId: item._id,
        saleType: 'inventory',
        itemName: item.description || item.name || 'Sale',
        customer: item.customer,
        location: item.location || '',
        quantity: item.quantity || 1,
        listedPrice,
        salePrice: registerAmount,
        netAmount: registerAmount,
        commission: 0,
        commissionAmount: 0,
        vendorDiscount: 0,
        vendorDiscountAmount: 0,
        discount,
        discountPercent: listedPrice > 0 ? ((discount / listedPrice) * 100).toFixed(1) : '0.0',
        amountPaid: registerAmount,
        saleChannel: 'shop',
        dateSold,
        notes: `${NOTE} Matched: ${SOLD_BY_ID[String(item._id)]?.emailLine || 'email'}.`
    };
}

function appendNote(item, line) {
    const existing = item.notes ? String(item.notes) : '';
    return existing.includes('First Avenue Market — consignment ended')
        ? existing
        : (existing ? `${existing}\n${line}` : line);
}

async function main() {
    const client = new MongoClient(process.env.MONGODB_URI);
    await client.connect();
    const db = client.db(process.env.DB_NAME || 'embroidery_inventory');
    const invCol = db.collection('inventory');
    const salesCol = db.collection('sales');

    const items = await invCol.find({ customer: { $regex: CUSTOMER_RE } }).toArray();
    const results = [];

    for (const item of items) {
        const id = String(item._id);
        if (item.status === 'sold' && item.saleId) {
            results.push({ item: item.description, action: 'already-sold' });
            continue;
        }

        const match = SOLD_BY_ID[id];
        if (match && item.status !== 'sold') {
            const sale = shopSale(item, match.dateSold, match.register);
            await salesCol.insertOne(sale);
            await invCol.updateOne(
                { _id: item._id },
                {
                    $set: {
                        status: 'sold',
                        dateSold: match.dateSold,
                        saleId: sale.id,
                        notes: appendNote(item, NOTE),
                        consignmentEndedAt: new Date().toISOString()
                    }
                }
            );
            results.push({ item: item.description, action: 'sold', register: match.register, date: match.dateSold });
            continue;
        }

        if (item.status === 'gift' || item.isGift) {
            await invCol.updateOne(
                { _id: item._id },
                {
                    $set: {
                        status: 'discontinued',
                        notes: appendNote(item, 'Gift stock pulled from First Avenue (discontinued).'),
                        consignmentEndedAt: new Date().toISOString()
                    }
                }
            );
            results.push({ item: item.description, action: 'discontinued-gift' });
            continue;
        }

        await invCol.updateOne(
            { _id: item._id },
            {
                $set: {
                    status: 'discontinued',
                    notes: appendNote(item, 'No matching shop email — discontinued.'),
                    consignmentEndedAt: new Date().toISOString()
                }
            }
        );
        results.push({ item: item.description, action: 'discontinued' });
    }

    console.log(JSON.stringify(results, null, 2));
    await client.close();
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});