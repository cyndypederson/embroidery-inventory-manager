'use strict';

const statusMessage = document.querySelector('#status');
const signIn = document.querySelector('#sign-in');
const account = document.querySelector('#account');
const feedback = document.querySelector('#feedback');
let currentAccount;
let statusRequest = 0;

async function request(route, body) {
    const response = await fetch(route, body === undefined ? {} : {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || data.message || 'The request could not be completed');
    return data;
}

async function updateSession() {
    const requestId = ++statusRequest;
    const session = await request('/api/auth/status');
    if (requestId !== statusRequest) return;
    const nextAccount = session.authenticated ? session.username : undefined;
    if (nextAccount !== currentAccount || !nextAccount) feedback.reset();
    currentAccount = nextAccount;
    account.hidden = !session.authenticated;
    signIn.hidden = session.authenticated;
    statusMessage.textContent = session.authenticated ? 'Signed in to TEST.' : 'Sign in or register with an invitation.';
}

function bindForm(id, route, onSuccess) {
    const form = document.querySelector('#' + id);
    form.addEventListener('submit', async event => {
        event.preventDefault();
        const button = form.querySelector('button');
        button.disabled = true;
        try {
            const body = Object.fromEntries(new FormData(form));
            if (form === feedback) body.account = currentAccount;
            await request(route, body);
            form.reset();
            await onSuccess();
        } catch (error) {
            statusMessage.textContent = error.message;
        } finally {
            button.disabled = false;
        }
    });
}

bindForm('login', '/api/login', updateSession);
bindForm('register', '/api/beta/register', () => {
    statusMessage.textContent = 'Your TEST account is ready. Sign in to continue.';
    document.querySelector('#login input').focus();
});
bindForm('feedback', '/api/beta/feedback', () => {
    statusMessage.textContent = 'Feedback sent.';
});

document.querySelector('#logout').addEventListener('click', async () => {
    try {
        await request('/api/logout', {});
        await updateSession();
    } catch (error) {
        statusMessage.textContent = error.message;
    }
});

window.addEventListener('pageshow', () => {
    updateSession().catch(() => {
        currentAccount = undefined;
        feedback.reset();
        account.hidden = true;
        signIn.hidden = false;
        statusMessage.textContent = 'Could not check sign-in. Try again.';
    });
});
