'use strict';

const { PRICE_TOLERANCE, isShopConsignmentCustomer } = require('./config');

function cleanShopDescription(value) {
    return String(value || '')
        .replace(/^(ks|ds|bc|ns|mt|em)\s+/i, '')
        .replace(/\s+v2v\b/ig, ' ')
        .replace(/\bembroidery\b/ig, ' ')
        .trim();
}

function normalizeName(value) {
    return cleanShopDescription(value)
        .toLowerCase()
        .replace(/w\//g, 'with ')
        .replace(/&/g, ' and ')
        .replace(/spiderman/g, 'spider man')
        .replace(/gangsta/g, 'gangster')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function tokens(value) {
    const stop = new Set(['a', 'an', 'the', 'and', 'with', 'w', 'ks', 'ds', 'of', 'for']);
    return normalizeName(value).split(' ').filter(token => token.length > 1 && !stop.has(token));
}

function pricesMatch(a, b) {
    const left = Number(a);
    const right = Number(b);
    if (!Number.isFinite(left) || !Number.isFinite(right)) return false;
    return Math.abs(left - right) <= PRICE_TOLERANCE;
}

function itemQuantity(item) {
    const n = Number(item?.quantity);
    return Number.isFinite(n) && n > 0 ? n : 1;
}

/** Tag price on the item card must match the shop email unit/list price (not V2V register total). */
function tagPriceMatchesItem(line, item) {
    const tagUnit = Number(line?.price);
    if (!Number.isFinite(tagUnit)) return false;
    if (pricesMatch(item.price, tagUnit)) return true;
    const itemQty = itemQuantity(item);
    const lineQty = Math.max(1, Number(line?.qty) || 1);
    const originalQty = Math.max(lineQty, Number(line?.originalQty) || lineQty);
    if (itemQty > 1 && originalQty === itemQty && pricesMatch(Number(item.price) * itemQty, Number(line.total))) {
        return true;
    }
    return false;
}

function registerAmountFromLine(line) {
    const total = Number(line?.total);
    if (Number.isFinite(total) && total > 0) return total;
    const price = Number(line?.price);
    const qty = Math.max(1, Number(line?.qty) || 1);
    return Number.isFinite(price) ? price * qty : null;
}

function itemKey(item) {
    return String(item._id != null ? item._id : item.id || '');
}

const GENERIC_SHOP_TOKENS = new Set([
    'ornament', 'ornaments', 'keychain', 'keychains', 'bookmark', 'bookmarks'
]);

/** Shop lines like ORNAMENT or 3" ORNAMENT — no design name on the register. */
function isGenericShopLine(description) {
    const shopTokens = tokens(description).filter(t => !/^\d+$/.test(t));
    if (!shopTokens.length) return false;
    return shopTokens.every(t => GENERIC_SHOP_TOKENS.has(t));
}

/** When the email is generic, match if exactly one consignment card is still on the floor at that tag price. */
function pickGenericSingleFloorMatch(line, shopItems, exclude) {
    if (!isGenericShopLine(line.description)) return [];
    const unitQty = Math.max(1, Number(line.qty) || 1);
    const floor = (shopItems || []).filter(item =>
        isShopConsignmentCustomer(item.customer)
        && !isGift(item)
        && !exclude.has(itemKey(item))
        && item.status === 'completed'
        && tagPriceMatchesItem(line, item)
    );
    if (floor.length === 1 && unitQty === 1) {
        return [{ item: floor[0], score: Math.max(nameScore(line.description, floor[0]), 0.75) }];
    }
    return [];
}

function pickSingleUnsoldMatch(unsoldMatches, line) {
    if (!unsoldMatches.length) return [];
    if (unsoldMatches.length === 1) return unsoldMatches;

    const sorted = [...unsoldMatches].sort((a, b) => b.score - a.score);
    const best = sorted[0].score;
    const tier = sorted.filter(entry => entry.score >= best - 0.05);
    if (tier.length === 1) return tier;

    const shopTokens = tokens(line.description);
    const exclusive = tier.filter(entry => {
        const label = normalizeName(itemLabel(entry.item));
        return shopTokens.some(token => token.length >= 4 && label.includes(token));
    });
    if (exclusive.length === 1) return exclusive;

    return [];
}

function nameScore(shopDescription, item) {
    const shop = normalizeName(shopDescription);
    const name = normalizeName(item.name);
    const description = normalizeName(item.description);
    if (!shop) return 0;
    if (shop === name || shop === description) return 1;

    const shopTokens = tokens(shopDescription);
    const itemTokens = [...new Set([...tokens(item.name), ...tokens(item.description)])];
    if (!shopTokens.length || !itemTokens.length) return 0;

    const overlap = shopTokens.filter(token => itemTokens.includes(token));
    if (!overlap.length) return 0;

    const shopSubset = shopTokens.every(token => itemTokens.includes(token));
    const itemSubset = itemTokens.every(token => shopTokens.includes(token));
    const ratio = overlap.length / Math.min(shopTokens.length, itemTokens.length);

    if ((shopSubset || itemSubset) && ratio >= 0.6) return 0.9;
    if (ratio >= 0.75) return 0.8;
    if (overlap.length >= 2 && ratio >= 0.5) return 0.7;

    const longShop = shopTokens.filter(token => token.length >= 5);
    const longItem = itemTokens.filter(token => token.length >= 5);
    const contained = longShop.some(token => longItem.includes(token) || name.includes(token) || description.includes(token))
        || longItem.some(token => shop.includes(token));
    if (contained && pricesWouldLikelyAlign(shopTokens, itemTokens)) return 0.75;
    return 0;
}

function pricesWouldLikelyAlign(shopTokens, itemTokens) {
    return shopTokens.some(token => token.length >= 5 && itemTokens.includes(token));
}

function itemLabel(item) {
    return item.description || item.name || 'Untitled';
}

function isGift(item) {
    return !!(item && item.isGift);
}

function candidateFromItem(item, score) {
    return {
        _id: item._id,
        name: item.name || '',
        description: item.description || '',
        price: item.price,
        status: item.status,
        customer: item.customer,
        dateSold: item.dateSold || '',
        saleId: item.saleId || '',
        score
    };
}

function findExistingSale(sales, line) {
    return (sales || []).find(sale => {
        if (!pricesMatch(sale.listedPrice ?? sale.salePrice ?? sale.price, line.price)
            && !pricesMatch(sale.listedPrice, line.price)) {
            const salePrice = sale.listedPrice ?? sale.amountPaid ?? sale.price;
            if (!pricesMatch(salePrice, line.price)) return false;
        }
        const score = nameScore(line.description, { name: sale.itemName, description: sale.itemName });
        return score >= 0.7 && isShopConsignmentCustomer(sale.customer);
    }) || null;
}

function matchLine(line, inventory = [], sales = [], options = {}) {
    const exclude = new Set((options.excludeItemIds || []).map(String));
    const shopItems = (inventory || []).filter(item => isShopConsignmentCustomer(item.customer));
    const scored = shopItems
        .map(item => ({ item, score: nameScore(line.description, item) }))
        .filter(entry => entry.score >= 0.7 && tagPriceMatchesItem(line, entry.item))
        .sort((a, b) => b.score - a.score);
    const giftMatches = scored.filter(entry => isGift(entry.item));
    const usable = scored.filter(entry => !isGift(entry.item) && !exclude.has(itemKey(entry.item)));

    const soldMatches = usable.filter(entry => entry.item.status === 'sold');
    const rawUnsold = usable.filter(entry => entry.item.status !== 'sold');
    let unsoldMatches = pickSingleUnsoldMatch(rawUnsold, line);
    if (unsoldMatches.length !== 1) {
        const genericPick = pickGenericSingleFloorMatch(line, shopItems, exclude);
        if (genericPick.length === 1) {
            unsoldMatches = genericPick;
        }
    }
    const existingSale = findExistingSale(sales, line);

    if (unsoldMatches.length === 1) {
        const genericSingle = isGenericShopLine(line.description)
            && pickGenericSingleFloorMatch(line, shopItems, exclude).length === 1;
        return {
            outcome: 'unique_match',
            reason: genericSingle ? 'generic-tag-single-floor' : 'name-price-qty',
            item: candidateFromItem(unsoldMatches[0].item, unsoldMatches[0].score),
            candidates: unsoldMatches.map(entry => candidateFromItem(entry.item, entry.score))
        };
    }

    if (rawUnsold.length > 1 || unsoldMatches.length > 1) {
        const floorAtTag = pickGenericSingleFloorMatch(line, shopItems, exclude);
        const stillCompleted = (shopItems || []).filter(item =>
            isShopConsignmentCustomer(item.customer)
            && !isGift(item)
            && item.status === 'completed'
            && tagPriceMatchesItem(line, item)
        );
        return {
            outcome: 'ambiguous',
            reason: stillCompleted.length > 1 ? 'generic-multiple-on-floor' : 'multiple-unsold',
            floorCountAtTag: stillCompleted.length,
            candidates: (rawUnsold.length ? rawUnsold : usable).map(entry => candidateFromItem(entry.item, entry.score))
        };
    }

    let reconciledSold = pickSingleUnsoldMatch(soldMatches, line);
    if (!reconciledSold.length && existingSale) {
        return {
            outcome: 'already_sold',
            reason: 'sale-record',
            candidates: soldMatches.map(entry => candidateFromItem(entry.item, entry.score)),
            existingSale: {
                id: existingSale.id,
                itemName: existingSale.itemName,
                dateSold: existingSale.dateSold,
                listedPrice: existingSale.listedPrice,
                commission: existingSale.commission
            }
        };
    }
    if (reconciledSold.length === 1) {
        return {
            outcome: 'already_sold',
            reason: 'inventory-sold',
            item: candidateFromItem(reconciledSold[0].item, reconciledSold[0].score),
            candidates: soldMatches.map(entry => candidateFromItem(entry.item, entry.score)),
            existingSale: existingSale ? {
                id: existingSale.id,
                itemName: existingSale.itemName,
                dateSold: existingSale.dateSold,
                listedPrice: existingSale.listedPrice,
                commission: existingSale.commission
            } : null
        };
    }
    if (soldMatches.length > 1) {
        return {
            outcome: 'ambiguous',
            reason: 'multiple-sold-reconcile',
            candidates: soldMatches.map(entry => candidateFromItem(entry.item, entry.score))
        };
    }

    if (giftMatches.length) {
        return {
            outcome: 'skipped_gift',
            reason: 'website-item-is-gift',
            candidates: giftMatches.map(entry => candidateFromItem(entry.item, entry.score))
        };
    }

    return {
        outcome: 'no_match',
        reason: 'not-in-embroidery-inventory',
        candidates: []
    };
}

function matchParsedEmail(parsed, inventory, sales) {
    const assigned = new Set();
    const rows = [];
    for (const line of parsed.items || []) {
        const match = matchLine(line, inventory, sales, {
            excludeItemIds: [...assigned]
        });
        const matchedId = match.item?._id ?? match.candidates?.[0]?._id;
        if ((match.outcome === 'unique_match' || match.outcome === 'already_sold') && matchedId != null) {
            assigned.add(String(matchedId));
        }
        rows.push({ line, match });
    }
    return rows;
}

module.exports = {
    normalizeName,
    nameScore,
    pricesMatch,
    tagPriceMatchesItem,
    registerAmountFromLine,
    itemQuantity,
    isGenericShopLine,
    pickGenericSingleFloorMatch,
    matchLine,
    matchParsedEmail,
    itemLabel
};
