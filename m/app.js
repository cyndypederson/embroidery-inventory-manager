'use strict';

const state = {
    tab: 'floor',
    inventory: [],
    customers: [],
    sales: [],
    moreView: null,
    projectEditorOpen: false,
    projectEdit: null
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

async function patchDelete(item) {
    if (item._id == null) throw new Error('Cannot delete: missing record id');
    await window.StitchSync.savePatch([{ collection: 'inventory', op: 'delete', doc: { _id: item._id } }]);
}

function newClientRecordId(index = 0) {
    return `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 9)}`;
}

function expandQuantityIntoIndividualRecords(baseRecord, quantity) {
    const count = Math.max(1, Math.min(50, parseInt(quantity, 10) || 1));
    const unitPrice = parseFloat(baseRecord.price) || 0;
    const records = [];
    for (let i = 0; i < count; i++) {
        records.push({
            ...baseRecord,
            _id: newClientRecordId(i),
            quantity: 1,
            totalValue: unitPrice
        });
    }
    return records;
}

function isProjectItem(item) {
    if (!item || item.type === 'inventory') return false;
    return item.type === 'project' || !item.type;
}

function projectList() {
    const q = ($('mSearch')?.value || '').toLowerCase().trim();
    return state.inventory.filter(i => {
        if (!isProjectItem(i)) return false;
        if (!q) return true;
        const hay = [i.description, i.name, i.customer, i.notes].filter(Boolean).join(' ').toLowerCase();
        return hay.includes(q);
    });
}

function populateProjectCustomers(selected) {
    const sel = $('mProjCustomer');
    if (!sel) return;
    const prev = selected != null ? selected : sel.value;
    const names = [...new Set(state.customers.map(c => c.name).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b, undefined, { sensitivity: 'base' })
    );
    sel.innerHTML = '<option value="">— None —</option>' + names.map(n =>
        `<option value="${esc(n)}">${esc(n)}</option>`
    ).join('');
    if (prev && names.includes(prev)) sel.value = prev;
}

function toggleProjectSaleDateField() {
    const status = $('mProjStatus')?.value;
    const wrap = $('mProjSaleDateWrap');
    const dateInput = $('mProjSaleDate');
    if (!wrap || !dateInput) return;
    const show = status === 'sold';
    wrap.hidden = !show;
    if (show && !dateInput.value) dateInput.value = new Date().toISOString().slice(0, 10);
}

const projectFieldLabels = {
    description: 'Description',
    status: 'Status',
    price: 'Price',
    customer: 'Customer',
    dueDate: 'Due date',
    notes: 'Notes'
};

function projectFormValues() {
    return {
        description: $('mProjDescription').value.trim(),
        status: $('mProjStatus').value || 'pending',
        price: Number.parseFloat($('mProjPrice').value) || 0,
        customer: $('mProjCustomer').value,
        dueDate: $('mProjDueDate').value || null,
        notes: $('mProjNotes').value
    };
}

function projectRecordValues(item) {
    return {
        description: String(item.description || item.name || '').trim(),
        status: item.status || 'pending',
        price: Number.parseFloat(item.price) || 0,
        customer: item.customer || '',
        dueDate: item.dueDate ? String(item.dueDate).slice(0, 10) : null,
        notes: item.notes || ''
    };
}

function mergeProjectEdit(item, draft, baseline) {
    const current = projectRecordValues(item);
    const updated = { ...item };
    const conflicts = [];
    for (const [field, label] of Object.entries(projectFieldLabels)) {
        if (draft[field] === baseline.form[field]) continue;
        if (current[field] !== baseline.record[field] && current[field] !== draft[field]) {
            conflicts.push(label);
        }
        updated[field] = draft[field];
        if (field === 'description') updated.name = draft.description;
        if (field === 'price') updated.totalValue = draft.price * (Number(item.quantity) || 1);
    }
    if (conflicts.length && !confirm(`Another device changed these fields: ${conflicts.join(', ')}. Save your values for these fields?`)) {
        return null;
    }
    return updated;
}

function openProjectEditor(index) {
    const isEdit = index != null && index >= 0;
    const form = $('mProjectForm');
    const title = $('mProjectSheetTitle');
    const delBtn = $('mProjectDelete');
    if (!form || !$('mProjectSheet')) return;

    form.reset();
    populateProjectCustomers('');
    const item = isEdit ? state.inventory[index] : null;
    if (isEdit && !item) return;
    $('mProjectIndex').value = item ? String(item._id) : '';

    if (title) title.textContent = isEdit ? 'Edit project' : 'Add project';
    if (delBtn) delBtn.hidden = !isEdit;

    if (isEdit) {
        $('mProjDescription').value = item.description || item.name || '';
        populateProjectCustomers(item.customer || '');
        $('mProjStatus').value = item.status || 'pending';
        $('mProjQuantity').value = String(item.quantity || 1);
        $('mProjPrice').value = item.price != null ? String(item.price) : '';
        $('mProjDueDate').value = item.dueDate ? String(item.dueDate).slice(0, 10) : '';
        $('mProjNotes').value = item.notes || '';
        if (item.dateSold) $('mProjSaleDate').value = String(item.dateSold).slice(0, 10);
        $('mProjQuantity').disabled = true;
    } else {
        $('mProjStatus').value = 'pending';
        $('mProjQuantity').value = '1';
        $('mProjQuantity').disabled = false;
    }
    toggleProjectSaleDateField();
    state.projectEdit = item ? { form: projectFormValues(), record: projectRecordValues(item) } : null;

    $('mProjectBackdrop').hidden = false;
    $('mProjectSheet').hidden = false;
    state.projectEditorOpen = true;
    window.StitchSync.setDirty(true);
    requestAnimationFrame(() => $('mProjectSheet').classList.add('open'));
    $('mProjDescription')?.focus();
}

function closeProjectEditor() {
    $('mProjectSheet')?.classList.remove('open');
    $('mProjectSheet').hidden = true;
    $('mProjectBackdrop').hidden = true;
    state.projectEditorOpen = false;
    state.projectEdit = null;
    window.StitchSync.setDirty(false);
}

async function saveProjectFromForm(e) {
    e.preventDefault();
    const draft = projectFormValues();
    const { description, status, price, customer, dueDate, notes } = draft;
    if (!description) {
        alert('Please enter a description.');
        return;
    }

    const projectId = $('mProjectIndex').value;

    try {
        if (projectId) {
            const index = state.inventory.findIndex(item => String(item._id) === projectId);
            const item = state.inventory[index];
            if (!item || !state.projectEdit) throw new Error('Project not found');
            const updated = mergeProjectEdit(item, draft, state.projectEdit);
            if (!updated) return;
            let sale = null;
            if (updated.status === 'sold' && item.status !== 'sold') {
                const dateSold = $('mProjSaleDate')?.value || new Date().toISOString().slice(0, 10);
                updated.dateSold = dateSold;
                sale = buildSimpleSale(updated, dateSold);
                updated.saleId = sale.id;
            }
            await patchItem(updated, sale);
            state.inventory[index] = updated;
            if (sale) state.sales.push(sale);
        } else {
            const qty = Math.max(1, Math.min(50, parseInt($('mProjQuantity')?.value, 10) || 1));
            const base = {
                name: description,
                description,
                quantity: 1,
                price,
                totalValue: price,
                type: 'project',
                status,
                priority: 'medium',
                dueDate,
                notes,
                customer,
                location: 'Not specified',
                patternLink: '',
                tags: '',
                reorderPoint: 0,
                dateAdded: new Date().toISOString(),
                photo: null,
                isGift: false
            };
            const records = expandQuantityIntoIndividualRecords(base, qty);
            const changes = [];
            const newSales = [];
            const dateSold = $('mProjSaleDate')?.value || new Date().toISOString().slice(0, 10);
            for (const record of records) {
                if (status === 'sold') {
                    record.dateSold = dateSold;
                    const sale = buildSimpleSale(record, dateSold, `sale-mobile-${record._id}`);
                    record.saleId = sale.id;
                    newSales.push(sale);
                    changes.push({ collection: 'sales', op: 'upsert', doc: sale });
                }
                changes.push({ collection: 'inventory', op: 'upsert', doc: record });
            }
            await window.StitchSync.savePatch(changes);
            state.inventory.push(...records);
            state.sales.push(...newSales);
        }
        closeProjectEditor();
        render();
    } catch (err) {
        if (err.status === 409) $('mSyncBanner').hidden = false;
        alert(err.message || 'Could not save project');
    }
}

async function deleteProjectAtIndex(index) {
    const item = state.inventory[index];
    if (!item) return;
    const label = item.description || item.name || 'this project';
    if (!confirm(`Delete “${label}”? This cannot be undone.`)) return;
    try {
        await patchDelete(item);
        state.inventory.splice(index, 1);
        closeProjectEditor();
        render();
    } catch (err) {
        if (err.status === 409) $('mSyncBanner').hidden = false;
        alert(err.message || 'Could not delete project');
    }
}

function buildSimpleSale(item, dateSold, id = `sale-${Date.now()}-${Math.floor(Math.random() * 90000 + 10000)}`) {
    const listed = (Number(item.price) || 0) * (Number(item.quantity) || 1);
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
    const items = projectList().slice(0, 120);
    panel.innerHTML = items.map(item => {
        const idx = state.inventory.indexOf(item);
        const price = ((item.quantity || 1) * (item.price || 0)).toFixed(2);
        return `<article class="m-card">
            <h3>${esc(item.description || item.name)}</h3>
            <div class="m-card-meta">${esc(item.status || 'pending')} · ${esc(item.customer || 'No customer')} · $${price}</div>
            <div class="m-card-actions">
                <button type="button" class="m-btn-sm m-btn-edit" data-edit-project="${idx}">Edit</button>
                <button type="button" class="m-btn-sm m-btn-danger-outline" data-delete-project="${idx}">Delete</button>
            </div>
        </article>`;
    }).join('') || '<p class="m-muted">No projects. Tap <strong>Add project</strong> above.</p>';
    panel.querySelectorAll('[data-edit-project]').forEach(btn => {
        btn.addEventListener('click', () => openProjectEditor(Number(btn.dataset.editProject)));
    });
    panel.querySelectorAll('[data-delete-project]').forEach(btn => {
        btn.addEventListener('click', () => deleteProjectAtIndex(Number(btn.dataset.deleteProject)));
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
    const addBtn = $('mAddProject');
    if (addBtn) addBtn.hidden = state.tab !== 'projects';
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
    if (!$('mSyncReload').onclick) $('mSyncReload').onclick = async () => {
        try {
            await loadSnapshot();
            $('mSyncBanner').hidden = true;
            render();
        } catch (error) {
            alert('Could not reload shared data. Your draft is still open.');
        }
    };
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

$('mAddProject')?.addEventListener('click', () => openProjectEditor(null));
$('mProjectForm')?.addEventListener('submit', saveProjectFromForm);
$('mProjectClose')?.addEventListener('click', closeProjectEditor);
$('mProjectBackdrop')?.addEventListener('click', closeProjectEditor);
$('mProjectDelete')?.addEventListener('click', () => {
    const projectId = $('mProjectIndex').value;
    const index = state.inventory.findIndex(item => String(item._id) === projectId);
    if (index >= 0) deleteProjectAtIndex(index);
});
$('mProjStatus')?.addEventListener('change', toggleProjectSaleDateField);

trySession().catch(() => showApp(false));