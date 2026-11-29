'use strict';

const state = {
    tab: 'floor',
    inventory: [],
    customers: [],
    sales: [],
    moreView: null
};

function $(id) { return document.getElementById(id); }

function esc(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
}

function isConsignment(item) {
    const c = String(item.customer || '').toLowerCase();
    return c.includes('flippin') || c.includes('first avenue') || c.includes('shop');
}

function completedItems() {
    return state.inventory.filter(i =>
        i.status === 'completed' || i.status === 'sold' || i.status === 'discontinued' || i.status === 'gift'
    );
}

function floorFilter(item) {
    const f = $('mFloorFilter')?.value || 'on_floor';
    if (f === 'on_floor' && item.status !== 'completed') return false;
    if (f === 'sold' && item.status !== 'sold') return false;
    if (f === 'discontinued' && item.status !== 'discontinued') return false;
    const q = ($('mSearch')?.value || '').toLowerCase().trim();
    if (!q) return true;
    const hay = [item.description, item.name, item.customer, item.notes].filter(Boolean).join(' ').toLowerCase();
    return hay.includes(q);
}

function badge(item) {
    if (item.status === 'sold') return '<span class="m-badge m-badge-sold">Sold</span>';
    if (item.status === 'discontinued') return '<span class="m-badge m-badge-disc">Off floor</span>';
    return '<span class="m-badge m-badge-floor">Floor</span>';
}

async function apiLogin(user, pass) {
    const res = await fetch('/api/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: user, password: pass })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.message || body.error || 'Login failed');
    return body;
}

async function loadSnapshot() {
    const res = await fetch('/api/snapshot', { credentials: 'include' });
    if (res.status === 401) throw new Error('auth');
    if (!res.ok) throw new Error(`snapshot ${res.status}`);
    const data = await res.json();
    if (data.meta && window.StitchSync) window.StitchSync.setRevision(data.meta);
    state.inventory = data.inventory || [];
    state.customers = data.customers || [];
    state.sales = data.sales || [];
}

async function patchItem(item, sale) {
    const changes = [{ collection: 'inventory', op: 'upsert', doc: item }];
    if (sale) changes.push({ collection: 'sales', op: 'upsert', doc: sale });
  await window.StitchSync.savePatch(changes);
}

function buildSimpleSale(item, dateSold) {
    const listed = (Number(item.price) || 0) * (Number(item.quantity) || 1);
    const id = `sale-${Date.now()}-${Math.floor(Math.random() * 90000 + 10000)}`;
    return {
        id,
        saleSource: 'mobile-app',
        itemId: item._id,
        saleType: 'inventory',
        itemName: item.description || item.name,
        customer: item.customer,
        quantity: item.quantity || 1,
        listedPrice: listed,
        salePrice: listed,
        amountPaid: listed,
        saleChannel: 'shop',
        dateSold,
        commission: 10
    };
}

async function markSold(index) {
    const item = state.inventory[index];
    if (!item || item.status === 'sold') return;
    const dateSold = prompt('Sale date (YYYY-MM-DD)', new Date().toISOString().slice(0, 10));
    if (!dateSold) return;
    const updated = { ...item, status: 'sold', dateSold };
    const sale = buildSimpleSale(updated, dateSold);
    updated.saleId = sale.id;
    try {
        await patchItem(updated, sale);
        state.inventory[index] = updated;
        state.sales.push(sale);
        render();
    } catch (e) {
        if (e.status === 409) $('mSyncBanner').hidden = false;
        alert(e.message || 'Could not save');
    }
}

function renderFloor(panel) {
    $('mFloorFilter').style.display = '';
    const items = completedItems().filter(floorFilter);
    if (!items.length) {
        panel.innerHTML = '<p class="m-muted">No items match.</p>';
        return;
    }
    panel.innerHTML = items.map((item) => {
        const idx = state.inventory.indexOf(item);
        const price = ((item.quantity || 1) * (item.price || 0)).toFixed(2);
        const soldBtn = item.status === 'completed'
            ? `<button type="button" class="m-btn-sm m-btn-success" data-sold="${idx}">Mark sold</button>`
            : '';
        return `<article class="m-card">
            <h3>${esc(item.description || item.name)}${badge(item)}</h3>
            <div class="m-card-meta">${esc(item.customer || 'No customer')} · $${price}</div>
            <div class="m-card-actions">${soldBtn}</div>
        </article>`;
    }).join('');
    panel.querySelectorAll('[data-sold]').forEach(btn => {
        btn.addEventListener('click', () => markSold(Number(btn.dataset.sold)));
    });
}

function renderProjects(panel) {
    $('mFloorFilter').style.display = 'none';
    const q = ($('mSearch')?.value || '').toLowerCase().trim();
    const items = state.inventory.filter(i => {
        if (i.type === 'inventory') return false;
        if (q) {
            const hay = [i.description, i.name, i.customer].filter(Boolean).join(' ').toLowerCase();
            if (!hay.includes(q)) return false;
        }
        return true;
    }).slice(0, 80);
    panel.innerHTML = items.map(item => {
        const idx = state.inventory.indexOf(item);
        return `<article class="m-card">
            <h3>${esc(item.description || item.name)}</h3>
            <div class="m-card-meta">${esc(item.status)} · ${esc(item.customer || '')}</div>
            <div class="m-card-actions">
                <button type="button" class="m-btn-sm" data-status="${idx}">Cycle status</button>
            </div>
        </article>`;
    }).join('') || '<p class="m-muted">No projects.</p>';
    panel.querySelectorAll('[data-status]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const i = Number(btn.dataset.status);
            const item = state.inventory[i];
            const order = ['pending', 'in-progress', 'completed', 'sold'];
            const cur = order.indexOf(item.status) >= 0 ? order.indexOf(item.status) : 0;
            const next = order[(cur + 1) % order.length];
            const updated = { ...item, status: next };
            try {
                await patchItem(updated, null);
                state.inventory[i] = updated;
                render();
            } catch (e) {
                if (e.status === 409) $('mSyncBanner').hidden = false;
            }
        });
    });
}

