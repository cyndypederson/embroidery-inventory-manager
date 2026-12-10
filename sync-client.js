/* Browser sync client — also at public/sync-client.js */
'use strict';

(function initSyncClient(global) {
    const POLL_MS = 5000;
    let serverRevision = null;
    let conflictPending = false;
    let polling = false;
    let reloading = false;
    let pollTimer = null;
    let isDirty = false;
    let onReload = null;
    let onConflict = null;
    let onRemoteChange = null;

    function setRevision(meta) {
        if (meta && meta.revision != null) {
            serverRevision = Number(meta.revision);
            conflictPending = false;
        }
    }

    function getRevision() {
        return serverRevision;
    }

    function writableRevision() {
        if (conflictPending || reloading || serverRevision === null) {
            throw Object.assign(new Error('Reload current data before saving'), { status: 409 });
        }
        return serverRevision;
    }

    function reportConflict(meta) {
        conflictPending = true;
        if (onConflict) onConflict({ meta });
    }

    function setDirty(flag) {
        isDirty = !!flag;
    }

    function configure(hooks) {
        if (hooks.onReload) onReload = hooks.onReload;
        if (hooks.onConflict) onConflict = hooks.onConflict;
        if (hooks.onRemoteChange) onRemoteChange = hooks.onRemoteChange;
    }

    async function fetchStatus() {
        const res = await fetch('/api/sync-status', { credentials: 'include' });
        if (!res.ok) throw new Error(`sync-status ${res.status}`);
        return res.json();
    }

    async function savePatch(changes, { baseRevision } = {}) {
        const currentRevision = writableRevision();
        const rev = baseRevision ?? currentRevision;
        const res = await fetch('/api/sync/patch', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ baseRevision: rev, changes })
        });
        if (res.status === 409) {
            const body = await res.json().catch(() => ({}));
            reportConflict(body.meta);
            const err = new Error('Revision conflict');
            err.status = 409;
            throw err;
        }
        if (!res.ok) {
            const text = await res.text().catch(() => res.statusText);
            throw new Error(`sync patch failed: ${res.status} ${text}`);
        }
        const data = await res.json();
        if (data.meta) setRevision(data.meta);
        return data;
    }

    async function pollOnce() {
        if (document.visibilityState !== 'visible' || polling) return;
        polling = true;
        try {
            const status = await fetchStatus();
            const remote = Number(status.revision);
            if (remote <= serverRevision || conflictPending) return;
            if (onRemoteChange) onRemoteChange(status);
            if (isDirty || !onReload) return;
            reloading = true;
            await onReload(status);
        } catch (error) {
            console.warn('Could not refresh shared data:', error.message);
        } finally {
            reloading = false;
            polling = false;
        }
    }

    function startPolling() {
        stopPolling();
        pollTimer = setInterval(pollOnce, POLL_MS);
        pollOnce();
    }

    function stopPolling() {
        if (pollTimer) {
            clearInterval(pollTimer);
            pollTimer = null;
        }
    }

    global.StitchSync = {
        setRevision,
        getRevision,
        writableRevision,
        reportConflict,
        setDirty,
        configure,
        savePatch,
        fetchStatus,
        startPolling,
        stopPolling,
        pollOnce
    };
})(typeof window !== 'undefined' ? window : globalThis);