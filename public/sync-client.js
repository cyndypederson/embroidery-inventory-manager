/* global window, document, fetch */
'use strict';

(function initSyncClient(global) {
    const POLL_MS = 5000;
    let serverRevision = 0;
    let pollTimer = null;
    let isDirty = false;
    let onReload = null;
    let onConflict = null;
    let onRemoteChange = null;

    function setRevision(meta) {
        if (meta && meta.revision != null) {
            serverRevision = Number(meta.revision);
        }
    }

    function getRevision() {
        return serverRevision;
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
        const rev = baseRevision != null ? baseRevision : serverRevision;
        const res = await fetch('/api/sync/patch', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ baseRevision: rev, changes })
        });
        if (res.status === 409) {
            const body = await res.json().catch(() => ({}));
            if (body.meta) setRevision(body.meta);
            if (onConflict) onConflict(body);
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
        if (document.visibilityState !== 'visible') return;
        try {
            const status = await fetchStatus();
            const remote = Number(status.revision);
            if (remote === serverRevision) return;
            if (onRemoteChange) onRemoteChange(status);
            if (isDirty) return;
            setRevision(status);
            if (onReload) await onReload(status);
        } catch (_) {
            /* ignore transient network errors */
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
        setDirty,
        configure,
        savePatch,
        fetchStatus,
        startPolling,
        stopPolling,
        pollOnce
    };
})(typeof window !== 'undefined' ? window : globalThis);