function renderWip(panel) {
    $('mFloorFilter').style.display = 'none';
    const items = state.inventory.filter(i => i.status === 'in-progress' || i.status === 'work-in-progress');
    panel.innerHTML = items.length
        ? items.map(item => `<article class="m-card"><h3>${esc(item.description || item.name)}</h3>
            <div class="m-card-meta">${esc(item.customer || '')}</div></article>`).join('')
        : '<p class="m-muted">Nothing in progress.</p>';
}

function renderSales(panel) {
    $('mFloorFilter').style.display = 'none';
    const recent = [...state.sales].sort((a, b) => String(b.dateSold).localeCompare(String(a.dateSold))).slice(0, 40);
    panel.innerHTML = recent.map(s => `<article class="m-card">
        <h3>${esc(s.itemName)}</h3>
        <div class="m-card-meta">${esc(s.dateSold)} · $${Number(s.amountPaid || s.salePrice || 0).toFixed(2)}</div>
    </article>`).join('') || '<p class="m-muted">No sales yet.</p>';
}

function renderMore(panel) {
    $('mFloorFilter').style.display = 'none';
    if (state.moreView === 'customers') {
        panel.innerHTML = state.customers.map(c => `<article class="m-card"><h3>${esc(c.name)}</h3></article>`).join('')
            || '<p class="m-muted">No customers.</p>';
        return;
    }
    if (state.moreView === 'inventory') {
        const stock = state.inventory.filter(i => i.type === 'inventory');
        panel.innerHTML = stock.slice(0, 60).map(i => `<article class="m-card"><h3>${esc(i.description)}</h3>
            <div class="m-card-meta">Qty ${i.quantity || 0}</div></article>`).join('') || '<p class="m-muted">No supply items.</p>';
        return;
    }
    if (state.moreView === 'reports') {
        const sold = state.sales.length;
        const floor = state.inventory.filter(i => i.status === 'completed').length;
        panel.innerHTML = `<article class="m-card"><h3>Quick stats</h3>
            <div class="m-card-meta">On floor: ${floor}<br>Total sales rows: ${sold}</div>
            <p class="m-muted">Open desktop for full reports.</p></article>`;
        return;
    }
    panel.innerHTML = '<p class="m-muted">Tap <strong>More</strong> in the tab bar for customers, inventory, and reports.</p>';
}

