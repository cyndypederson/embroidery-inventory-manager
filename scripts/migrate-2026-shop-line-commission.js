#!/usr/bin/env node
/**
 * Apply 10% store commission fields to shop sales dated in 2026 (MongoDB).
 * Register amount (after V2V) stays on amountPaid; netAmount = after store commission.
 */
require('dotenv').config();
const { MongoClient } = require('mongodb');

const RATE = 10;
const DB_NAME = process.env.DB_NAME || 'embroidery_inventory';

function getSaleDateParts(dateSold) {
    if (!dateSold) return null;
    const s = String(dateSold);
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return { year: Number(m[1]), month: Number(m[2]) };
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) return null;
    return { year: d.getFullYear(), month: d.getMonth() + 1 };
}

function isShopSale(sale) {
    if (sale.saleChannel === 'shop') return true;
    if (sale.saleChannel === 'individual') return false;
    const n = (sale.customer || '').toLowerCase();
    return n.includes('shop') || n.includes('flippin') || n.includes('vendor') || n.includes('first avenue');
}

function lineBase(sale) {
    const listed = parseFloat(sale.listedPrice);
    if (Number.isFinite(listed) && listed > 0) {
        let vda = parseFloat(sale.vendorDiscountAmount);
        if (!Number.isFinite(vda)) {
            vda = listed * ((parseFloat(sale.vendorDiscount) || 0) / 100);
        }
        return Math.max(0, listed - vda);
    }
    const paid = parseFloat(sale.amountPaid);
    if (Number.isFinite(paid) && paid > 0) return paid;
    return parseFloat(sale.salePrice || sale.netAmount || sale.price || 0) || 0;
}

async function main() {
    const uri = process.env.MONGODB_URI;
    if (!uri) {
        console.error('Set MONGODB_URI in .env');
        process.exit(1);
    }
    const dryRun = process.argv.includes('--dry-run');
    const client = new MongoClient(uri);
    await client.connect();
    const col = client.db(DB_NAME).collection('sales');
    const all = await col.find({}).toArray();
    let updated = 0;

    for (const sale of all) {
        const parts = getSaleDateParts(sale.dateSold);
        if (!parts || parts.year !== 2026 || !isShopSale(sale)) continue;

        const base = lineBase(sale);
        const commissionAmount = base * (RATE / 100);
        const netAmount = Math.max(0, base - commissionAmount);
        const patch = {
            commission: RATE,
            commissionAmount,
            amountPaid: base,
            netAmount,
            salePrice: netAmount,
            lineStoreCommission2026: true
        };

        if (dryRun) {
            console.log(`[dry-run] ${sale.id || sale._id}: base $${base.toFixed(2)} → commission $${commissionAmount.toFixed(2)}, net $${netAmount.toFixed(2)}`);
        } else {
            await col.updateOne({ _id: sale._id }, { $set: patch });
        }
        updated++;
    }

    console.log(`${dryRun ? 'Would update' : 'Updated'} ${updated} shop sale(s) in 2026.`);
    await client.close();
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