function render() {
    const panel = $('mPanel');
    if (!panel) return;
    if (state.tab === 'floor') renderFloor(panel);
    else if (state.tab === 'projects') renderProjects(panel);
    else if (state.tab === 'wip') renderWip(panel);
    else if (state.tab === 'sales') renderSales(panel);
    else renderMore(panel);
}

function showApp(show) {
    $('mLoginGate').hidden = show;
    $('mApp').hidden = !show;
    $('mBottomNav').hidden = !show;
    $('mLogoutBtn').hidden = !show;
}

function initSync() {
    if (!window.StitchSync) return;
    window.StitchSync.configure({
        onConflict: () => { $('mSyncBanner').hidden = false; },
        onReload: async () => {
            await loadSnapshot();
            $('mSyncBanner').hidden = true;
            render();
        }
    });
    $('mSyncReload')?.addEventListener('click', async () => {
        await loadSnapshot();
        $('mSyncBanner').hidden = true;
        render();
    });
    window.StitchSync.startPolling();
}

async function afterLogin() {
    await loadSnapshot();
    showApp(true);
    initSync();
    render();
}

async function trySession() {
    try {
        await loadSnapshot();
        showApp(true);
        initSync();
        render();
    } catch (e) {
        if (e.message === 'auth') showApp(false);
        else throw e;
    }
}

document.getElementById('mLoginBtn')?.addEventListener('click', async () => {
    const err = $('mLoginError');
    err.hidden = true;
    try {
        await apiLogin($('mLoginUser').value, $('mLoginPass').value);
        await afterLogin();
    } catch (e) {
        err.textContent = e.message;
        err.hidden = false;
    }
});

$('mLogoutBtn')?.addEventListener('click', async () => {
    await fetch('/api/logout', { method: 'POST', credentials: 'include' });
    window.StitchSync?.stopPolling();
    showApp(false);
});

document.querySelectorAll('.m-tab').forEach(tab => {
    tab.addEventListener('click', () => {
        const name = tab.dataset.tab;
        if (name === 'more') {
            $('mSheetBackdrop').hidden = false;
            $('mMoreSheet').hidden = false;
            requestAnimationFrame(() => $('mMoreSheet').classList.add('open'));
            return;
        }
        state.tab = name;
        state.moreView = null;
        document.querySelectorAll('.m-tab').forEach(t => t.classList.toggle('active', t === tab));
        render();
    });
});

function closeSheet() {
    $('mMoreSheet').classList.remove('open');
    $('mMoreSheet').hidden = true;
    $('mSheetBackdrop').hidden = true;
}

$('mMoreClose')?.addEventListener('click', closeSheet);
$('mSheetBackdrop')?.addEventListener('click', closeSheet);

document.querySelectorAll('.m-sheet-item[data-goto]').forEach(btn => {
    btn.addEventListener('click', () => {
        state.tab = 'more';
        state.moreView = btn.dataset.goto;
        document.querySelectorAll('.m-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === 'more'));
        closeSheet();
        render();
    });
});

['mSearch', 'mFloorFilter'].forEach(id => {
    $(id)?.addEventListener('input', () => render());
    $(id)?.addEventListener('change', () => render());
});

trySession().catch(() => showApp(false));