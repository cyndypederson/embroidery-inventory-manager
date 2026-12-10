// Brand assets (header, favicon, hang tags, price tags, invoices)
const BRAND_LOGO_PATH = '/logos/my-logo.png';
const BRAND_LOGO_FALLBACK = '/logos/stitchcraft-logo.svg';

// Data storage
let inventory = [];
let customers = [];
let sales = [];
let invoices = [];

// Tenant configuration (loaded from /api/config)
let tenantConfig = {
    tenantId: 'embroidery',
    appTitle: 'CyndyP StitchCraft Inventory Management',
    enabledTabs: ['projects', 'inventory', 'customers', 'wip', 'completed', 'sales', 'reports', 'data'],
    defaultShopCustomer: '',
    hideTags: false,
    multiUserEnabled: false,
    partnerUsername: 'akeeler',
    knittingSiteUrl: '',
    embroiderySiteUrl: ''
};
let currentUserIsDbUser = false;
let partnerAccountExists = false;

async function loadTenantConfig() {
    try {
        const response = await fetch('/api/config');
        if (response.ok) {
            tenantConfig = { ...tenantConfig, ...await response.json() };
        }
    } catch (error) {
        console.warn('Could not load tenant config, using defaults:', error);
    }
    applyTenantConfig();
}

function isKnittingTenant() {
    return tenantConfig.tenantId === 'knitting';
}

function getDefaultShopCustomer() {
    return tenantConfig.defaultShopCustomer || '';
}

function applyTenantCustomerDefault(customerValue) {
    if (customerValue) return customerValue;
    return getDefaultShopCustomer();
}

function applyTenantConfig() {
    const titleEl = document.getElementById('appTitle');
    if (titleEl) {
        titleEl.textContent = tenantConfig.appTitle;
    }
    document.title = tenantConfig.appTitle;

    const enabled = new Set(tenantConfig.enabledTabs || []);
    document.querySelectorAll('.nav-btn[data-tab]').forEach(btn => {
        const tab = btn.getAttribute('data-tab');
        btn.style.display = enabled.has(tab) ? '' : 'none';
    });
    document.querySelectorAll('.mobile-tab-btn[data-tab]:not([data-tab="more"]), .mobile-more-item[data-tab]').forEach(btn => {
        const tab = btn.getAttribute('data-tab');
        btn.style.display = enabled.has(tab) ? '' : 'none';
    });

    if (tenantConfig.hideTags) {
        document.querySelectorAll('[data-tags-field]').forEach(el => {
            el.style.display = 'none';
        });
    }

    const knittingLink = document.getElementById('knittingSiteLink');
    if (knittingLink) {
        if (tenantConfig.knittingSiteUrl && !isKnittingTenant()) {
            knittingLink.href = tenantConfig.knittingSiteUrl;
            knittingLink.style.display = '';
        } else {
            knittingLink.style.display = 'none';
        }
    }

    const embroideryLink = document.getElementById('embroiderySiteLink');
    if (embroideryLink) {
        if (isKnittingTenant() && tenantConfig.embroiderySiteUrl) {
            embroideryLink.href = tenantConfig.embroiderySiteUrl;
            embroideryLink.style.display = '';
        } else {
            embroideryLink.style.display = 'none';
        }
    }

    const activeBtn = document.querySelector('.nav-btn.active');
    const activeTab = activeBtn && activeBtn.style.display === 'none'
        ? null
        : activeBtn?.getAttribute('data-tab');
    if (!activeTab || !enabled.has(activeTab)) {
        const firstTab = tenantConfig.enabledTabs[0] || 'projects';
        const firstBtn = document.querySelector(`.nav-btn[data-tab="${firstTab}"]`);
        if (firstBtn) {
            document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
            document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
            firstBtn.classList.add('active');
            const content = document.getElementById(firstTab);
            if (content) content.classList.add('active');
        }
    }
}

async function checkPartnerAccountStatus() {
    if (!tenantConfig.multiUserEnabled) return;
    try {
        const response = await fetch('/api/users/status');
        if (response.ok) {
            const data = await response.json();
            partnerAccountExists = !!data.partnerExists;
            updatePartnerSetupUI();
        }
    } catch (error) {
        console.warn('Could not check partner account status:', error);
    }
}

function updatePartnerSetupUI() {
    const setupBtn = document.getElementById('partnerSetupBtn');
    const partnerLabel = document.getElementById('partnerSetupUsername');
    if (partnerLabel) partnerLabel.textContent = tenantConfig.partnerUsername;
    if (!setupBtn) return;
    const showSetup = tenantConfig.multiUserEnabled &&
        isAuthenticated &&
        !currentUserIsDbUser &&
        !partnerAccountExists;
    setupBtn.style.display = showSetup ? '' : 'none';
}

async function handlePartnerSetup(event) {
    event.preventDefault();
    const password = document.getElementById('partnerSetupPassword').value;
    const confirm = document.getElementById('partnerSetupPasswordConfirm').value;
    const errorDiv = document.getElementById('partnerSetupError');
    const errorText = document.getElementById('partnerSetupErrorText');

    errorDiv.style.display = 'none';
    if (password.length < 4) {
        errorText.textContent = 'Password must be at least 4 characters.';
        errorDiv.style.display = 'block';
        return;
    }
    if (password !== confirm) {
        errorText.textContent = 'Passwords do not match.';
        errorDiv.style.display = 'block';
        return;
    }

    try {
        const response = await fetch('/api/users/create', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ username: tenantConfig.partnerUsername, password })
        });
        const data = await response.json();
        if (response.ok && data.success) {
            partnerAccountExists = true;
            hidePartnerSetupModal();
            updatePartnerSetupUI();
            showNotification(`Partner account "${data.username}" created`, 'success');
        } else {
            errorText.textContent = data.error || 'Failed to create account';
            errorDiv.style.display = 'block';
        }
    } catch (error) {
        errorText.textContent = 'Failed to create account. Please try again.';
        errorDiv.style.display = 'block';
    }
}

function showPartnerSetupModal() {
    const modal = document.getElementById('partnerSetupModal');
    if (modal) modal.style.display = 'block';
}

function hidePartnerSetupModal() {
    const modal = document.getElementById('partnerSetupModal');
    const form = document.getElementById('partnerSetupForm');
    if (modal) modal.style.display = 'none';
    if (form) form.reset();
    const errorDiv = document.getElementById('partnerSetupError');
    if (errorDiv) errorDiv.style.display = 'none';
}

async function handlePartnerSetPassword(event) {
    event.preventDefault();
    const token = document.getElementById('partnerSetPasswordToken').value;
    const password = document.getElementById('partnerSetPasswordNew').value;
    const confirm = document.getElementById('partnerSetPasswordConfirm').value;
    const errorDiv = document.getElementById('partnerSetPasswordError');
    const errorText = document.getElementById('partnerSetPasswordErrorText');

    errorDiv.style.display = 'none';
    if (password.length < 4) {
        errorText.textContent = 'Password must be at least 4 characters.';
        errorDiv.style.display = 'block';
        return;
    }
    if (password !== confirm) {
        errorText.textContent = 'Passwords do not match.';
        errorDiv.style.display = 'block';
        return;
    }

    try {
        const response = await fetch('/api/users/set-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token, password })
        });
        const data = await response.json();
        if (response.ok && data.success) {
            hidePartnerSetPasswordModal();
            showNotification('Password set! You can now log in.', 'success');
            showAuthModal();
            const usernameInput = document.getElementById('adminUsername');
            if (usernameInput) usernameInput.value = tenantConfig.partnerUsername;
        } else {
            errorText.textContent = data.error || 'Failed to set password';
            errorDiv.style.display = 'block';
        }
    } catch (error) {
        errorText.textContent = 'Failed to set password. Please try again.';
        errorDiv.style.display = 'block';
    }
}

function showPartnerSetPasswordModal(token) {
    const modal = document.getElementById('partnerSetPasswordModal');
    const tokenInput = document.getElementById('partnerSetPasswordToken');
    if (tokenInput) tokenInput.value = token || '';
    if (modal) modal.style.display = 'block';
}

function hidePartnerSetPasswordModal() {
    const modal = document.getElementById('partnerSetPasswordModal');
    if (modal) modal.style.display = 'none';
}

function checkPartnerSetupUrl() {
    const params = new URLSearchParams(window.location.search);
    const setupToken = params.get('setup');
    if (setupToken && tenantConfig.multiUserEnabled) {
        showPartnerSetPasswordModal(setupToken);
        window.history.replaceState({}, document.title, window.location.pathname);
    }
}

function generateSaleId() {
    return `sale-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
}

const LEGACY_TENANT_STORAGE_KEYS = {
    inventory: 'embroideryInventory',
    customers: 'embroideryCustomers',
    sales: 'embroiderySales'
};

function getTenantStoragePrefix() {
    return (tenantConfig && tenantConfig.tenantId) || 'embroidery';
}

function tenantDataStorageKey(kind) {
    return `${getTenantStoragePrefix()}_${kind}`;
}

function readLocalStorageJsonForTenant(kind) {
    const key = tenantDataStorageKey(kind);
    let raw = localStorage.getItem(key);
    if (raw == null && LEGACY_TENANT_STORAGE_KEYS[kind]) {
        raw = localStorage.getItem(LEGACY_TENANT_STORAGE_KEYS[kind]);
        if (raw != null) {
            try {
                localStorage.setItem(key, raw);
            } catch (_) { /* quota */ }
        }
    }
    if (raw == null) return null;
    try {
        return JSON.parse(raw);
    } catch (_) {
        return null;
    }
}

// Performance optimization settings
const PERFORMANCE_CONFIG = {
    PAGINATION_SIZE: 50,
    CACHE_DURATION: 5 * 60 * 1000, // 5 minutes
    LAZY_LOAD_THRESHOLD: 100,
    VIRTUAL_SCROLL_THRESHOLD: 500
};

// Caching system
const cache = new Map();
const cacheTimestamps = new Map();

// Event listener management to prevent memory leaks
class EventManager {
    constructor() {
        this.listeners = new Map();
    }
    
    addListener(element, event, handler, options = {}) {
        const key = `${element.constructor.name}-${event}`;
        if (!this.listeners.has(key)) {
            this.listeners.set(key, []);
        }
        this.listeners.get(key).push({ element, event, handler, options });
        element.addEventListener(event, handler, options);
    }
    
    removeAllListeners() {
        this.listeners.forEach((listeners, key) => {
            listeners.forEach(({ element, event, handler, options }) => {
                element.removeEventListener(event, handler, options);
            });
        });
        this.listeners.clear();
    }
    
    removeListenersForElement(element) {
        this.listeners.forEach((listeners, key) => {
            const filtered = listeners.filter(listener => listener.element !== element);
            if (filtered.length === 0) {
                this.listeners.delete(key);
            } else {
                this.listeners.set(key, filtered);
            }
        });
    }
}

const eventManager = new EventManager();

function debugLog(...args) { if (isLocalhost()) { console.log(...args); } }
function debugError(...args) { if (isLocalhost()) { console.error(...args); } }
function debugWarn(...args) { if (isLocalhost()) { console.warn(...args); } }

// Filter state management
const filterState = {
    projects: {},
    inventory: {},
    customers: {},
    sales: {},
    wip: {},
    completed: {}
};

function saveCurrentFilters(tabName) {
    const filters = {};
    const tabPrefix = tabName === 'projects' ? '' : tabName;
    
    // Save search filters
    let searchInput = null;
    if (tabName === 'projects') {
        searchInput = document.getElementById('searchItems');
    } else if (tabName === 'completed') {
        searchInput = document.getElementById('completedSearchItems');
    } else {
        searchInput = document.getElementById(`${tabPrefix}Search`);
    }
    if (searchInput) filters.search = searchInput.value;
    
    // Save status filters
    const statusFilter = document.getElementById(tabName === 'projects' ? 'statusFilter' : `${tabPrefix}StatusFilter`);
    if (statusFilter) filters.status = statusFilter.value;
    
    // Save customer filters
    const customerFilter = document.getElementById(tabName === 'projects' ? 'customerFilter' : `${tabPrefix}CustomerFilter`);
    if (customerFilter) filters.customer = customerFilter.value;
    
    // Save location filters
    const locationFilter = document.getElementById(tabName === 'projects' ? 'locationFilter' : `${tabPrefix}LocationFilter`);
    if (locationFilter) filters.location = locationFilter.value;
    
    // Save category filters (for inventory)
    if (tabName === 'inventory') {
        const categoryFilter = document.getElementById('inventoryCategoryFilter');
        if (categoryFilter) filters.category = categoryFilter.value;
    }
    
    // Save priority and customer filters (for WIP)
    if (tabName === 'wip') {
        const priorityFilter = document.getElementById('wipPriorityFilter');
        if (priorityFilter) filters.priority = priorityFilter.value;
        const customerFilter = document.getElementById('wipCustomerFilter');
        if (customerFilter) filters.customer = customerFilter.value;
    }
    
    if (tabName === 'completed') {
        const dateFilter = document.getElementById('completedDateFilter');
        if (dateFilter) filters.date = dateFilter.value;
        const floorFilter = document.getElementById('completedFloorStatusFilter');
        if (floorFilter) filters.floorStatus = floorFilter.value;
        const tagsFilter = document.getElementById('completedTagsFilter');
        if (tagsFilter) filters.tags = tagsFilter.value;
    }
    
    if (tabName === 'sales') {
        const yearFilter = document.getElementById('salesYearFilter');
        if (yearFilter) filters.year = yearFilter.value;
        const quarterFilter = document.getElementById('salesQuarterFilter');
        if (quarterFilter) filters.quarter = quarterFilter.value;
        const monthFilter = document.getElementById('salesMonthFilter');
        if (monthFilter) filters.month = monthFilter.value;
    }
    
    filterState[tabName] = filters;
}

function restoreFilters(tabName) {
    const filters = filterState[tabName] || {};
    
    // Restore search filters
    let searchInput = null;
    if (tabName === 'projects') {
        searchInput = document.getElementById('searchItems');
    } else if (tabName === 'completed') {
        searchInput = document.getElementById('completedSearchItems');
    } else {
        searchInput = document.getElementById(`${tabName}Search`);
    }
    if (searchInput && filters.search !== undefined) {
        searchInput.value = filters.search;
    }
    
    // Restore status filters
    const statusFilter = document.getElementById(tabName === 'projects' ? 'statusFilter' : `${tabName}StatusFilter`);
    if (statusFilter && filters.status !== undefined) {
        statusFilter.value = filters.status;
    }
    
    // Restore customer filters
    const customerFilter = document.getElementById(tabName === 'projects' ? 'customerFilter' : `${tabName}CustomerFilter`);
    if (customerFilter && filters.customer !== undefined) {
        customerFilter.value = filters.customer;
    }
    
    // Restore location filters
    const locationFilter = document.getElementById(tabName === 'projects' ? 'locationFilter' : `${tabName}LocationFilter`);
    if (locationFilter && filters.location !== undefined) {
        locationFilter.value = filters.location;
    }
    
    // Restore category filters (for inventory)
    if (tabName === 'inventory' && filters.category !== undefined) {
        const categoryFilter = document.getElementById('inventoryCategoryFilter');
        if (categoryFilter) categoryFilter.value = filters.category;
    }
    
    // Restore priority and customer filters (for WIP)
    if (tabName === 'wip') {
        if (filters.priority !== undefined) {
        const priorityFilter = document.getElementById('wipPriorityFilter');
        if (priorityFilter) priorityFilter.value = filters.priority;
        }
        if (filters.customer !== undefined) {
            const customerFilter = document.getElementById('wipCustomerFilter');
            if (customerFilter) customerFilter.value = filters.customer;
        }
    }
    
    if (tabName === 'completed' && filters.date !== undefined) {
        const dateFilter = document.getElementById('completedDateFilter');
        if (dateFilter) dateFilter.value = filters.date;
    }
    if (tabName === 'completed' && filters.floorStatus !== undefined) {
        const floorFilter = document.getElementById('completedFloorStatusFilter');
        if (floorFilter) floorFilter.value = filters.floorStatus;
    }
    if (tabName === 'completed' && filters.tags !== undefined) {
        const tagsFilter = document.getElementById('completedTagsFilter');
        if (tagsFilter) tagsFilter.value = filters.tags;
    }
    
    if (tabName === 'sales') {
        if (filters.year !== undefined) {
            const yearFilter = document.getElementById('salesYearFilter');
            if (yearFilter) yearFilter.value = filters.year;
        }
        if (filters.quarter !== undefined) {
            const quarterFilter = document.getElementById('salesQuarterFilter');
            if (quarterFilter) quarterFilter.value = filters.quarter;
        }
        if (filters.month !== undefined) {
            const monthFilter = document.getElementById('salesMonthFilter');
            if (monthFilter) monthFilter.value = filters.month;
        }
    }
}

// Security utilities
class SecurityManager {
    static sanitizeInput(input) {
        if (typeof input !== 'string') return input;
        return input
            .replace(/[<>]/g, '') // Remove potential HTML tags
            .replace(/javascript:/gi, '') // Remove javascript: protocols
            .replace(/on\w+=/gi, '') // Remove event handlers
            .trim();
    }
    
    static validateInput(input, type = 'text') {
        if (!input || typeof input !== 'string') return false;
        
        switch (type) {
            case 'email':
                return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input);
            case 'number':
                return !isNaN(parseFloat(input)) && isFinite(input);
            case 'text':
                return input.length > 0 && input.length < 1000;
            default:
                return true;
        }
    }
    
    // Safe HTML insertion helper - always escapes user content
    static setSafeHTML(element, html) {
        if (!element) return;
        // For trusted HTML (like templates we control), we can use innerHTML
        // But we should still escape any user-provided content within the HTML
        element.innerHTML = html;
    }
    
    // Safe way to write to a new window document
    static writeToWindow(printWindow, htmlContent) {
        if (!printWindow || !printWindow.document) return;
        printWindow.document.open();
        printWindow.document.write(htmlContent);
        printWindow.document.close();
    }
    
    static escapeHtml(text) {
        if (text == null) return '';
        const map = {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#039;'
        };
        return String(text).replace(/[&<>"']/g, m => map[m]);
    }

    /** Template literal helper: static markup in strings; `${values}` are escaped. */
    static html(strings, ...values) {
        let out = '';
        strings.forEach((str, i) => {
            out += str;
            if (i < values.length) {
                out += SecurityManager.escapeHtml(values[i]);
            }
        });
        return out;
    }
}

// Pagination state
let currentPage = 1;
let totalPages = 1;
let currentPageSize = PERFORMANCE_CONFIG.PAGINATION_SIZE;

// Performance utilities
class PerformanceManager {
    static getCachedData(key) {
        const timestamp = cacheTimestamps.get(key);
        if (timestamp && Date.now() - timestamp < PERFORMANCE_CONFIG.CACHE_DURATION) {
            return cache.get(key);
        }
        return null;
    }
    
    static setCachedData(key, data) {
        cache.set(key, data);
        cacheTimestamps.set(key, Date.now());
    }
    
    static clearCache() {
        cache.clear();
        cacheTimestamps.clear();
    }
    
    static paginateData(data, page = 1, pageSize = PERFORMANCE_CONFIG.PAGINATION_SIZE) {
        const startIndex = (page - 1) * pageSize;
        const endIndex = startIndex + pageSize;
        const paginatedData = data.slice(startIndex, endIndex);
        const totalPages = Math.ceil(data.length / pageSize);
        
        return {
            data: paginatedData,
            currentPage: page,
            totalPages,
            totalItems: data.length,
            hasNextPage: page < totalPages,
            hasPrevPage: page > 1
        };
    }
    
    static debounce(func, wait) {
        let timeout;
        return function executedFunction(...args) {
            const later = () => {
                clearTimeout(timeout);
                func(...args);
            };
            clearTimeout(timeout);
            timeout = setTimeout(later, wait);
        };
    }
    
    static throttle(func, limit) {
        let inThrottle;
        return function() {
            const args = arguments;
            const context = this;
            if (!inThrottle) {
                func.apply(context, args);
                inThrottle = true;
                setTimeout(() => inThrottle = false, limit);
            }
        };
    }
}

// Pagination functions
function goToPage(tab, page) {
    if (page < 1 || page > totalPages) return;
    
    currentPage = page;
    
    // Update the appropriate table based on tab
    switch(tab) {
        case 'projects':
            loadInventoryTable();
            break;
        case 'inventory':
            loadInventoryItemsTable();
            break;
        case 'customers':
            loadCustomersTable();
            break;
        case 'sales':
            loadSalesTable();
            break;
    }
    
    updatePaginationControls(tab);
}

function changePageSize(tab, newSize) {
    currentPageSize = parseInt(newSize);
    currentPage = 1; // Reset to first page
    
    // Update the appropriate table
    switch(tab) {
        case 'projects':
            loadInventoryTable();
            break;
        case 'inventory':
            loadInventoryItemsTable();
            break;
        case 'customers':
            loadCustomersTable();
            break;
        case 'sales':
            loadSalesTable();
            break;
    }
    
    updatePaginationControls(tab);
}

function updatePaginationControls(tab) {
    const paginationInfo = document.getElementById(`${tab}PaginationInfo`);
    const firstBtn = document.getElementById(`${tab}FirstPage`);
    const prevBtn = document.getElementById(`${tab}PrevPage`);
    const nextBtn = document.getElementById(`${tab}NextPage`);
    const lastBtn = document.getElementById(`${tab}LastPage`);
    const pageNumbers = document.getElementById(`${tab}PageNumbers`);
    
    if (!paginationInfo) return;
    
    // Update pagination info
    const startItem = (currentPage - 1) * currentPageSize + 1;
    const endItem = Math.min(currentPage * currentPageSize, totalPages * currentPageSize);
    
    // Get the actual total count from the data
    let actualTotal = 0;
    if (tab === 'projects') {
        actualTotal = inventory.filter(item => item.type === 'project' || !item.type).length;
    } else if (tab === 'inventory') {
        actualTotal = inventory.filter(item => item.type === 'inventory').length;
    } else if (tab === 'customers') {
        actualTotal = customers.length;
    } else if (tab === 'sales') {
        actualTotal = sales.length;
    }
    
    paginationInfo.textContent = `Showing ${startItem}-${Math.min(endItem, actualTotal)} of ${actualTotal} items`;
    
    // Update button states
    if (firstBtn) firstBtn.disabled = currentPage === 1;
    if (prevBtn) prevBtn.disabled = currentPage === 1;
    if (nextBtn) nextBtn.disabled = currentPage === totalPages;
    if (lastBtn) lastBtn.disabled = currentPage === totalPages;
    
    // Update page numbers
    if (pageNumbers) {
        pageNumbers.innerHTML = '';
        const maxVisiblePages = 5;
        let startPage = Math.max(1, currentPage - Math.floor(maxVisiblePages / 2));
        let endPage = Math.min(totalPages, startPage + maxVisiblePages - 1);
        
        if (endPage - startPage + 1 < maxVisiblePages) {
            startPage = Math.max(1, endPage - maxVisiblePages + 1);
        }
        
        for (let i = startPage; i <= endPage; i++) {
            const pageBtn = document.createElement('button');
            pageBtn.className = `pagination-number ${i === currentPage ? 'active' : ''}`;
            pageBtn.textContent = i;
            pageBtn.onclick = () => goToPage(tab, i);
            pageNumbers.appendChild(pageBtn);
        }
    }
}

// Load Projects as Cards
function loadProjectsCards() {
    debugLog('🎯 loadProjectsCards() called');
    const container = document.getElementById('projectsCards');
    if (!container) {
        debugError('❌ projectsCards container not found');
        return;
    }
    
    debugLog('🧹 Clearing projectsCards container');
    container.innerHTML = '';
    
    // Filter projects only and apply current filters
    const projects = inventory.filter(item => {
        if (item.type !== 'project') return false;
        
        // Apply current filters
        const searchTerm = document.getElementById('searchItems')?.value.toLowerCase() || '';
        const statusFilter = document.getElementById('statusFilter')?.value || '';
        const customerFilter = document.getElementById('customerFilter')?.value || '';
        const locationFilter = document.getElementById('locationFilter')?.value || '';
        const priorityFilter = document.getElementById('priorityFilter')?.value || '';
        const dateRangeFilter = document.getElementById('dateRangeFilter')?.value || '';
        
        // Search filter
        const matchesSearch = !searchTerm || 
            item.description?.toLowerCase().includes(searchTerm) ||
            item.name?.toLowerCase().includes(searchTerm) ||
            item.notes?.toLowerCase().includes(searchTerm) ||
            item.customer?.toLowerCase().includes(searchTerm);
        
        // Status filter
        const matchesStatus = !statusFilter || item.status === statusFilter;
        
        // Customer filter
        const matchesCustomer = !customerFilter || item.customer === customerFilter;
        
        // Location filter
        const matchesLocation = !locationFilter || item.location === locationFilter;
        
        // Priority filter
        const itemPriority = item.priority || 'medium';
        const matchesPriority = !priorityFilter || itemPriority === priorityFilter;
        
        // Date range filter
        let matchesDateRange = true;
        if (dateRangeFilter) {
            const now = new Date();
            const itemDate = item.dueDate ? new Date(item.dueDate) : (item.dateAdded ? new Date(item.dateAdded) : null);
            
            if (itemDate) {
                switch (dateRangeFilter) {
                    case 'today':
                        matchesDateRange = itemDate.toDateString() === now.toDateString();
                        break;
                    case 'week':
                        const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
                        matchesDateRange = itemDate >= weekAgo;
                        break;
                    case 'month':
                        const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
                        matchesDateRange = itemDate >= monthAgo;
                        break;
                    case 'quarter':
                        const quarterAgo = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
                        matchesDateRange = itemDate >= quarterAgo;
                        break;
                    case 'year':
                        const yearAgo = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
                        matchesDateRange = itemDate >= yearAgo;
                        break;
                }
            } else {
                matchesDateRange = false; // No date means it doesn't match any date range
            }
        }
        
        return matchesSearch && matchesStatus && matchesCustomer && matchesLocation && matchesPriority && matchesDateRange;
    });
    
    if (projects.length === 0) {
        container.innerHTML = '<div class="no-data">No projects found. <a href="#" onclick="openAddProjectModal()">Add your first project</a></div>';
        return;
    }
    
    // Sort projects by status priority: in-progress > pending > completed
    const statusPriority = {
        'in-progress': 1,
        'pending': 2,
        'completed': 3,
        'gift': 4,
        'sold': 5
    };
    
    projects.sort((a, b) => {
        const priorityA = statusPriority[a.status] || 2; // Default to pending priority
        const priorityB = statusPriority[b.status] || 2;
        
        // Primary sort by status
        if (priorityA !== priorityB) {
            return priorityA - priorityB;
        }
        
        // Secondary sort by due date (earliest first) within same status
        if (a.dueDate && b.dueDate) {
            return new Date(a.dueDate) - new Date(b.dueDate);
        }
        if (a.dueDate) return -1; // Items with due dates come before those without
        if (b.dueDate) return 1;
        
        return 0;
    });
    
    projects.forEach((project, index) => {
        // Find the actual inventory index for this project
        const actualIndex = inventory.findIndex(item => item === project);
        
        const card = document.createElement('div');
        card.className = 'project-card';
        
        const statusClass = project.status ? project.status.toLowerCase().replace(/\s+/g, '-') : 'pending';
        const dueDate = project.dueDate ? new Date(project.dueDate).toLocaleDateString() : 'Not set';
        const customer = project.customer || 'No customer';
        
        card.innerHTML = `
            <div class="project-card-header">
                <h3 class="project-card-title">${SecurityManager.escapeHtml(project.description || project.name || 'Untitled Project')}</h3>
                <span class="project-card-status ${statusClass}">${project.status || 'pending'}</span>
            </div>
            <div class="project-card-details">
                <div class="project-card-detail">
                    <span class="project-card-detail-label">Customer:</span>
                    <span class="project-card-detail-value">${SecurityManager.escapeHtml(customer)}</span>
                </div>
                <div class="project-card-detail">
                    <span class="project-card-detail-label">Due Date:</span>
                    <span class="project-card-detail-value">${dueDate}</span>
                </div>
                <div class="project-card-detail">
                    <span class="project-card-detail-label">Quantity:</span>
                    <span class="project-card-detail-value">${project.quantity || 1}</span>
                </div>
                ${project.price ? `
                <div class="project-card-detail">
                    <span class="project-card-detail-label">Price:</span>
                    <span class="project-card-detail-value">$${(project.price || 0).toFixed(2)}</span>
                </div>
                ` : ''}
            </div>
            <div class="project-card-actions">
                <button class="btn btn-outline btn-sm" onclick="editItem(${actualIndex})" title="Edit Project">
                    <i class="fas fa-edit"></i> Edit
                </button>
                <button class="btn btn-outline btn-sm" onclick="copyItem(${actualIndex})" title="Copy Project">
                    <i class="fas fa-copy"></i> Copy
                </button>
                <button class="btn btn-danger btn-sm" onclick="deleteItem(${actualIndex})" title="Delete Project">
                    <i class="fas fa-trash"></i> Delete
                </button>
            </div>
        `;
        
        container.appendChild(card);
    });
}

// Load Inventory Items as Cards
function loadInventoryCards() {
    const container = document.getElementById('inventoryCards');
    if (!container) return;
    
    container.innerHTML = '';
    
    // Filter inventory items only and apply current filters
    const items = inventory.filter(item => {
        if (item.type !== 'inventory') return false;
        
        // Apply current filters
        const searchTerm = document.getElementById('inventorySearch')?.value.toLowerCase() || '';
        const statusFilter = document.getElementById('inventoryStatusFilter')?.value || '';
        const categoryFilter = document.getElementById('inventoryCategoryFilter')?.value || '';
        const locationFilter = document.getElementById('inventoryLocationFilter')?.value || '';
        
        return (!searchTerm ||
                item.description?.toLowerCase().includes(searchTerm) ||
                item.name?.toLowerCase().includes(searchTerm)) &&
               (!statusFilter || item.status === statusFilter) &&
               (!categoryFilter || item.category === categoryFilter) &&
               (!locationFilter || item.location === locationFilter);
    });
    
    if (items.length === 0) {
        container.innerHTML = '<div class="no-data">No inventory items found. <a href="#" onclick="openAddInventoryModal()">Add your first item</a></div>';
        return;
    }
    
    items.forEach((item, index) => {
        // Find the actual inventory index for this item
        const actualIndex = inventory.findIndex(invItem => invItem === item);
        
        const card = document.createElement('div');
        card.className = 'inventory-card project-card';
        
        const statusClass = item.status ? item.status.toLowerCase().replace(/\s+/g, '-') : 'in-stock';
        
        card.innerHTML = `
            <div class="project-card-header">
                <h3 class="project-card-title">${SecurityManager.escapeHtml(item.description || item.name || 'Untitled Item')}</h3>
                <span class="project-card-status ${statusClass}">${item.status || 'In Stock'}</span>
            </div>
            <div class="project-card-details">
                <div class="project-card-detail">
                    <span class="project-card-detail-label">Quantity:</span>
                    <span class="project-card-detail-value">${item.quantity || 0}</span>
                </div>
                ${item.price ? `
                <div class="project-card-detail">
                    <span class="project-card-detail-label">Price:</span>
                    <span class="project-card-detail-value">$${(item.price || 0).toFixed(2)}</span>
                </div>
                ` : ''}
                ${item.notes ? `
                <div class="project-card-detail">
                    <span class="project-card-detail-label">Notes:</span>
                    <span class="project-card-detail-value">${SecurityManager.escapeHtml(item.notes)}</span>
                </div>
                ` : ''}
            </div>
            <div class="project-card-actions">
                <button class="btn btn-outline btn-sm" onclick="editItem(${actualIndex})" title="Edit Item">
                    <i class="fas fa-edit"></i> Edit
                </button>
                <button class="btn btn-danger btn-sm" onclick="deleteItem(${actualIndex})" title="Delete Item">
                    <i class="fas fa-trash"></i> Delete
                </button>
            </div>
        `;
        
        container.appendChild(card);
    });
}

// Load Customers as Cards
function loadCustomersCards() {
    const container = document.getElementById('customersCards');
    if (!container) return;
    
    container.innerHTML = '';
    
    if (customers.length === 0) {
        container.innerHTML = '<div class="no-data">No customers found. <a href="#" onclick="openAddCustomerModal()">Add your first customer</a></div>';
        return;
    }
    
    customers.forEach((customer, index) => {
        const card = document.createElement('div');
        card.className = 'customer-card';
        
        // Calculate customer statistics
        const customerProjects = inventory.filter(item => item.customer === customer.name);
        const totalOrders = customerProjects.length;
        const totalSpent = customerProjects.reduce((sum, item) => {
            const price = parseFloat(item.price) || 0;
            const qty = parseInt(item.quantity) || 1;
            return sum + (price * qty);
        }, 0);
        
        card.innerHTML = `
            <div class="customer-card-header">
                <h3 class="customer-card-name">${SecurityManager.escapeHtml(customer.name)}</h3>
            </div>
            <div class="customer-card-stats">
                <div class="customer-stat">
                    <span class="customer-stat-value">${totalOrders}</span>
                    <span class="customer-stat-label">Orders</span>
                </div>
                <div class="customer-stat">
                    <span class="customer-stat-value">$${totalSpent.toFixed(2)}</span>
                    <span class="customer-stat-label">Total Spent</span>
                </div>
            </div>
            <div class="customer-card-details">
                ${customer.contact ? `
                <div class="customer-card-detail">
                    <i class="fas fa-envelope"></i>
                    <span>${SecurityManager.escapeHtml(customer.contact)}</span>
                </div>
                ` : ''}
                ${customer.location ? `
                <div class="customer-card-detail">
                    <i class="fas fa-map-marker-alt"></i>
                    <span>${SecurityManager.escapeHtml(customer.location)}</span>
                </div>
                ` : ''}
                ${customer.requiresVendorNumber && customer.vendorNumber ? `
                <div class="customer-card-detail">
                    <i class="fas fa-hashtag"></i>
                    <span>Vendor #${SecurityManager.escapeHtml(customer.vendorNumber)}</span>
                </div>
                ` : ''}
            </div>
            <div class="customer-card-actions">
                <button class="btn btn-success btn-sm" onclick="dataManager.exportCustomerOrderHistoryPDF(${JSON.stringify(customer.name)})" title="Export Order History">
                    <i class="fas fa-file-pdf"></i> Export
                </button>
                <button class="btn btn-outline btn-sm" onclick="editCustomer(${index})" title="Edit Customer">
                    <i class="fas fa-edit"></i> Edit
                </button>
                <button class="btn btn-danger btn-sm" onclick="deleteCustomer(${index})" title="Delete Customer">
                    <i class="fas fa-trash"></i> Delete
                </button>
            </div>
        `;
        
        container.appendChild(card);
    });
}

// Sales tab: local calendar parts from dateSold (YYYY-MM-DD or similar)
function getSaleDateParts(dateSold) {
    if (!dateSold) return null;
    const raw = String(dateSold).trim();
    const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
    if (iso) {
        const year = Number(iso[1]);
        const month = Number(iso[2]);
        if (!year || month < 1 || month > 12) return null;
        return { year, month, quarter: Math.ceil(month / 3) };
    }
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return null;
    const month = d.getMonth() + 1;
    return { year: d.getFullYear(), month, quarter: Math.ceil(month / 3) };
}

function getSaleCalendarYear(dateSold) {
    const parts = getSaleDateParts(dateSold);
    return parts ? parts.year : null;
}

/** Rebuild year dropdown from current sales; keep selection when still valid. */
function populateSalesYearFilter() {
    const sel = document.getElementById('salesYearFilter');
    if (!sel) return;
    const prev = sel.value;
    const years = [...new Set(sales.map(s => getSaleCalendarYear(s.dateSold)).filter(y => y != null))].sort((a, b) => b - a);
    sel.innerHTML = '<option value="">All years</option>';
    years.forEach(y => {
        const opt = document.createElement('option');
        opt.value = String(y);
        opt.textContent = String(y);
        sel.appendChild(opt);
    });
    if (prev && [...sel.options].some(o => o.value === prev)) {
        sel.value = prev;
    }
}

function saleMatchesSalesTabFilters(sale) {
    const searchTerm = document.getElementById('salesSearch')?.value?.toLowerCase() || '';
    const customerFilter = document.getElementById('salesCustomerFilter')?.value || '';
    const yearFilter = document.getElementById('salesYearFilter')?.value || '';
    const quarterFilter = document.getElementById('salesQuarterFilter')?.value || '';
    const monthFilter = document.getElementById('salesMonthFilter')?.value || '';
    if (searchTerm && !(sale.itemName?.toLowerCase().includes(searchTerm) || sale.customer?.toLowerCase().includes(searchTerm))) {
        return false;
    }
    if (customerFilter && sale.customer !== customerFilter) {
        return false;
    }
    if (yearFilter || quarterFilter || monthFilter) {
        const parts = getSaleDateParts(sale.dateSold);
        if (!parts) return false;
        if (yearFilter && String(parts.year) !== yearFilter) return false;
        if (quarterFilter && String(parts.quarter) !== quarterFilter) return false;
        if (monthFilter && String(parts.month) !== monthFilter) return false;
    }
    return true;
}

// Load Sales as Cards
function loadSalesCards() {
    const container = document.getElementById('salesCards');
    if (!container) return;
    
    populateSalesYearFilter();
    
    container.innerHTML = '';
    
    const filteredSales = sales.filter(sale => saleMatchesSalesTabFilters(sale));
    
    if (filteredSales.length === 0) {
        if (sales.length === 0) {
            container.innerHTML = '<div class="no-data">No sales recorded. <a href="#" onclick="openAddSaleModal()">Record your first sale</a></div>';
        } else {
            container.innerHTML = '<div class="no-data">No sales match the current filters.</div>';
        }
        return;
    }
    
    filteredSales.forEach((sale) => {
        const saleIndex = sales.indexOf(sale);
        if (saleIndex === -1) {
            return;
        }
        const card = document.createElement('div');
        card.className = 'sale-card';
        
        const listPrice = parseFloat(sale.listedPrice || sale.price || sale.salePrice || 0) || 0;
        const shopSale = isShopConsignmentSale(sale);
        const lineTotal = getSaleAmountTowardMonthlyTotal(sale);
        const netPrice = shopSale ? lineTotal : (parseFloat(sale.netAmount || sale.salePrice || sale.price || 0) || 0);
        const commissionPercent = parseFloat(sale.commission || sale.commissionPercent || 0) || 0;
        const commissionAmount = parseFloat(sale.commissionAmount || (listPrice * commissionPercent / 100)) || 0;
        const vendorDiscountPercent = parseFloat(sale.vendorDiscount || 0) || 0;
        const vendorDiscountAmount = parseFloat(sale.vendorDiscountAmount || 0) || 0;
        const discountValue = parseFloat(sale.discount || 0) || 0;
        const rawDiscountPercent = sale.discountPercent !== undefined ? sale.discountPercent : (listPrice > 0 ? ((discountValue / listPrice) * 100) : 0);
        const discountPercentNumeric = parseFloat(rawDiscountPercent) || 0;
        const vendorDisplay = (vendorDiscountPercent > 0 || vendorDiscountAmount > 0) ? `$${vendorDiscountAmount.toFixed(2)} (${vendorDiscountPercent.toFixed(1)}%)` : '-';
        const customerSavingsDisplay = discountValue > 0 ? `$${discountValue.toFixed(2)} (${discountPercentNumeric.toFixed(1)}%)` : '-';
        const commissionBlock = shopSale ? `
                <div class="sale-price-item">
                    <span class="sale-price-label">Monthly total</span>
                    <span class="sale-price-value">$${lineTotal.toFixed(2)}</span>
                </div>
                <div class="sale-price-item">
                    <span class="sale-price-label">Shop commission</span>
                    <span class="sale-price-value">Monthly statement</span>
                </div>` : `
                <div class="sale-price-item">
                    <span class="sale-price-label">Net Price</span>
                    <span class="sale-price-value">$${netPrice.toFixed(2)}</span>
                </div>
                <div class="sale-price-item">
                    <span class="sale-price-label">Commission %</span>
                    <span class="sale-price-value">${commissionPercent.toFixed(1)}%</span>
                </div>
                <div class="sale-price-item">
                    <span class="sale-price-label">Commission</span>
                    <span class="sale-price-value commission">$${commissionAmount.toFixed(2)}</span>
                </div>`;
        
        card.innerHTML = `
            <div class="sale-card-header">
                <h3 class="sale-card-item">${SecurityManager.escapeHtml(sale.itemName || 'Sale')}</h3>
                <p class="sale-card-customer">${SecurityManager.escapeHtml(sale.customer || 'No customer')}</p>
            </div>
            <div class="sale-card-pricing">
                <div class="sale-price-item">
                    <span class="sale-price-label">List Price</span>
                    <span class="sale-price-value">$${listPrice.toFixed(2)}</span>
                </div>
                ${commissionBlock}
                <div class="sale-price-item">
                    <span class="sale-price-label">Vendor Discount</span>
                    <span class="sale-price-value">${vendorDisplay}</span>
                </div>
                <div class="sale-price-item">
                    <span class="sale-price-label">Customer Savings</span>
                    <span class="sale-price-value">${customerSavingsDisplay}</span>
                </div>
            </div>
            <div class="sale-card-meta">
                <span class="sale-card-date">${sale.dateSold || 'Date not set'}</span>
                <span class="sale-card-channel">${sale.saleChannel === 'shop' ? 'Shop Sale' : 'Direct Sale'}</span>
            </div>
            <div class="sale-card-actions">
                <button class="btn btn-outline btn-sm" onclick="editSale(${saleIndex})" title="Edit Sale">
                    <i class="fas fa-edit"></i> Edit
                </button>
                <button class="btn btn-danger btn-sm" onclick="deleteSale(${saleIndex})" title="Delete Sale">
                    <i class="fas fa-trash"></i> Delete
                </button>
            </div>
        `;
        
        container.appendChild(card);
    });
}

// Enhanced table loading with pagination
function loadInventoryTableWithPagination() {
    const cacheKey = 'inventory_table';
    let data = PerformanceManager.getCachedData(cacheKey);
    
    if (!data) {
        // Filter data based on current filters
        data = inventory.filter(item => {
            const searchTerm = document.getElementById('searchItems')?.value.toLowerCase() || '';
            const statusFilter = document.getElementById('statusFilter')?.value || '';
            const customerFilter = document.getElementById('customerFilter')?.value || '';
            const locationFilter = document.getElementById('locationFilter')?.value || '';
            
            return (!searchTerm || item.description?.toLowerCase().includes(searchTerm)) &&
                   (!statusFilter || item.status === statusFilter) &&
                   (!customerFilter || item.customer === customerFilter) &&
                   (!locationFilter || item.location === locationFilter);
        });
        
        PerformanceManager.setCachedData(cacheKey, data);
    }
    
    const pagination = PerformanceManager.paginateData(data, currentPage, currentPageSize);
    totalPages = pagination.totalPages;
    
    const tbody = document.getElementById('inventoryTableBody');
    if (!tbody) return;
    
    tbody.innerHTML = '';
    
    if (pagination.data.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="text-center">No projects found</td></tr>';
        updatePaginationControls('projects');
        return;
    }
    
    pagination.data.forEach((item, index) => {
        const row = document.createElement('tr');
        row.className = 'inventory-row status-' + (item.status || 'pending');
        
        // Format due date with urgency styling
        const dueDate = item.dueDate ? new Date(item.dueDate).toLocaleDateString() : '';
        const today = new Date();
        const dueDateObj = item.dueDate ? new Date(item.dueDate) : null;
        const isOverdue = dueDateObj && dueDateObj < today && item.status !== 'completed' && item.status !== 'sold' && item.status !== 'gift';
        const isDueSoon = dueDateObj && dueDateObj <= new Date(today.getTime() + 3 * 24 * 60 * 60 * 1000) && item.status !== 'completed' && item.status !== 'sold' && item.status !== 'gift';
        const dueDateClass = isOverdue ? 'due-date-overdue' : isDueSoon ? 'due-date-soon' : '';
        
        // Create quick action buttons based on current status
        let quickActions = '';
        const giftProjectPag = item.type === 'project' && item.isGift;
        if (item.status === 'inventory') {
            quickActions = `
                <button class="btn btn-sm btn-primary" onclick="quickStatusChange(${(currentPage - 1) * currentPageSize + index}, 'pending')" title="Start Project">
                    <i class="fas fa-play"></i>
                </button>
            `;
        } else if (item.status === 'pending') {
            quickActions = `
                <button class="btn btn-sm btn-warning" onclick="quickStatusChange(${(currentPage - 1) * currentPageSize + index}, 'in-progress')" title="Start Work">
                    <i class="fas fa-hammer"></i>
                </button>
            `;
        } else if (item.status === 'in-progress') {
            const doneStatus = giftProjectPag ? 'gift' : 'completed';
            const doneTitle = giftProjectPag ? 'Mark as Gift' : 'Mark Complete';
            quickActions = `
                <button class="btn btn-sm btn-success" onclick="quickStatusChange(${(currentPage - 1) * currentPageSize + index}, '${doneStatus}')" title="${doneTitle}">
                    <i class="fas fa-check"></i>
                </button>
            `;
        } else if (item.status === 'completed') {
            quickActions = giftProjectPag ? '' : `
                <button class="btn btn-sm btn-info" onclick="quickStatusChange(${(currentPage - 1) * currentPageSize + index}, 'sold')" title="Mark Sold">
                    <i class="fas fa-dollar-sign"></i>
                </button>
            `;
        }
        
        row.innerHTML = `
            <td class="project-cell">
                <div class="project-info">
                    <div class="project-name">${item.description || item.name || 'Untitled'}</div>
                    <div class="project-meta">
                        <span class="customer">${item.customer || 'No Customer'}</span>
                        ${item.priority ? `<span class="priority priority-${item.priority}">${item.priority}</span>` : ''}
                    </div>
                </div>
            </td>
            <td class="status-cell">
                <span class="status-badge status-${item.status || 'pending'}">${(item.status || 'pending').replace('-', ' ')}</span>
            </td>
            <td class="due-date-cell ${dueDateClass}">
                ${dueDate || '<span class="text-muted">No due date</span>'}
            </td>
            <td class="actions-cell">
                <div class="action-buttons">
                    ${quickActions}
                    <button class="btn btn-sm btn-outline" onclick="editItem(${(currentPage - 1) * currentPageSize + index})" title="Edit">
                        <i class="fas fa-edit"></i>
                    </button>
                    <button class="btn btn-sm btn-outline" onclick="copyItem(${(currentPage - 1) * currentPageSize + index})" title="Copy">
                        <i class="fas fa-copy"></i>
                    </button>
                    <button class="btn btn-sm btn-danger" onclick="deleteItem(${(currentPage - 1) * currentPageSize + index})" title="Delete">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </td>
        `;
        
        tbody.appendChild(row);
    });
    
    updatePaginationControls('projects');
}

function loadInventoryItemsTableWithPagination() {
    const cacheKey = 'inventory_items_table';
    let data = PerformanceManager.getCachedData(cacheKey);
    
    if (!data) {
        // Filter data based on current filters
        data = inventory.filter(item => {
            const searchTerm = document.getElementById('inventorySearch')?.value.toLowerCase() || '';
            const statusFilter = document.getElementById('inventoryStatusFilter')?.value || '';
            const categoryFilter = document.getElementById('inventoryCategoryFilter')?.value || '';
            const locationFilter = document.getElementById('inventoryLocationFilter')?.value || '';
            
            return (!searchTerm || item.description?.toLowerCase().includes(searchTerm)) &&
                   (!statusFilter || item.status === statusFilter) &&
                   (!categoryFilter || item.category === categoryFilter) &&
                   (!locationFilter || item.location === locationFilter);
        });
        
        PerformanceManager.setCachedData(cacheKey, data);
    }
    
    const pagination = PerformanceManager.paginateData(data, currentPage, currentPageSize);
    totalPages = pagination.totalPages;
    
    const tbody = document.getElementById('inventoryItemsTableBody');
    if (!tbody) return;
    
    tbody.innerHTML = '';
    
    if (pagination.data.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" class="text-center">No inventory items found</td></tr>';
        updatePaginationControls('inventory');
        return;
    }
    
    pagination.data.forEach((item, index) => {
        const row = document.createElement('tr');
        row.className = 'inventory-row status-' + (item.status || 'inventory');
        
        // Format category display
        const categoryDisplay = item.category ? `<span class="category-badge category-${item.category}">${item.category}</span>` : '<span class="text-muted">-</span>';
        
        // Format status display
        const statusDisplay = item.status ? `<span class="status-badge status-${item.status}">${item.status}</span>` : '<span class="status-badge status-inventory">inventory</span>';
        
        row.innerHTML = `
            <td>${item.description || item.name || 'Untitled'}</td>
            <td>${categoryDisplay}</td>
            <td>${item.location || '<span class="text-muted">-</span>'}</td>
            <td>${statusDisplay}</td>
            <td>
                <div class="action-buttons">
                    <button class="btn btn-sm btn-outline" onclick="editItem(${(currentPage - 1) * currentPageSize + index})" title="Edit">
                        <i class="fas fa-edit"></i>
                    </button>
                    <button class="btn btn-sm btn-outline" onclick="copyItem(${(currentPage - 1) * currentPageSize + index})" title="Copy">
                        <i class="fas fa-copy"></i>
                    </button>
                    <button class="btn btn-sm btn-danger" onclick="deleteItem(${(currentPage - 1) * currentPageSize + index})" title="Delete">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </td>
        `;
        
        tbody.appendChild(row);
    });
    
    updatePaginationControls('inventory');
}

// Enhanced Search System
class SearchManager {
    constructor() {
        this.savedSearches = this.loadSavedSearches();
        this.currentSearch = null;
        this.searchHistory = this.loadSearchHistory();
        this._debouncedPerformSearch = PerformanceManager.debounce(() => {
            this.performSearch();
        }, 300);
    }
    
    debouncedFilterItems() {
        this._debouncedPerformSearch();
    }
    
    performSearch() {
        const searchTerm = document.getElementById('searchItems')?.value.toLowerCase() || '';
        const suggestions = this.getSearchSuggestions(searchTerm);
        this.showSuggestions(suggestions);
        
        PerformanceManager.clearCache();
        saveCurrentFilters('projects');
        
        if (isMobile()) {
            loadMobileInventoryCards();
        } else {
            loadProjectsCards();
        }
    }
    
    getSearchSuggestions(term) {
        if (term.length < 2) return [];
        
        const suggestions = new Set();
        
        // Search in inventory items
        inventory.forEach(item => {
            if (item.description?.toLowerCase().includes(term)) {
                suggestions.add(item.description);
            }
            if (item.customer?.toLowerCase().includes(term)) {
                suggestions.add(item.customer);
            }
            if (item.notes?.toLowerCase().includes(term)) {
                suggestions.add(item.notes);
            }
            if (item.tags?.toLowerCase().includes(term)) {
                item.tags.split(',').forEach(tag => {
                    if (tag.trim().toLowerCase().includes(term)) {
                        suggestions.add(tag.trim());
                    }
                });
            }
        });
        
        return Array.from(suggestions).slice(0, 10);
    }
    
    showSuggestions(suggestions) {
        const container = document.getElementById('searchSuggestions');
        if (!container) return;
        
        if (suggestions.length === 0) {
            container.style.display = 'none';
            return;
        }
        
        container.innerHTML = '';
        suggestions.forEach(suggestion => {
            const div = document.createElement('div');
            div.className = 'search-suggestion';
            div.textContent = suggestion;
            div.onclick = () => {
                document.getElementById('searchItems').value = suggestion;
                container.style.display = 'none';
                this.performSearch();
            };
            container.appendChild(div);
        });
        
        container.style.display = 'block';
    }
    
    openAdvancedSearch(tab) {
        this.currentTab = tab;
        this.populateAdvancedSearchOptions();
        document.getElementById('advancedSearchModal').style.display = 'block';
    }
    
    populateAdvancedSearchOptions() {
        // Populate customer options
        const customerSelect = document.getElementById('advancedCustomer');
        if (customerSelect) {
            customerSelect.innerHTML = '';
            customers.forEach(customer => {
                const option = document.createElement('option');
                option.value = customer.name;
                option.textContent = customer.name;
                customerSelect.appendChild(option);
            });
        }
        
        // Populate location options
        const locationSelect = document.getElementById('advancedLocation');
        if (locationSelect) {
            locationSelect.innerHTML = '';
            const locations = [...new Set(inventory.map(item => item.location).filter(Boolean))];
            locations.forEach(location => {
                const option = document.createElement('option');
                option.value = location;
                option.textContent = location;
                locationSelect.appendChild(option);
            });
        }
    }
    
    performAdvancedSearch() {
        const criteria = this.getAdvancedSearchCriteria();
        const results = this.filterDataWithCriteria(criteria);
        
        // Apply results to current tab
        this.applySearchResults(results);
        
        // Save to search history
        this.addToSearchHistory(criteria);
        
        closeModal('advancedSearchModal');
    }
    
    getAdvancedSearchCriteria() {
        return {
            text: document.getElementById('advancedSearchText')?.value || '',
            status: Array.from(document.getElementById('advancedStatus')?.selectedOptions || []).map(o => o.value),
            priority: Array.from(document.getElementById('advancedPriority')?.selectedOptions || []).map(o => o.value),
            customer: Array.from(document.getElementById('advancedCustomer')?.selectedOptions || []).map(o => o.value),
            location: Array.from(document.getElementById('advancedLocation')?.selectedOptions || []).map(o => o.value),
            dateFrom: document.getElementById('advancedDateFrom')?.value || '',
            dateTo: document.getElementById('advancedDateTo')?.value || '',
            priceMin: parseFloat(document.getElementById('advancedPriceMin')?.value) || 0,
            priceMax: parseFloat(document.getElementById('advancedPriceMax')?.value) || Infinity,
            tags: document.getElementById('advancedTags')?.value || ''
        };
    }
    
    filterDataWithCriteria(criteria) {
        return inventory.filter(item => {
            // Text search
            if (criteria.text) {
                const searchText = criteria.text.toLowerCase();
                const searchableText = [
                    item.description,
                    item.notes,
                    item.customer,
                    item.tags
                ].join(' ').toLowerCase();
                
                if (!searchableText.includes(searchText)) {
                    return false;
                }
            }
            
            // Status filter
            if (criteria.status.length > 0 && !criteria.status.includes(item.status)) {
                return false;
            }
            
            // Priority filter
            if (criteria.priority.length > 0 && !criteria.priority.includes(item.priority)) {
                return false;
            }
            
            // Customer filter
            if (criteria.customer.length > 0 && !criteria.customer.includes(item.customer)) {
                return false;
            }
            
            // Location filter
            if (criteria.location.length > 0 && !criteria.location.includes(item.location)) {
                return false;
            }
            
            // Date range filter
            if (criteria.dateFrom || criteria.dateTo) {
                const itemDate = new Date(item.dateAdded || item.dueDate);
                if (criteria.dateFrom && itemDate < new Date(criteria.dateFrom)) {
                    return false;
                }
                if (criteria.dateTo && itemDate > new Date(criteria.dateTo)) {
                    return false;
                }
            }
            
            // Price range filter
            if (item.price) {
                if (item.price < criteria.priceMin || item.price > criteria.priceMax) {
                    return false;
                }
            }
            
            // Tags filter
            if (criteria.tags) {
                const searchTags = criteria.tags.toLowerCase().split(',').map(t => t.trim());
                const itemTags = (item.tags || '').toLowerCase().split(',').map(t => t.trim());
                if (!searchTags.some(tag => itemTags.includes(tag))) {
                    return false;
                }
            }
            
            return true;
        });
    }
    
    applySearchResults(results) {
        // Store current search results
        this.currentSearch = results;
        
        // Clear cache
        PerformanceManager.clearCache();
        
        // Reload table with filtered results
        if (this.currentTab === 'projects') {
            loadInventoryTableWithPagination();
        } else if (this.currentTab === 'inventory') {
            loadInventoryItemsTableWithPagination();
        }
    }
    
    saveCurrentSearch(tab) {
        const criteria = this.getAdvancedSearchCriteria();
        const searchName = prompt('Enter a name for this search:');
        if (!searchName) return;
        
        const savedSearch = {
            id: Date.now(),
            name: searchName,
            tab: tab,
            criteria: criteria,
            createdAt: new Date().toISOString()
        };
        
        this.savedSearches.push(savedSearch);
        this.saveSavedSearches();
        
        showNotification('Search saved successfully!', 'success');
    }
    
    loadSavedSearches(tab) {
        const modal = document.getElementById('savedSearchesModal');
        const list = document.getElementById('savedSearchesList');
        
        if (!list) return;
        
        const tabSearches = this.savedSearches.filter(search => search.tab === tab);
        
        if (tabSearches.length === 0) {
            list.innerHTML = '<p>No saved searches found.</p>';
        } else {
            list.innerHTML = '';
            tabSearches.forEach(search => {
                const item = document.createElement('div');
                item.className = 'saved-search-item';
                item.innerHTML = `
                    <div class="saved-search-info">
                        <h4>${SecurityManager.escapeHtml(search.name)}</h4>
                        <p>Created: ${new Date(search.createdAt).toLocaleDateString()}</p>
                    </div>
                    <div class="saved-search-actions">
                        <button class="btn btn-outline" onclick="searchManager.loadSavedSearch(${search.id})">
                            <i class="fas fa-play"></i> Use
                        </button>
                        <button class="btn btn-outline" onclick="searchManager.deleteSavedSearch(${search.id})">
                            <i class="fas fa-trash"></i> Delete
                        </button>
                    </div>
                `;
                list.appendChild(item);
            });
        }
        
        modal.style.display = 'block';
    }
    
    loadSavedSearch(searchId) {
        const search = this.savedSearches.find(s => s.id === searchId);
        if (!search) return;
        
        // Populate form with saved criteria
        this.populateFormWithCriteria(search.criteria);
        
        // Apply the search
        this.currentTab = search.tab;
        this.performAdvancedSearch();
        
        closeModal('savedSearchesModal');
    }
    
    populateFormWithCriteria(criteria) {
        if (criteria.text) document.getElementById('advancedSearchText').value = criteria.text;
        if (criteria.status) {
            const statusSelect = document.getElementById('advancedStatus');
            Array.from(statusSelect.options).forEach(option => {
                option.selected = criteria.status.includes(option.value);
            });
        }
        // ... populate other fields similarly
    }
    
    deleteSavedSearch(searchId) {
        this.savedSearches = this.savedSearches.filter(s => s.id !== searchId);
        this.saveSavedSearches();
        this.loadSavedSearches(this.currentTab);
    }
    
    clearAllFilters(tab) {
        // Clear all filter inputs
        const inputs = document.querySelectorAll(`#${tab} input, #${tab} select`);
        inputs.forEach(input => {
            if (input.type === 'text' || input.type === 'number' || input.type === 'date') {
                input.value = '';
            } else if (input.type === 'select-one') {
                input.selectedIndex = 0;
            } else if (input.type === 'select-multiple') {
                Array.from(input.options).forEach(option => option.selected = false);
            }
        });
        
        // Clear cache and reload
        PerformanceManager.clearCache();
        this.currentSearch = null;
        
        if (tab === 'projects') {
            loadInventoryTableWithPagination();
        } else if (tab === 'inventory') {
            loadInventoryItemsTableWithPagination();
        }
    }
    
    addToSearchHistory(criteria) {
        this.searchHistory.unshift({
            criteria: criteria,
            timestamp: new Date().toISOString()
        });
        
        // Keep only last 50 searches
        this.searchHistory = this.searchHistory.slice(0, 50);
        this.saveSearchHistory();
    }
    
    loadSavedSearches() {
        const saved = localStorage.getItem('embroidery_saved_searches');
        return saved ? JSON.parse(saved) : [];
    }
    
    saveSavedSearches() {
        localStorage.setItem('embroidery_saved_searches', JSON.stringify(this.savedSearches));
    }
    
    loadSearchHistory() {
        const history = localStorage.getItem('embroidery_search_history');
        return history ? JSON.parse(history) : [];
    }
    
    saveSearchHistory() {
        localStorage.setItem('embroidery_search_history', JSON.stringify(this.searchHistory));
    }
}

// Initialize search manager
const searchManager = new SearchManager();

// UX Enhancement System
class UXManager {
    constructor() {
        this.keyboardShortcuts = new Map();
        this.bulkSelection = new Set();
        this.dragDropManager = new DragDropManager();
        this.initializeKeyboardShortcuts();
        this.initializeBulkOperations();
        this.initializeDragDrop();
    }
    
    initializeKeyboardShortcuts() {
        // Define keyboard shortcuts
        this.keyboardShortcuts.set('ctrl+n', () => this.openAddItemModal());
        this.keyboardShortcuts.set('ctrl+s', () => this.saveCurrentData());
        this.keyboardShortcuts.set('ctrl+f', () => this.focusSearch());
        this.keyboardShortcuts.set('ctrl+a', () => this.selectAllVisible());
        this.keyboardShortcuts.set('escape', () => this.closeModals());
        this.keyboardShortcuts.set('ctrl+delete', () => this.deleteSelected());
        this.keyboardShortcuts.set('ctrl+c', () => this.copySelected());
        this.keyboardShortcuts.set('ctrl+v', () => this.pasteSelected());
        this.keyboardShortcuts.set('ctrl+z', () => this.undoLastAction());
        this.keyboardShortcuts.set('ctrl+y', () => this.redoLastAction());
        this.keyboardShortcuts.set('ctrl+1', () => switchTab('projects'));
        this.keyboardShortcuts.set('ctrl+2', () => switchTab('inventory'));
        this.keyboardShortcuts.set('ctrl+3', () => switchTab('customers'));
        this.keyboardShortcuts.set('ctrl+4', () => switchTab('sales'));
        this.keyboardShortcuts.set('ctrl+5', () => switchTab('data'));
        
        // Add event listener
        document.addEventListener('keydown', (e) => this.handleKeyboardShortcut(e));
    }
    
    handleKeyboardShortcut(e) {
        const key = this.getKeyCombo(e);
        const action = this.keyboardShortcuts.get(key);
        
        if (action) {
            e.preventDefault();
            action();
        }
    }
    
    getKeyCombo(e) {
        const modifiers = [];
        if (e.ctrlKey) modifiers.push('ctrl');
        if (e.altKey) modifiers.push('alt');
        if (e.shiftKey) modifiers.push('shift');
        if (e.metaKey) modifiers.push('meta');
        
        const key = e.key.toLowerCase();
        return modifiers.length > 0 ? `${modifiers.join('+')}+${key}` : key;
    }
    
    openAddItemModal() {
        const currentTab = document.querySelector('.tab-content.active').id;
        switch(currentTab) {
            case 'projects':
                openAddItemModal();
                break;
            case 'inventory':
                openAddItemModal();
                break;
            case 'customers':
                openAddCustomerModal();
                break;
            case 'sales':
                openAddSaleModal();
                break;
        }
    }
    
    saveCurrentData() {
        // Auto-save functionality
        if (typeof saveData === 'function') {
            saveData();
            showNotification('Data saved successfully!', 'success');
        }
    }
    
    focusSearch() {
        const searchInput = document.querySelector('.tab-content.active input[type="text"]');
        if (searchInput) {
            searchInput.focus();
            searchInput.select();
        }
    }
    
    selectAllVisible() {
        const checkboxes = document.querySelectorAll('.tab-content.active input[type="checkbox"]');
        checkboxes.forEach(checkbox => {
            checkbox.checked = true;
            this.bulkSelection.add(checkbox.value);
        });
        this.updateBulkActions();
    }
    
    closeModals() {
        const modals = document.querySelectorAll('.modal');
        modals.forEach(modal => {
            if (modal.style.display === 'block') {
                modal.style.display = 'none';
            }
        });
    }
    
    deleteSelected() {
        if (this.bulkSelection.size > 0) {
            this.confirmBulkDelete();
        }
    }
    
    copySelected() {
        if (this.bulkSelection.size > 0) {
            this.copySelectedItems();
        }
    }
    
    pasteSelected() {
        this.pasteItems();
    }
    
    undoLastAction() {
        // Implement undo functionality
        console.log('Undo action');
    }
    
    redoLastAction() {
        // Implement redo functionality
        console.log('Redo action');
    }
    
    initializeBulkOperations() {
        this.bulkActionsContainer = this.createBulkActionsContainer();
        document.body.appendChild(this.bulkActionsContainer);
        // Ensure it starts hidden
        this.bulkActionsContainer.style.display = 'none';
    }
    
    createBulkActionsContainer() {
        const container = document.createElement('div');
        container.id = 'bulkActionsContainer';
        container.className = 'bulk-actions-integrated';
        container.style.display = 'none'; // Ensure it starts hidden
        container.innerHTML = `
            <div class="bulk-actions">
                <h3 class="bulk-actions-title">Bulk Actions</h3>
                <span class="bulk-selection-count">0 items selected</span>
                <div class="bulk-actions-buttons">
                    <button class="btn btn-outline" onclick="uxManager.bulkEdit()">
                        <i class="fas fa-edit"></i> Edit Selected
                    </button>
                    <button class="btn btn-outline" onclick="uxManager.bulkDelete()">
                        <i class="fas fa-trash"></i> Delete Selected
                    </button>
                    <button class="btn btn-outline" onclick="uxManager.bulkStatusUpdate()">
                        <i class="fas fa-tag"></i> Update Status
                    </button>
                    <button class="btn btn-outline" onclick="uxManager.clearSelection()">
                        <i class="fas fa-times"></i> Clear Selection
                    </button>
                </div>
            </div>
        `;
        return container;
    }
    
    updateBulkActions() {
        const count = this.bulkSelection.size;
        const container = document.getElementById('bulkActionsContainer');
        const countSpan = container.querySelector('.bulk-selection-count');
        
        countSpan.textContent = `${count} item${count !== 1 ? 's' : ''} selected`;
        
        if (count > 0) {
            container.style.display = 'block';
        } else {
            container.style.display = 'none';
        }
    }
    
    bulkEdit() {
        if (this.bulkSelection.size === 0) return;
        
        const modal = document.getElementById('bulkEditModal');
        if (!modal) {
            this.createBulkEditModal();
        }
        
        document.getElementById('bulkEditModal').style.display = 'block';
    }
    
    bulkDelete() {
        if (this.bulkSelection.size === 0) return;
        
        if (confirm(`Are you sure you want to delete ${this.bulkSelection.size} items?`)) {
            this.bulkSelection.forEach(id => {
                this.deleteItem(id);
            });
            this.clearSelection();
            showNotification(`${this.bulkSelection.size} items deleted successfully!`, 'success');
        }
    }
    
    bulkExport() {
        if (this.bulkSelection.size === 0) return;
        
        const selectedItems = Array.from(this.bulkSelection).map(id => 
            inventory.find(item => item.id == id)
        ).filter(Boolean);
        
        this.exportToCSV(selectedItems, 'selected_items.csv');
    }
    
    bulkStatusUpdate() {
        if (this.bulkSelection.size === 0) return;
        
        const newStatus = prompt('Enter new status:');
        if (!newStatus) return;
        
        this.bulkSelection.forEach(id => {
            const item = inventory.find(item => item.id == id);
            if (item) {
                if (newStatus === 'gift') {
                    item.status = 'gift';
                    item.isGift = true;
                } else if (item.isGift && (newStatus === 'sold' || newStatus === 'completed')) {
                    item.status = 'gift';
                } else {
                    item.status = newStatus;
                }
            }
        });
        
        this.saveData();
        this.clearSelection();
        showNotification(`Status updated for ${this.bulkSelection.size} items!`, 'success');
    }
    
    clearSelection() {
        this.bulkSelection.clear();
        document.querySelectorAll('input[type="checkbox"]:checked').forEach(checkbox => {
            checkbox.checked = false;
        });
        this.updateBulkActions();
    }
    
    initializeDragDrop() {
        this.dragDropManager.initialize();
    }
    
    createBulkEditModal() {
        const modal = document.createElement('div');
        modal.id = 'bulkEditModal';
        modal.className = 'modal';
        modal.innerHTML = `
            <div class="modal-content">
                <span class="close" onclick="closeModal('bulkEditModal')">&times;</span>
                <h3><i class="fas fa-edit"></i> Bulk Edit</h3>
                <form id="bulkEditForm" class="modal-form">
                    <div class="form-group">
                        <label for="bulkStatus">Status</label>
                        <select id="bulkStatus">
                            <option value="">Keep current</option>
                            <option value="pending">Pending</option>
                            <option value="in-progress">In Progress</option>
                            <option value="completed">Completed</option>
                            <option value="gift">Gift</option>
                            <option value="sold">Sold</option>
                        </select>
                    </div>
                    <div class="form-group">
                        <label for="bulkPriority">Priority</label>
                        <select id="bulkPriority">
                            <option value="">Keep current</option>
                            <option value="high">High</option>
                            <option value="medium">Medium</option>
                            <option value="low">Low</option>
                        </select>
                    </div>
                    <div class="form-group">
                        <label for="bulkLocation">Location</label>
                        <input type="text" id="bulkLocation" placeholder="Enter new location">
                    </div>
                    <div class="form-group">
                        <label for="bulkNotes">Notes (append)</label>
                        <textarea id="bulkNotes" placeholder="Notes to append to existing notes"></textarea>
                    </div>
                    <div class="form-actions">
                        <button type="button" class="btn btn-secondary" onclick="closeModal('bulkEditModal')">Cancel</button>
                        <button type="submit" class="btn btn-primary">Apply Changes</button>
                    </div>
                </form>
            </div>
        `;
        document.body.appendChild(modal);
        
        // Add form submission handler
        document.getElementById('bulkEditForm').onsubmit = (e) => {
            e.preventDefault();
            this.applyBulkEdit();
        };
    }
    
    applyBulkEdit() {
        const status = document.getElementById('bulkStatus').value;
        const priority = document.getElementById('bulkPriority').value;
        const location = document.getElementById('bulkLocation').value;
        const notes = document.getElementById('bulkNotes').value;
        
        this.bulkSelection.forEach(id => {
            const item = inventory.find(item => item.id == id);
            if (item) {
                if (status === 'gift') {
                    item.status = 'gift';
                    item.isGift = true;
                } else if (status === 'sold' && item.isGift) {
                    item.status = 'gift';
                } else if (status === 'completed' && item.isGift) {
                    item.status = 'gift';
                } else if (status) {
                    item.status = status;
                }
                if (priority) item.priority = priority;
                if (location) item.location = location;
                if (notes) item.notes = (item.notes || '') + '\n' + notes;
            }
        });
        
        this.saveData();
        this.clearSelection();
        closeModal('bulkEditModal');
        showNotification(`Bulk edit applied to ${this.bulkSelection.size} items!`, 'success');
    }
}

// Drag and Drop Manager
class DragDropManager {
    constructor() {
        this.draggedElement = null;
        this.dropZones = new Map();
    }
    
    initialize() {
        this.setupDragHandles();
        this.setupDropZones();
    }
    
    setupDragHandles() {
        // Add drag handles to table rows
        document.addEventListener('DOMContentLoaded', () => {
            this.addDragHandlesToTables();
        });
    }
    
    addDragHandlesToTables() {
        const tables = document.querySelectorAll('table tbody tr');
        tables.forEach(row => {
            row.draggable = true;
            row.addEventListener('dragstart', (e) => this.handleDragStart(e));
            row.addEventListener('dragend', (e) => this.handleDragEnd(e));
        });
    }
    
    handleDragStart(e) {
        this.draggedElement = e.target;
        e.target.style.opacity = '0.5';
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/html', e.target.outerHTML);
    }
    
    handleDragEnd(e) {
        e.target.style.opacity = '1';
        this.draggedElement = null;
    }
    
    setupDropZones() {
        // Setup drop zones for reordering
        const dropZones = document.querySelectorAll('.drop-zone');
        dropZones.forEach(zone => {
            zone.addEventListener('dragover', (e) => this.handleDragOver(e));
            zone.addEventListener('drop', (e) => this.handleDrop(e));
        });
    }
    
    handleDragOver(e) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
    }
    
    handleDrop(e) {
        e.preventDefault();
        if (this.draggedElement) {
            // Handle reordering logic
            this.reorderItems(this.draggedElement, e.target);
        }
    }
    
    reorderItems(draggedElement, dropTarget) {
        // Implement reordering logic
        console.log('Reordering items');
    }
}

// Initialize UX manager
const uxManager = new UXManager();

// Advanced Data Management & Backup System
class DataManager {
    constructor() {
        this.backupInterval = null;
        this.autoBackupEnabled = true;
        this.backupFrequency = 24 * 60 * 60 * 1000; // 24 hours
        this.maxBackups = 30;
        this.dataVersion = 1;
        this.changeHistory = [];
        this.initializeDataManagement();
    }
    
    initializeDataManagement() {
        this.restoreAutoBackupPreference();
        this.setupAutoBackup();
        this.setupDataVersioning();
        this.setupDataIntegrityChecks();
        this.setupExportFormats();
        this.setupCloudSaveRetry();
    }

    restoreAutoBackupPreference() {
        const stored = localStorage.getItem('embroidery_auto_backup');
        if (stored === '0') this.autoBackupEnabled = false;
        if (stored === '1') this.autoBackupEnabled = true;
        const hours = parseInt(localStorage.getItem('embroidery_backup_frequency_hours') || '', 10);
        if (hours > 0) this.backupFrequency = hours * 60 * 60 * 1000;
    }

    setupCloudSaveRetry() {
        if (window.__cloudSaveRetryBound) return;
        window.__cloudSaveRetryBound = true;
        window.addEventListener('online', () => {
            retryPendingCloudSave('online');
        });
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
                retryPendingCloudSave('visible');
            }
        });
    }
    
    setupAutoBackup() {
        if (this.backupInterval) {
            clearInterval(this.backupInterval);
            this.backupInterval = null;
        }
        if (this.autoBackupEnabled) {
            this.backupInterval = setInterval(() => {
                this.createBackup('auto');
            }, this.backupFrequency);
        }
    }
    
    async createBackup(type = 'manual') {
        const timestamp = new Date().toISOString();
        const backupKey = `backup_${timestamp.replace(/[:.]/g, '-')}`;
        let cloudOk = false;
        let cloudError = '';

        try {
            const status = await checkAuthStatus();
            if (!status.authenticated) {
                cloudError = 'not logged in';
                if (type === 'manual') {
                    promptLoginRequired('Log in to back up to the live site', 'back up to the live site');
                }
            } else {
                await saveDataToAPI();
                try { await saveDataToLocalStorage(); } catch (_) { /* non-fatal */ }
                markCloudSaveSuccess();
                cloudOk = true;
            }
        } catch (error) {
            cloudError = error.message || 'live save failed';
            markCloudSavePending(cloudError);
        }

        const backupData = {
            timestamp,
            type,
            version: this.dataVersion,
            data: stripHeavyMedia(getAppDataSnapshot()),
            metadata: {
                totalItems: getAppDataItemCount(),
                lastModified: timestamp,
                appVersion: '1.0.132',
                slim: true,
                cloudSaved: cloudOk
            }
        };

        this.cleanupOldBackups();
        const stored = writeLocalStorageJson(backupKey, backupData);
        if (stored) {
            this.saveBackupInfo(backupKey, backupData);
        } else {
            console.warn('Could not store a browser backup snapshot (storage full)');
        }

        this.updateDataManagementUI();

        if (cloudOk) {
            showNotification(type === 'auto' ? 'Auto-backup saved to the live site' : 'Backup saved to the live site', 'success');
        } else {
            const hint = cloudError === 'not logged in'
                ? 'Log in to copy it to the live site.'
                : `Live site was not updated (${cloudError}).`;
            showNotification(`Saved a copy on this device. ${hint}`, 'warning');
        }
        return backupKey;
    }
    
    cleanupOldBackups() {
        const backupKeys = Object.keys(localStorage)
            .filter(key => key.startsWith('backup_') && key !== 'backup_info')
            .sort((a, b) => a.localeCompare(b));
        while (backupKeys.length >= this.maxBackups) {
            const oldest = backupKeys.shift();
            localStorage.removeItem(oldest);
        }
        const backupInfo = this.getBackupInfo().sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
        if (backupInfo.length > this.maxBackups) {
            localStorage.setItem('backup_info', JSON.stringify(backupInfo.slice(backupInfo.length - this.maxBackups)));
        }
    }
    
    saveBackupInfo(backupKey, backupData) {
        const backupInfo = this.getBackupInfo().filter(backup => backup.key !== backupKey);
        backupInfo.push({
            key: backupKey,
            timestamp: backupData.timestamp,
            type: backupData.type,
            version: backupData.version,
            totalItems: backupData.metadata.totalItems,
            cloudSaved: !!backupData.metadata.cloudSaved,
            slim: !!backupData.metadata.slim
        });
        writeLocalStorageJson('backup_info', backupInfo);
    }

    updateDataManagementUI() {
        const stats = this.getDataStatistics();
        const setText = (id, value) => {
            const el = document.getElementById(id);
            if (el) el.textContent = value;
        };
        setText('totalDataItems', String(stats.totalItems));
        setText('dataSize', formatBytes(stats.dataSize));
        setText('lastBackup', stats.lastCloudSave);
        setText('backupCount', String(this.getBackupInfo().length));

        const checkbox = document.getElementById('autoBackupEnabled');
        if (checkbox) checkbox.checked = this.autoBackupEnabled;
        const freq = document.getElementById('backupFrequency');
        if (freq) {
            const hours = String(Math.round(this.backupFrequency / (60 * 60 * 1000)));
            if ([...freq.options].some(opt => opt.value === hours)) freq.value = hours;
        }

        const list = document.getElementById('backupList');
        if (list) {
            const backups = this.getBackupList();
            if (backups.length === 0) {
                list.innerHTML = '<p class="backup-empty">No browser restore points yet. Create Backup saves to the live site and keeps a copy here.</p>';
            } else {
                list.innerHTML = backups.map(backup => {
                    const when = new Date(backup.timestamp).toLocaleString();
                    const where = backup.cloudSaved ? 'Live site' : 'This device only';
                    return `<div class="backup-item">
                        <div class="backup-info">
                            <h5>${escapeBackupText(backup.type || 'backup')} · ${escapeBackupText(where)}</h5>
                            <p>${escapeBackupText(when)} · ${backup.totalItems || 0} items</p>
                        </div>
                        <div class="backup-actions">
                            <button class="btn btn-outline" type="button" onclick="dataManager.restoreBackup('${backup.key}')">Restore</button>
                            <button class="btn btn-outline" type="button" onclick="dataManager.deleteBackup('${backup.key}')">Delete</button>
                        </div>
                    </div>`;
                }).join('');
            }
        }

        const status = document.getElementById('cloudBackupStatus');
        if (status) {
            const pending = getPendingCloudSave();
            const cloud = getCloudSaveInfo();
            status.classList.remove('is-warning', 'is-ok');
            if (pending) {
                status.classList.add('is-warning');
                status.textContent = `Not on the live site yet: ${pending.reason || 'last save stayed on this device'}. Log in and use Push local-only items, or Create Backup.`;
            } else if (cloud && cloud.timestamp) {
                status.classList.add('is-ok');
                status.textContent = `Live site backup is current as of ${new Date(cloud.timestamp).toLocaleString()}.`;
            } else {
                status.textContent = 'Live data loaded from MongoDB. Create Backup to record a restore point.';
            }
        }
    }
    
    getBackupInfo() {
        const info = localStorage.getItem('backup_info');
        return info ? JSON.parse(info) : [];
    }
    
    async restoreBackup(backupKey) {
        const backupData = localStorage.getItem(backupKey);
        if (!backupData) {
            showNotification('Backup not found!', 'error');
            return false;
        }
        
        try {
            const backup = JSON.parse(backupData);
            
            // Validate backup data
            if (!this.validateBackupData(backup)) {
                showNotification('Invalid backup data!', 'error');
                return false;
            }
            
            // Create current state backup before restore
            await this.createBackup('pre-restore');
            
            // Restore data, keeping current photos when the snapshot omitted large images
            const current = getAppDataSnapshot();
            inventory = mergeSlimRestore(backup.data.inventory, current.inventory);
            customers = mergeSlimRestore(backup.data.customers, current.customers);
            sales = mergeSlimRestore(backup.data.sales, current.sales);
            invoices = mergeSlimRestore(backup.data.invoices, current.invoices);
            window.inventory = inventory;
            window.customers = customers;
            window.sales = sales;
            
            // Save restored data
            await saveData();
            
            // Reload UI
            loadInventoryTable();
            loadCustomersTable();
            loadSalesTable();
            
            showNotification('Backup restored successfully!', 'success');
            this.updateDataManagementUI();
            return true;
            
        } catch (error) {
            logError('Backup restore failed', error);
            showNotification('Failed to restore backup!', 'error');
            return false;
        }
    }
    
    validateBackupData(backup) {
        return backup && 
               backup.data && 
               Array.isArray(backup.data.inventory) &&
               Array.isArray(backup.data.customers) &&
               Array.isArray(backup.data.sales) &&
               Array.isArray(backup.data.invoices);
    }
    
    setupDataVersioning() {
        // Track changes for versioning
        this.originalData = {
            inventory: [...inventory],
            customers: [...customers],
            sales: [...sales],
            invoices: [...invoices]
        };
    }
    
    trackChange(action, itemType, itemId, oldValue, newValue) {
        const change = {
            timestamp: new Date().toISOString(),
            action: action,
            itemType: itemType,
            itemId: itemId,
            oldValue: oldValue,
            newValue: newValue,
            user: 'current_user' // Could be enhanced with actual user tracking
        };
        
        this.changeHistory.push(change);
        
        // Keep only last 1000 changes
        if (this.changeHistory.length > 1000) {
            this.changeHistory = this.changeHistory.slice(-1000);
        }
        
        // Save change history
        localStorage.setItem('change_history', JSON.stringify(this.changeHistory));
    }
    
    setupDataIntegrityChecks() {
        // Run integrity checks periodically
        setInterval(() => {
            this.runDataIntegrityChecks();
        }, 60 * 60 * 1000); // Every hour
    }
    
    runDataIntegrityChecks() {
        const issues = [];
        
        // Check for duplicate IDs
        const allIds = [
            ...inventory.map(item => item.id),
            ...customers.map(item => item.id),
            ...sales.map(item => item.id),
            ...invoices.map(item => item.id)
        ];
        
        const duplicateIds = allIds.filter((id, index) => allIds.indexOf(id) !== index);
        if (duplicateIds.length > 0) {
            issues.push(`Duplicate IDs found: ${duplicateIds.join(', ')}`);
        }
        
        // Check for missing required fields
        inventory.forEach((item, index) => {
            if (!item.description || !item.status) {
                issues.push(`Inventory item ${index} missing required fields`);
            }
        });
        
        customers.forEach((customer, index) => {
            if (!customer.name) {
                issues.push(`Customer ${index} missing required fields`);
            }
        });
        
        if (issues.length > 0) {
            console.warn('Data integrity issues found:', issues);
            showNotification(`Data integrity issues found: ${issues.length}`, 'warning');
        }
        
        return issues;
    }
    
    setupExportFormats() {
        // Export functionality will be added here
    }
    
    exportToCSV(data, filename) {
        if (!data || data.length === 0) {
            showNotification('No data to export!', 'warning');
            return;
        }
        
        const headers = Object.keys(data[0]);
        const csvContent = [
            headers.join(','),
            ...data.map(row => headers.map(header => `"${row[header] || ''}"`).join(','))
        ].join('\n');
        
        this.downloadFile(csvContent, filename, 'text/csv');
    }
    
    exportToJSON(data, filename) {
        const jsonContent = JSON.stringify(data, null, 2);
        this.downloadFile(jsonContent, filename, 'application/json');
    }
    
    exportToExcel(data, filename) {
        // Simple Excel export using CSV format
        this.exportToCSV(data, filename.replace('.xlsx', '.csv'));
    }
    
    exportToPDF(data, filename) {
        // Use jsPDF to create a proper PDF
        if (typeof window.jspdf === 'undefined') {
            showError('PDF library not loaded', new Error('Please refresh the page and try again'));
            return;
        }
        
        showLoadingSpinner('Generating PDF...', 'export-pdf');
        
        try {
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF();
            
            // Add header
            doc.setFontSize(18);
            doc.text('Embroidery Inventory Report', 14, 20);
            doc.setFontSize(10);
            doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 30);
            doc.text(`Total Items: ${data.length}`, 14, 36);
            
            // Add table
            let yPos = 50;
            const pageHeight = doc.internal.pageSize.height;
            const margin = 14;
            const rowHeight = 8;
            
            if (data.length > 0) {
                const headers = Object.keys(data[0]);
                const colWidth = (doc.internal.pageSize.width - (margin * 2)) / headers.length;
                
                // Table headers
                doc.setFontSize(10);
                doc.setFont(undefined, 'bold');
                headers.forEach((header, i) => {
                    doc.text(header, margin + (i * colWidth), yPos);
                });
                yPos += rowHeight;
                
                // Table rows
                doc.setFont(undefined, 'normal');
                data.forEach((row, rowIndex) => {
                    if (yPos > pageHeight - 20) {
                        doc.addPage();
                        yPos = margin;
                    }
                    
                    headers.forEach((header, i) => {
                        const value = String(row[header] || '').substring(0, 30); // Truncate long values
                        doc.text(value, margin + (i * colWidth), yPos);
                    });
                    yPos += rowHeight;
                });
            }
            
            doc.save(filename || 'inventory_report.pdf');
            hideLoadingSpinner('export-pdf');
            showNotification('PDF exported successfully!', 'success');
        } catch (error) {
            console.error('PDF export error:', error);
            hideLoadingSpinner('export-pdf');
            showError('Failed to export PDF', error);
        }
    }
    
    // Export invoice as PDF
    exportInvoicePDF(saleIndex) {
        if (typeof window.jspdf === 'undefined') {
            showError('PDF library not loaded', new Error('Please refresh the page and try again'));
            return;
        }
        
        if (saleIndex < 0 || saleIndex >= sales.length) {
            showError('Invalid sale', new Error('Sale record not found'));
            return;
        }
        
        showLoadingSpinner('Generating invoice PDF...', 'export-invoice-pdf');
        
        try {
            const sale = sales[saleIndex];
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF();
            
            // Invoice header
            doc.setFontSize(24);
            doc.text('INVOICE', 105, 20, { align: 'center' });
            
            doc.setFontSize(10);
            const date = new Date().toLocaleDateString();
            doc.text(`Date: ${date}`, 14, 35);
            doc.text(`Invoice #: ${sale.id || saleIndex + 1}`, 14, 42);
            
            // Customer info
            if (sale.customer) {
                doc.setFontSize(12);
                doc.setFont(undefined, 'bold');
                doc.text('Bill To:', 14, 55);
                doc.setFont(undefined, 'normal');
                doc.setFontSize(10);
                doc.text(sale.customer, 14, 62);
                if (sale.customerContact) {
                    doc.text(sale.customerContact, 14, 69);
                }
            }
            
            // Item details
            let yPos = 90;
            doc.setFontSize(12);
            doc.setFont(undefined, 'bold');
            doc.text('Item Description', 14, yPos);
            doc.text('Quantity', 100, yPos);
            doc.text('Price', 140, yPos);
            doc.text('Total', 170, yPos);
            
            yPos += 8;
            doc.setDrawColor(200, 200, 200);
            doc.line(14, yPos, 200, yPos);
            yPos += 5;
            
            doc.setFont(undefined, 'normal');
            doc.setFontSize(10);
            const description = sale.itemName || sale.description || sale.itemDescription || 'Embroidery Item';
            const quantity = sale.quantity || 1;
            const listedPrice = parseFloat(sale.listedPrice) || 0;
            const lineTotal = listedPrice > 0 ? listedPrice : (parseFloat(sale.netAmount ?? sale.salePrice ?? sale.price ?? 0) || 0);
            const unitPrice = quantity > 0 ? lineTotal / quantity : lineTotal;
            
            doc.text(description.substring(0, 50), 14, yPos);
            doc.text(String(quantity), 100, yPos);
            doc.text(`$${unitPrice.toFixed(2)}`, 140, yPos);
            doc.text(`$${lineTotal.toFixed(2)}`, 170, yPos);
            
            // Totals
            yPos += 15;
            doc.line(140, yPos, 200, yPos);
            yPos += 8;
            
            doc.setFont(undefined, 'bold');
            doc.text('Subtotal:', 140, yPos);
            doc.text(`$${lineTotal.toFixed(2)}`, 170, yPos);
            
            const tax = parseFloat(sale.tax) || 0;
            if (tax > 0) {
                yPos += 8;
                doc.setFont(undefined, 'normal');
                doc.text('Tax:', 140, yPos);
                doc.text(`$${tax.toFixed(2)}`, 170, yPos);
            }
            
            const commissionAmount = parseFloat(sale.commissionAmount) || 0;
            const commissionPercent = parseFloat(sale.commission) || 0;
            const shopConsignment = typeof isShopConsignmentSale === 'function' && isShopConsignmentSale(sale);
            if (commissionAmount > 0 && !shopConsignment) {
                yPos += 8;
                doc.text(`Commission (${commissionPercent}%):`, 140, yPos);
                doc.text(`$${commissionAmount.toFixed(2)}`, 170, yPos);
            }
            if (shopConsignment) {
                yPos += 8;
                doc.setFont(undefined, 'normal');
                doc.setFontSize(9);
                doc.text('Shop commission is on your monthly shop statement.', 14, yPos + 4);
                yPos += 6;
            }
            
            yPos += 8;
            doc.line(140, yPos, 200, yPos);
            yPos += 8;
            
            const netTotal = parseFloat(sale.netAmount ?? sale.salePrice) || lineTotal;
            const grandTotal = netTotal + tax;
            doc.setFont(undefined, 'bold');
            doc.setFontSize(12);
            doc.text('Total:', 140, yPos);
            doc.text(`$${grandTotal.toFixed(2)}`, 170, yPos);
            
            // Notes
            if (sale.notes) {
                yPos += 15;
                doc.setFontSize(10);
                doc.setFont(undefined, 'normal');
                doc.text('Notes:', 14, yPos);
                yPos += 7;
                const notes = sale.notes.split('\n');
                notes.forEach(note => {
                    doc.text(note.substring(0, 80), 14, yPos);
                    yPos += 7;
                });
            }
            
            const filename = `invoice_${sale.id || saleIndex + 1}_${date.replace(/\//g, '-')}.pdf`;
            doc.save(filename);
            hideLoadingSpinner('export-invoice-pdf');
            showNotification('Invoice exported successfully!', 'success');
        } catch (error) {
            console.error('Invoice PDF export error:', error);
            hideLoadingSpinner('export-invoice-pdf');
            showError('Failed to export invoice', error);
        }
    }
    
    // Export sales report as PDF
    exportSalesReportPDF(startDate = null, endDate = null) {
        if (typeof window.jspdf === 'undefined') {
            showError('PDF library not loaded', new Error('Please refresh the page and try again'));
            return;
        }
        
        showLoadingSpinner('Generating sales report PDF...', 'export-sales-pdf');
        
        try {
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF();
            
            if (!startDate && !endDate && typeof getReportFilters === 'function') {
                const reportFilters = getReportFilters();
                startDate = reportFilters.startDate || null;
                endDate = reportFilters.endDate || null;
                if (!startDate && !endDate && reportFilters.dateFilter) {
                    const bounds = resolveReportPeriodBounds(reportFilters);
                    if (bounds) {
                        startDate = formatYmdLocal(bounds.start);
                        endDate = formatYmdLocal(bounds.end);
                    }
                }
            }

            let filteredSales = sales;
            const bounds = (startDate && endDate)
                ? resolveReportPeriodBounds({ startDate, endDate })
                : (startDate || endDate)
                    ? resolveReportPeriodBounds({
                        startDate: startDate || endDate,
                        endDate: endDate || startDate
                    })
                    : null;
            if (bounds) {
                filteredSales = sales.filter(sale => saleDateInBounds(sale.dateSold, bounds));
            }
            
            // Header
            doc.setFontSize(18);
            doc.text('Sales Report', 105, 20, { align: 'center' });
            doc.setFontSize(10);
            doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 30);
            if (startDate || endDate) {
                doc.text(`Period: ${startDate || 'Beginning'} to ${endDate || 'Today'}`, 14, 37);
            }
            doc.text(`Total Sales: ${filteredSales.length}`, 14, 44);
            
            // Calculate totals
            const totalRevenue = filteredSales.reduce((sum, sale) => sum + getSaleRevenueAmount(sale), 0);
            
            doc.text(`Total Revenue: $${totalRevenue.toFixed(2)}`, 14, 51);
            
            // Sales table
            let yPos = 65;
            doc.setFontSize(10);
            doc.setFont(undefined, 'bold');
            doc.text('Date', 14, yPos);
            doc.text('Customer', 50, yPos);
            doc.text('Item', 100, yPos);
            doc.text('Amount', 160, yPos);
            
            yPos += 8;
            doc.setDrawColor(200, 200, 200);
            doc.line(14, yPos, 200, yPos);
            yPos += 5;
            
            doc.setFont(undefined, 'normal');
            const pageHeight = doc.internal.pageSize.height;
            
            filteredSales.forEach(sale => {
                if (yPos > pageHeight - 20) {
                    doc.addPage();
                    yPos = 14;
                }
                
                const saleDate = sale.dateSold ? formatSaleReportDate(sale.dateSold) : 'N/A';
                const customer = (sale.customer || 'N/A').substring(0, 20);
                const item = (sale.itemName || sale.description || sale.itemDescription || 'N/A').substring(0, 25);
                const total = getSaleRevenueAmount(sale);
                
                doc.text(saleDate, 14, yPos);
                doc.text(customer, 50, yPos);
                doc.text(item, 100, yPos);
                doc.text(`$${total.toFixed(2)}`, 160, yPos);
                yPos += 7;
            });
            
            // Summary at end
            yPos += 5;
            doc.line(14, yPos, 200, yPos);
            yPos += 8;
            doc.setFont(undefined, 'bold');
            doc.text('Total Revenue:', 140, yPos);
            doc.text(`$${totalRevenue.toFixed(2)}`, 160, yPos);
            
            const filename = `sales_report_${new Date().toISOString().split('T')[0]}.pdf`;
            doc.save(filename);
            hideLoadingSpinner('export-sales-pdf');
            showNotification('Sales report exported successfully!', 'success');
        } catch (error) {
            console.error('Sales report PDF export error:', error);
            hideLoadingSpinner('export-sales-pdf');
            showError('Failed to export sales report', error);
        }
    }
    
    // Export customer order history as PDF
    exportCustomerOrderHistoryPDF(customerName) {
        if (typeof window.jspdf === 'undefined') {
            showError('PDF library not loaded', new Error('Please refresh the page and try again'));
            return;
        }
        
        showLoadingSpinner('Generating customer order history PDF...', 'export-customer-pdf');
        
        try {
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF();
            
            // Get customer orders
            const customerOrders = inventory.filter(item => item.customer === customerName);
            const customerSales = sales.filter(sale => sale.customer === customerName);
            
            // Header
            doc.setFontSize(18);
            doc.text('Customer Order History', 105, 20, { align: 'center' });
            doc.setFontSize(12);
            doc.text(customerName, 105, 30, { align: 'center' });
            doc.setFontSize(10);
            doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 40);
            doc.text(`Total Orders: ${customerOrders.length}`, 14, 47);
            doc.text(`Total Sales: ${customerSales.length}`, 14, 54);
            
            // Calculate totals
            const totalSpent = customerOrders.reduce((sum, item) => {
                const price = parseFloat(item.price) || 0;
                const qty = parseFloat(item.quantity) || 1;
                return sum + (price * qty);
            }, 0);
            
            doc.text(`Total Spent: $${totalSpent.toFixed(2)}`, 14, 61);
            
            // Orders table
            let yPos = 75;
            doc.setFontSize(10);
            doc.setFont(undefined, 'bold');
            doc.text('Date', 14, yPos);
            doc.text('Description', 50, yPos);
            doc.text('Status', 120, yPos);
            doc.text('Amount', 150, yPos);
            
            yPos += 8;
            doc.setDrawColor(200, 200, 200);
            doc.line(14, yPos, 200, yPos);
            yPos += 5;
            
            doc.setFont(undefined, 'normal');
            const pageHeight = doc.internal.pageSize.height;
            
            customerOrders.forEach(order => {
                if (yPos > pageHeight - 20) {
                    doc.addPage();
                    yPos = 14;
                }
                
                const orderDate = order.dueDate ? new Date(order.dueDate).toLocaleDateString() : 'N/A';
                const description = (order.description || 'N/A').substring(0, 30);
                const status = (order.status || 'pending').substring(0, 15);
                const amount = parseFloat(order.price) || 0;
                const qty = parseFloat(order.quantity) || 1;
                const total = amount * qty;
                
                doc.text(orderDate, 14, yPos);
                doc.text(description, 50, yPos);
                doc.text(status, 120, yPos);
                doc.text(`$${total.toFixed(2)}`, 150, yPos);
                yPos += 7;
            });
            
            const filename = `customer_history_${customerName.replace(/[^a-z0-9]/gi, '_')}_${new Date().toISOString().split('T')[0]}.pdf`;
            doc.save(filename);
            hideLoadingSpinner('export-customer-pdf');
            showNotification('Customer order history exported successfully!', 'success');
        } catch (error) {
            console.error('Customer order history PDF export error:', error);
            hideLoadingSpinner('export-customer-pdf');
            showError('Failed to export customer order history', error);
        }
    }
    
    generateReportContent(data) {
        const timestamp = new Date().toLocaleString();
        return `
            <!DOCTYPE html>
            <html>
            <head>
                <title>Embroidery Inventory Report</title>
                <style>
                    body { font-family: Arial, sans-serif; margin: 20px; }
                    table { width: 100%; border-collapse: collapse; margin-top: 20px; }
                    th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
                    th { background-color: #f2f2f2; }
                    .header { text-align: center; margin-bottom: 30px; }
                </style>
            </head>
            <body>
                <div class="header">
                    <h1>Embroidery Inventory Report</h1>
                    <p>Generated on: ${timestamp}</p>
                    <p>Total Items: ${data.length}</p>
                </div>
                <table>
                    <thead>
                        <tr>
                            ${Object.keys(data[0] || {}).map(key => `<th>${key}</th>`).join('')}
                        </tr>
                    </thead>
                    <tbody>
                        ${data.map(row => `
                            <tr>
                                ${Object.values(row).map(value => `<td>${value || ''}</td>`).join('')}
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </body>
            </html>
        `;
    }
    
    downloadFile(content, filename, mimeType) {
        const blob = new Blob([content], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    }
    
    getDataStatistics() {
        return {
            inventory: inventory.length,
            customers: customers.length,
            sales: sales.length,
            invoices: invoices.length,
            totalItems: inventory.length + customers.length + sales.length + invoices.length,
            lastBackup: this.getLastBackupTime(),
            lastCloudSave: this.getLastCloudSaveTime(),
            dataSize: this.calculateDataSize(),
            changeHistory: this.changeHistory.length
        };
    }
    
    getLastBackupTime() {
        return this.getLastCloudSaveTime();
    }

    getLastCloudSaveTime() {
        const cloud = getCloudSaveInfo();
        if (cloud && cloud.timestamp) {
            return new Date(cloud.timestamp).toLocaleString();
        }
        const backupInfo = this.getBackupInfo();
        if (backupInfo.length === 0) return 'Never';
        const lastBackup = backupInfo[backupInfo.length - 1];
        return new Date(lastBackup.timestamp).toLocaleString();
    }
    
    calculateDataSize() {
        const data = {
            inventory, customers, sales, invoices
        };
        const jsonString = JSON.stringify(data);
        return new Blob([jsonString]).size;
    }
    
    enableAutoBackup() {
        this.autoBackupEnabled = true;
        localStorage.setItem('embroidery_auto_backup', '1');
        this.setupAutoBackup();
        showNotification('Auto-backup enabled!', 'success');
    }
    
    disableAutoBackup() {
        this.autoBackupEnabled = false;
        localStorage.setItem('embroidery_auto_backup', '0');
        if (this.backupInterval) {
            clearInterval(this.backupInterval);
            this.backupInterval = null;
        }
        showNotification('Auto-backup disabled!', 'info');
    }
    
    setBackupFrequency(hours) {
        this.backupFrequency = hours * 60 * 60 * 1000;
        localStorage.setItem('embroidery_backup_frequency_hours', String(hours));
        if (this.autoBackupEnabled) {
            this.setupAutoBackup();
        }
        showNotification(`Backup frequency set to ${hours} hours!`, 'success');
    }
    
    getBackupList() {
        return this.getBackupInfo().sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    }
    
    deleteBackup(backupKey) {
        localStorage.removeItem(backupKey);
        
        // Update backup info
        const backupInfo = this.getBackupInfo();
        const updatedInfo = backupInfo.filter(backup => backup.key !== backupKey);
        localStorage.setItem('backup_info', JSON.stringify(updatedInfo));
        this.updateDataManagementUI();
        
        showNotification('Backup deleted successfully!', 'success');
    }
    
    exportAllData() {
        const allData = {
            inventory, customers, sales, invoices,
            metadata: {
                exportDate: new Date().toISOString(),
                version: this.dataVersion,
                totalItems: this.getDataStatistics().totalItems
            }
        };
        
        this.exportToJSON(allData, `embroidery_data_export_${new Date().toISOString().split('T')[0]}.json`);
    }
    
    importData(file) {
        const reader = new FileReader();
        reader.onload = async (e) => {
            try {
                const importedData = JSON.parse(e.target.result);
                
                if (!this.validateBackupData({ data: importedData })) {
                    showNotification('Invalid data format!', 'error');
                    return;
                }
                
                // Create backup before import
                await this.createBackup('pre-import');
                
                // Import data
                inventory = [...importedData.inventory];
                customers = [...importedData.customers];
                sales = [...importedData.sales];
                invoices = [...(importedData.invoices || [])];
                window.inventory = inventory;
                window.customers = customers;
                window.sales = sales;
                
                // Save imported data
                await saveData();
                
                // Reload UI
                loadInventoryTable();
                loadCustomersTable();
                loadSalesTable();
                
                showNotification('Data imported successfully!', 'success');
                
            } catch (error) {
                logError('Data import failed', error);
                showNotification('Failed to import data!', 'error');
            }
        };
        reader.readAsText(file);
    }
}

// Initialize data manager
const dataManager = new DataManager();

function toggleAutoBackup() {
    const enabled = document.getElementById('autoBackupEnabled')?.checked;
    if (enabled) dataManager.enableAutoBackup();
    else dataManager.disableAutoBackup();
}

function changeBackupFrequency() {
    const hours = parseInt(document.getElementById('backupFrequency')?.value || '24', 10);
    dataManager.setBackupFrequency(hours);
}

function runDataIntegrityCheck() {
    const issues = dataManager.runDataIntegrityChecks();
    if (!issues.length) {
        showNotification('Data looks consistent', 'success');
    }
    dataManager.updateDataManagementUI();
}

function exportInventoryCSV() {
    dataManager.exportToCSV(stripHeavyMedia(inventory), 'inventory.csv');
}

function exportCustomersCSV() {
    dataManager.exportToCSV(stripHeavyMedia(customers), 'customers.csv');
}

function exportSalesCSV() {
    dataManager.exportToCSV(stripHeavyMedia(sales), 'sales.csv');
}

function exportAllJSON() {
    dataManager.exportAllData();
}

function exportReportPDF() {
    dataManager.exportToPDF(stripHeavyMedia(inventory), 'inventory_report.pdf');
}

function escapeBackupText(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

// Advanced Analytics & Reporting System
class AnalyticsManager {
    constructor() {
        this.charts = new Map();
        this.analyticsData = null;
        this.predictiveModels = new Map();
        this.initializeAnalytics();
    }
    
    initializeAnalytics() {
        this.setupCharts();
        this.setupPredictiveAnalytics();
        this.setupRealTimeUpdates();
    }
    
    setupCharts() {
        // Initialize Chart.js if available
        if (typeof Chart !== 'undefined') {
            this.initializeChartJS();
        } else {
            // Fallback to simple HTML/CSS charts
            this.initializeSimpleCharts();
        }
    }
    
    initializeChartJS() {
        // Revenue trend chart
        const revenueCtx = document.getElementById('revenueChart');
        if (revenueCtx) {
            this.charts.set('revenue', new Chart(revenueCtx, {
                type: 'line',
                data: this.getRevenueData(),
                options: this.getChartOptions('Revenue Trend', 'line')
            }));
        }
        
        // Project status pie chart
        const statusCtx = document.getElementById('statusChart');
        if (statusCtx) {
            this.charts.set('status', new Chart(statusCtx, {
                type: 'doughnut',
                data: this.getStatusData(),
                options: this.getChartOptions('Project Status', 'doughnut')
            }));
        }
        
        // Monthly completion chart
        const completionCtx = document.getElementById('completionChart');
        if (completionCtx) {
            this.charts.set('completion', new Chart(completionCtx, {
                type: 'bar',
                data: this.getCompletionData(),
                options: this.getChartOptions('Monthly Completions', 'bar')
            }));
        }
    }
    
    initializeSimpleCharts() {
        // Create simple HTML/CSS based charts
        this.createSimpleCharts();
    }
    
    createSimpleCharts() {
        // Revenue trend chart
        const revenueData = this.getRevenueData();
        const revenueChart = document.getElementById('revenueChart');
        if (revenueChart) {
            revenueChart.innerHTML = this.generateSimpleLineChart(revenueData);
        }
        
        // Status pie chart
        const statusData = this.getStatusData();
        const statusChart = document.getElementById('statusChart');
        if (statusChart) {
            statusChart.innerHTML = this.generateSimplePieChart(statusData);
        }
    }
    
    generateSimpleLineChart(data) {
        const maxValue = Math.max(...data.datasets[0].data);
        const minValue = Math.min(...data.datasets[0].data);
        const range = maxValue - minValue;
        
        let html = '<div class="simple-chart line-chart">';
        html += '<div class="chart-header">' + data.title + '</div>';
        html += '<div class="chart-content">';
        
        data.datasets[0].data.forEach((value, index) => {
            const height = range > 0 ? ((value - minValue) / range) * 100 : 50;
            const left = (index / (data.datasets[0].data.length - 1)) * 100;
            
            html += `<div class="chart-bar" style="left: ${left}%; height: ${height}%;" title="${data.labels[index]}: $${value}"></div>`;
        });
        
        html += '</div></div>';
        return html;
    }
    
    generateSimplePieChart(data) {
        let html = '<div class="simple-chart pie-chart">';
        html += '<div class="chart-header">' + data.title + '</div>';
        html += '<div class="chart-content">';
        
        const total = data.datasets[0].data.reduce((sum, value) => sum + value, 0);
        let cumulativePercentage = 0;
        
        data.datasets[0].data.forEach((value, index) => {
            const percentage = (value / total) * 100;
            const color = data.datasets[0].backgroundColor[index];
            
            html += `<div class="pie-segment" style="background: ${color}; transform: rotate(${cumulativePercentage * 3.6}deg); width: ${percentage}%;" title="${data.labels[index]}: ${value}"></div>`;
            cumulativePercentage += percentage;
        });
        
        html += '</div></div>';
        return html;
    }
    
    getRevenueData() {
        const last12Months = this.getLast12Months();
        const revenueData = last12Months.map(month => {
            const monthSales = sales.filter(sale => {
                const saleDate = new Date(sale.dateSold);
                return saleDate.getMonth() === month.month && saleDate.getFullYear() === month.year;
            });
            return monthSales.reduce((sum, sale) => sum + getSaleRevenueAmount(sale), 0);
        });
        
        return {
            title: 'Monthly Revenue',
            labels: last12Months.map(m => m.name),
            datasets: [{
                label: 'Revenue',
                data: revenueData,
                borderColor: '#4A90A4',
                backgroundColor: 'rgba(74, 144, 164, 0.1)',
                tension: 0.4
            }]
        };
    }
    
    getStatusData() {
        const statusCounts = {
            'Pending': inventory.filter(item => item.status === 'pending').length,
            'In Progress': inventory.filter(item => item.status === 'in-progress').length,
            'Completed': inventory.filter(item => item.status === 'completed').length,
            'Gift': inventory.filter(item => item.status === 'gift').length,
            'Sold': inventory.filter(item => item.status === 'sold').length
        };
        
        return {
            title: 'Project Status Distribution',
            labels: Object.keys(statusCounts),
            datasets: [{
                data: Object.values(statusCounts),
                backgroundColor: ['#ffc107', '#17a2b8', '#28a745', '#9C27B0', '#dc3545']
            }]
        };
    }
    
    getCompletionData() {
        const last6Months = this.getLast6Months();
        const completionData = last6Months.map(month => {
            const monthCompletions = inventory.filter(item => {
                const completionDate = new Date(item.dateCompleted || item.dateAdded);
                return completionDate.getMonth() === month.month && completionDate.getFullYear() === month.year;
            });
            return monthCompletions.length;
        });
        
        return {
            title: 'Monthly Completions',
            labels: last6Months.map(m => m.name),
            datasets: [{
                label: 'Completions',
                data: completionData,
                backgroundColor: '#28a745'
            }]
        };
    }
    
    getLast12Months() {
        const months = [];
        const now = new Date();
        
        for (let i = 11; i >= 0; i--) {
            const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
            months.push({
                name: date.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
                month: date.getMonth(),
                year: date.getFullYear()
            });
        }
        
        return months;
    }
    
    getLast6Months() {
        const months = [];
        const now = new Date();
        
        for (let i = 5; i >= 0; i--) {
            const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
            months.push({
                name: date.toLocaleDateString('en-US', { month: 'short' }),
                month: date.getMonth(),
                year: date.getFullYear()
            });
        }
        
        return months;
    }
    
    getChartOptions(title, type) {
        const baseOptions = {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom'
                },
                title: {
                    display: true,
                    text: title
                }
            }
        };
        
        if (type === 'line') {
            baseOptions.scales = {
                y: {
                    beginAtZero: true,
                    ticks: {
                        callback: function(value) {
                            return '$' + value.toFixed(2);
                        }
                    }
                }
            };
        }
        
        return baseOptions;
    }
    
    setupPredictiveAnalytics() {
        this.predictiveModels.set('revenue', new RevenuePredictor());
        this.predictiveModels.set('completion', new CompletionPredictor());
        this.predictiveModels.set('demand', new DemandPredictor());
    }
    
    generatePredictiveInsights() {
        const insights = [];
        
        // Revenue prediction
        const revenuePrediction = this.predictiveModels.get('revenue').predict();
        if (revenuePrediction) {
            insights.push({
                type: 'revenue',
                title: 'Revenue Forecast',
                message: `Based on current trends, projected revenue for next month: $${revenuePrediction.toFixed(2)}`,
                confidence: revenuePrediction.confidence,
                trend: revenuePrediction.trend
            });
        }
        
        // Completion prediction
        const completionPrediction = this.predictiveModels.get('completion').predict();
        if (completionPrediction) {
            insights.push({
                type: 'completion',
                title: 'Completion Forecast',
                message: `Expected completions next month: ${completionPrediction.count} projects`,
                confidence: completionPrediction.confidence,
                trend: completionPrediction.trend
            });
        }
        
        // Demand prediction
        const demandPrediction = this.predictiveModels.get('demand').predict();
        if (demandPrediction) {
            insights.push({
                type: 'demand',
                title: 'Demand Analysis',
                message: `Peak demand expected in: ${demandPrediction.peakMonth}`,
                confidence: demandPrediction.confidence,
                trend: demandPrediction.trend
            });
        }
        
        return insights;
    }
    
    setupRealTimeUpdates() {
        // Update analytics every 5 minutes
        setInterval(() => {
            this.updateAnalytics();
        }, 5 * 60 * 1000);
    }
    
    updateAnalytics() {
        this.analyticsData = this.calculateAnalytics();
        this.updateCharts();
        this.updateStatistics();
    }
    
    calculateAnalytics() {
        return {
            totalRevenue: this.calculateTotalRevenue(),
            averageProjectValue: this.calculateAverageProjectValue(),
            completionRate: this.calculateCompletionRate(),
            customerRetention: this.calculateCustomerRetention(),
            monthlyGrowth: this.calculateMonthlyGrowth(),
            topCustomers: this.getTopCustomers(),
            topCategories: this.getTopCategories(),
            seasonalTrends: this.getSeasonalTrends()
        };
    }
    
    calculateTotalRevenue() {
        return sales.reduce((sum, sale) => sum + getSaleRevenueAmount(sale), 0);
    }
    
    calculateAverageProjectValue() {
        const totalRevenue = this.calculateTotalRevenue();
        const totalProjects = inventory.length;
        return totalProjects > 0 ? totalRevenue / totalProjects : 0;
    }
    
    calculateCompletionRate() {
        const totalProjects = inventory.length;
        const completedProjects = inventory.filter(item => item.status === 'completed' || item.status === 'sold' || item.status === 'gift').length;
        return totalProjects > 0 ? (completedProjects / totalProjects) * 100 : 0;
    }
    
    calculateCustomerRetention() {
        // Simple retention calculation based on repeat customers
        const customerIds = sales.map(sale => sale.customerId).filter(Boolean);
        const uniqueCustomers = new Set(customerIds);
        const repeatCustomers = customerIds.filter((id, index) => customerIds.indexOf(id) !== index);
        
        return uniqueCustomers.size > 0 ? (repeatCustomers.length / uniqueCustomers.size) * 100 : 0;
    }
    
    calculateMonthlyGrowth() {
        const currentMonth = new Date().getMonth();
        const currentYear = new Date().getFullYear();
        
        const currentMonthRevenue = sales.filter(sale => {
            const saleDate = new Date(sale.dateSold);
            return saleDate.getMonth() === currentMonth && saleDate.getFullYear() === currentYear;
        }).reduce((sum, sale) => sum + getSaleRevenueAmount(sale), 0);
        
        const lastMonth = currentMonth === 0 ? 11 : currentMonth - 1;
        const lastMonthYear = currentMonth === 0 ? currentYear - 1 : currentYear;
        
        const lastMonthRevenue = sales.filter(sale => {
            const saleDate = new Date(sale.dateSold);
            return saleDate.getMonth() === lastMonth && saleDate.getFullYear() === lastMonthYear;
        }).reduce((sum, sale) => sum + getSaleRevenueAmount(sale), 0);
        
        return lastMonthRevenue > 0 ? ((currentMonthRevenue - lastMonthRevenue) / lastMonthRevenue) * 100 : 0;
    }
    
    getTopCustomers() {
        const customerSales = {};
        sales.forEach(sale => {
            if (sale.customer) {
                customerSales[sale.customer] = (customerSales[sale.customer] || 0) + getSaleRevenueAmount(sale);
            }
        });
        
        return Object.entries(customerSales)
            .sort(([,a], [,b]) => b - a)
            .slice(0, 5)
            .map(([customer, revenue]) => ({ customer, revenue }));
    }
    
    getTopCategories() {
        const categoryCounts = {};
        inventory.forEach(item => {
            if (item.category) {
                categoryCounts[item.category] = (categoryCounts[item.category] || 0) + 1;
            }
        });
        
        return Object.entries(categoryCounts)
            .sort(([,a], [,b]) => b - a)
            .slice(0, 5)
            .map(([category, count]) => ({ category, count }));
    }
    
    getSeasonalTrends() {
        const monthlyData = {};
        sales.forEach(sale => {
            const month = new Date(sale.dateSold).getMonth();
            monthlyData[month] = (monthlyData[month] || 0) + getSaleRevenueAmount(sale);
        });
        
        return monthlyData;
    }
    
    updateCharts() {
        this.charts.forEach((chart, key) => {
            if (chart && chart.update) {
                chart.update();
            }
        });
    }
    
    updateStatistics() {
        const stats = this.analyticsData;
        
        // Update DOM elements
        const elements = {
            totalProjects: inventory.length,
            totalRevenue: '$' + stats.totalRevenue.toFixed(2),
            completedProjects: inventory.filter(item => item.status === 'completed' || item.status === 'sold' || item.status === 'gift').length,
            activeCustomers: customers.length,
            avgProjectValue: '$' + stats.averageProjectValue.toFixed(2),
            completionRate: stats.completionRate.toFixed(1) + '%'
        };
        
        Object.entries(elements).forEach(([id, value]) => {
            const element = document.getElementById(id);
            if (element) {
                element.textContent = value;
            }
        });
    }
    
    generateComprehensiveReport() {
        const reportData = this.calculateAnalytics();
        const insights = this.generatePredictiveInsights();
        
        const report = {
            generatedAt: new Date().toISOString(),
            summary: reportData,
            insights: insights,
            charts: {
                revenue: this.getRevenueData(),
                status: this.getStatusData(),
                completion: this.getCompletionData()
            }
        };
        
        this.displayReport(report);
        return report;
    }
    
    displayReport(report) {
        const reportContent = document.getElementById('reportContent');
        if (!reportContent) return;
        
        reportContent.innerHTML = this.generateReportHTML(report);
    }
    
    generateReportHTML(report) {
        let html = '<div class="comprehensive-report">';
        
        // Header
        html += '<div class="report-header">';
        html += '<h2>Comprehensive Business Report</h2>';
        html += '<p>Generated on: ' + new Date(report.generatedAt).toLocaleString() + '</p>';
        html += '</div>';
        
        // Summary cards
        html += '<div class="report-summary">';
        html += '<h3>Business Summary</h3>';
        html += '<div class="summary-cards">';
        html += '<div class="summary-card"><h4>Total Revenue</h4><p>$' + report.summary.totalRevenue.toFixed(2) + '</p></div>';
        html += '<div class="summary-card"><h4>Average Project Value</h4><p>$' + report.summary.averageProjectValue.toFixed(2) + '</p></div>';
        html += '<div class="summary-card"><h4>Completion Rate</h4><p>' + report.summary.completionRate.toFixed(1) + '%</p></div>';
        html += '<div class="summary-card"><h4>Customer Retention</h4><p>' + report.summary.customerRetention.toFixed(1) + '%</p></div>';
        html += '</div></div>';
        
        // Insights
        if (report.insights.length > 0) {
            html += '<div class="report-insights">';
            html += '<h3>Predictive Insights</h3>';
            report.insights.forEach(insight => {
                html += '<div class="insight-card">';
                html += '<h4>' + insight.title + '</h4>';
                html += '<p>' + insight.message + '</p>';
                html += '<div class="insight-confidence">Confidence: ' + insight.confidence + '%</div>';
                html += '</div>';
            });
            html += '</div>';
        }
        
        // Charts
        html += '<div class="report-charts">';
        html += '<h3>Visual Analytics</h3>';
        html += '<div class="charts-grid">';
        html += '<div class="chart-container"><canvas id="revenueChart"></canvas></div>';
        html += '<div class="chart-container"><canvas id="statusChart"></canvas></div>';
        html += '<div class="chart-container"><canvas id="completionChart"></canvas></div>';
        html += '</div></div>';
        
        html += '</div>';
        
        return html;
    }
}

// Predictive Analytics Models
class RevenuePredictor {
    predict() {
        const last6Months = this.getLast6MonthsRevenue();
        if (last6Months.length < 3) return null;
        
        const trend = this.calculateTrend(last6Months);
        const nextMonth = last6Months[last6Months.length - 1] + trend;
        
        return {
            value: Math.max(0, nextMonth),
            trend: trend > 0 ? 'increasing' : trend < 0 ? 'decreasing' : 'stable',
            confidence: Math.min(95, 60 + (last6Months.length * 5))
        };
    }
    
    getLast6MonthsRevenue() {
        const months = [];
        const now = new Date();
        
        for (let i = 5; i >= 0; i--) {
            const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
            const monthRevenue = sales.filter(sale => {
                const saleDate = new Date(sale.dateSold);
                return saleDate.getMonth() === date.getMonth() && saleDate.getFullYear() === date.getFullYear();
            }).reduce((sum, sale) => sum + getSaleRevenueAmount(sale), 0);
            
            months.push(monthRevenue);
        }
        
        return months;
    }
    
    calculateTrend(data) {
        if (data.length < 2) return 0;
        
        const n = data.length;
        const sumX = (n * (n - 1)) / 2;
        const sumY = data.reduce((sum, val) => sum + val, 0);
        const sumXY = data.reduce((sum, val, index) => sum + (val * index), 0);
        const sumXX = data.reduce((sum, val, index) => sum + (index * index), 0);
        
        const slope = (n * sumXY - sumX * sumY) / (n * sumXX - sumX * sumX);
        return slope;
    }
}

class CompletionPredictor {
    predict() {
        const last6Months = this.getLast6MonthsCompletions();
        if (last6Months.length < 3) return null;
        
        const trend = this.calculateTrend(last6Months);
        const nextMonth = last6Months[last6Months.length - 1] + trend;
        
        return {
            count: Math.max(0, Math.round(nextMonth)),
            trend: trend > 0 ? 'increasing' : trend < 0 ? 'decreasing' : 'stable',
            confidence: Math.min(95, 60 + (last6Months.length * 5))
        };
    }
    
    getLast6MonthsCompletions() {
        const months = [];
        const now = new Date();
        
        for (let i = 5; i >= 0; i--) {
            const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
            const monthCompletions = inventory.filter(item => {
                const completionDate = new Date(item.dateCompleted || item.dateAdded);
                return completionDate.getMonth() === date.getMonth() && completionDate.getFullYear() === date.getFullYear();
            }).length;
            
            months.push(monthCompletions);
        }
        
        return months;
    }
    
    calculateTrend(data) {
        if (data.length < 2) return 0;
        
        const n = data.length;
        const sumX = (n * (n - 1)) / 2;
        const sumY = data.reduce((sum, val) => sum + val, 0);
        const sumXY = data.reduce((sum, val, index) => sum + (val * index), 0);
        const sumXX = data.reduce((sum, val, index) => sum + (index * index), 0);
        
        const slope = (n * sumXY - sumX * sumY) / (n * sumXX - sumX * sumX);
        return slope;
    }
}

class DemandPredictor {
    predict() {
        const seasonalData = this.getSeasonalData();
        const currentMonth = new Date().getMonth();
        
        // Find peak month
        const peakMonth = Object.entries(seasonalData).reduce((a, b) => 
            seasonalData[a[0]] > seasonalData[b[0]] ? a : b
        )[0];
        
        const monthNames = ['January', 'February', 'March', 'April', 'May', 'June',
                           'July', 'August', 'September', 'October', 'November', 'December'];
        
        return {
            peakMonth: monthNames[parseInt(peakMonth)],
            trend: 'seasonal',
            confidence: 75
        };
    }
    
    getSeasonalData() {
        const monthlyData = {};
        sales.forEach(sale => {
            const month = new Date(sale.dateSold).getMonth();
            monthlyData[month] = (monthlyData[month] || 0) + 1;
        });
        
        return monthlyData;
    }
}

// Initialize analytics manager
const analyticsManager = new AnalyticsManager();

// Professional Desktop Features & Integration
class DesktopManager {
    constructor() {
        this.isElectron = this.detectElectron();
        this.fileSystemAccess = null;
        this.notificationPermission = null;
        this.systemIntegration = null;
        this.initializeDesktopFeatures();
    }
    
    detectElectron() {
        return typeof window !== 'undefined' && window.process && window.process.type;
    }
    
    initializeDesktopFeatures() {
        if (this.isElectron) {
            this.setupElectronFeatures();
        } else {
            this.setupWebFeatures();
        }
        
        this.setupNotifications();
        this.setupFileSystemAccess();
        this.setupSystemIntegration();
        this.setupAutoStart();
    }
    
    setupElectronFeatures() {
        // Electron-specific features
        if (window.require) {
            try {
                const { ipcRenderer } = window.require('electron');
                this.electronAPI = ipcRenderer;
                this.setupElectronIPC();
            } catch (error) {
                console.warn('Electron API not available:', error);
            }
        }
    }
    
    setupWebFeatures() {
        // Web-based desktop features
        this.setupWebNotifications();
        this.setupWebFileSystem();
        this.setupWebSystemIntegration();
    }
    
    setupElectronIPC() {
        if (!this.electronAPI) return;
        
        // Listen for system events
        this.electronAPI.on('system-notification', (event, data) => {
            this.showSystemNotification(data.title, data.body, data.icon);
        });
        
        this.electronAPI.on('file-opened', (event, data) => {
            this.handleFileOpen(data);
        });
        
        this.electronAPI.on('app-close', (event) => {
            this.handleAppClose();
        });
    }
    
    setupNotifications() {
        if ('Notification' in window) {
            this.notificationPermission = Notification.permission;
            
            // Don't auto-request notification permission
            // Users can enable it manually if needed
            // if (this.notificationPermission === 'default') {
            //     this.requestNotificationPermission();
            // }
        }
    }
    
    async requestNotificationPermission() {
        try {
            this.notificationPermission = await Notification.requestPermission();
            return this.notificationPermission === 'granted';
        } catch (error) {
            console.warn('Notification permission request failed:', error);
            return false;
        }
    }
    
    showNotification(title, options = {}) {
        if (this.notificationPermission === 'granted') {
            const notification = new Notification(title, {
                icon: options.icon || '/logos/my-logo.png',
                badge: '/logos/my-logo.png',
                body: options.body || '',
                tag: options.tag || 'embroidery-app',
                requireInteraction: options.requireInteraction || false,
                ...options
            });
            
            if (options.onclick) {
                notification.onclick = options.onclick;
            }
            
            // Auto-close after 5 seconds unless requireInteraction is true
            if (!options.requireInteraction) {
                setTimeout(() => notification.close(), 5000);
            }
            
            return notification;
        } else {
            // Fallback to browser notification
            this.showBrowserNotification(title, options);
        }
    }
    
    showBrowserNotification(title, options = {}) {
        // Create a custom notification element
        const notification = document.createElement('div');
        notification.className = 'desktop-notification';
        notification.innerHTML = `
            <div class="notification-content">
                <div class="notification-icon">
                    <i class="fas fa-bell"></i>
                </div>
                <div class="notification-text">
                    <div class="notification-title">${title}</div>
                    <div class="notification-body">${options.body || ''}</div>
                </div>
                <button class="notification-close" onclick="this.parentElement.parentElement.remove()">
                    <i class="fas fa-times"></i>
                </button>
            </div>
        `;
        
        document.body.appendChild(notification);
        
        // Auto-remove after 5 seconds
        setTimeout(() => {
            if (notification.parentElement) {
                notification.remove();
            }
        }, 5000);
        
        return notification;
    }
    
    setupFileSystemAccess() {
        if ('showOpenFilePicker' in window) {
            this.fileSystemAccess = 'native';
        } else if (this.isElectron) {
            this.fileSystemAccess = 'electron';
        } else {
            this.fileSystemAccess = 'fallback';
        }
    }
    
    async openFile(options = {}) {
        if (this.fileSystemAccess === 'native') {
            return this.openFileNative(options);
        } else if (this.fileSystemAccess === 'electron') {
            return this.openFileElectron(options);
        } else {
            return this.openFileFallback(options);
        }
    }
    
    async openFileNative(options) {
        try {
            const fileHandles = await window.showOpenFilePicker({
                types: options.types || [
                    {
                        description: 'JSON files',
                        accept: { 'application/json': ['.json'] }
                    },
                    {
                        description: 'CSV files',
                        accept: { 'text/csv': ['.csv'] }
                    }
                ],
                multiple: options.multiple || false
            });
            
            const files = [];
            for (const fileHandle of fileHandles) {
                const file = await fileHandle.getFile();
                files.push(file);
            }
            
            return files;
        } catch (error) {
            if (error.name !== 'AbortError') {
                console.error('File open failed:', error);
            }
            return [];
        }
    }
    
    async openFileElectron(options) {
        if (!this.electronAPI) return [];
        
        try {
            const result = await this.electronAPI.invoke('open-file', options);
            return result;
        } catch (error) {
            console.error('Electron file open failed:', error);
            return [];
        }
    }
    
    openFileFallback(options) {
        return new Promise((resolve) => {
            const input = document.createElement('input');
            input.type = 'file';
            input.multiple = options.multiple || false;
            input.accept = options.accept || '.json,.csv';
            
            input.onchange = (e) => {
                resolve(Array.from(e.target.files));
            };
            
            input.click();
        });
    }
    
    async saveFile(content, filename, mimeType = 'application/json') {
        if (this.fileSystemAccess === 'native') {
            return this.saveFileNative(content, filename, mimeType);
        } else if (this.fileSystemAccess === 'electron') {
            return this.saveFileElectron(content, filename, mimeType);
        } else {
            return this.saveFileFallback(content, filename, mimeType);
        }
    }
    
    async saveFileNative(content, filename, mimeType) {
        try {
            const fileHandle = await window.showSaveFilePicker({
                suggestedName: filename,
                types: [{
                    description: 'Files',
                    accept: { [mimeType]: ['.' + filename.split('.').pop()] }
                }]
            });
            
            const writable = await fileHandle.createWritable();
            await writable.write(content);
            await writable.close();
            
            return true;
        } catch (error) {
            if (error.name !== 'AbortError') {
                console.error('File save failed:', error);
            }
            return false;
        }
    }
    
    async saveFileElectron(content, filename, mimeType) {
        if (!this.electronAPI) return false;
        
        try {
            await this.electronAPI.invoke('save-file', { content, filename, mimeType });
            return true;
        } catch (error) {
            console.error('Electron file save failed:', error);
            return false;
        }
    }
    
    saveFileFallback(content, filename, mimeType) {
        const blob = new Blob([content], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        return true;
    }
    
    setupSystemIntegration() {
        this.setupAutoStart();
        this.setupSystemTray();
        this.setupGlobalShortcuts();
        this.setupFileAssociations();
    }
    
    setupAutoStart() {
        // Check if app should start with system
        const autoStart = localStorage.getItem('embroidery_auto_start');
        if (autoStart === 'true') {
            this.enableAutoStart();
        }
    }
    
    enableAutoStart() {
        localStorage.setItem('embroidery_auto_start', 'true');
        
        if (this.isElectron && this.electronAPI) {
            this.electronAPI.invoke('enable-auto-start');
        }
        
        this.showNotification('Auto-start enabled', {
            body: 'App will start automatically with your system',
            icon: '/logos/my-logo.png'
        });
    }
    
    disableAutoStart() {
        localStorage.setItem('embroidery_auto_start', 'false');
        
        if (this.isElectron && this.electronAPI) {
            this.electronAPI.invoke('disable-auto-start');
        }
        
        this.showNotification('Auto-start disabled', {
            body: 'App will not start automatically with your system',
            icon: '/logos/my-logo.png'
        });
    }
    
    setupSystemTray() {
        if (this.isElectron && this.electronAPI) {
            this.electronAPI.invoke('setup-tray', {
                title: 'Embroidery Inventory',
                icon: '/logos/my-logo.png',
                menu: [
                    { label: 'Show App', click: () => this.showApp() },
                    { label: 'Hide App', click: () => this.hideApp() },
                    { type: 'separator' },
                    { label: 'Create Backup', click: () => dataManager.createBackup('manual') },
                    { label: 'Export Data', click: () => dataManager.exportAllData() },
                    { type: 'separator' },
                    { label: 'Quit', click: () => this.quitApp() }
                ]
            });
        }
    }
    
    setupGlobalShortcuts() {
        if (this.isElectron && this.electronAPI) {
            this.electronAPI.invoke('register-global-shortcuts', {
                'CmdOrCtrl+Shift+E': () => this.showApp(),
                'CmdOrCtrl+Shift+B': () => dataManager.createBackup('manual'),
                'CmdOrCtrl+Shift+Q': () => this.quitApp()
            });
        }
    }
    
    setupFileAssociations() {
        if (this.isElectron && this.electronAPI) {
            this.electronAPI.invoke('register-file-associations', {
                '.json': 'Embroidery Data File',
                '.csv': 'Embroidery CSV File'
            });
        }
    }
    
    showApp() {
        if (this.isElectron && this.electronAPI) {
            this.electronAPI.invoke('show-app');
        } else {
            window.focus();
        }
    }
    
    hideApp() {
        if (this.isElectron && this.electronAPI) {
            this.electronAPI.invoke('hide-app');
        } else {
            window.blur();
        }
    }
    
    quitApp() {
        if (this.isElectron && this.electronAPI) {
            this.electronAPI.invoke('quit-app');
        } else {
            window.close();
        }
    }
    
    setupWebNotifications() {
        // Web-based notification system
        this.notificationContainer = this.createNotificationContainer();
    }
    
    createNotificationContainer() {
        const container = document.createElement('div');
        container.id = 'notification-container';
        container.className = 'notification-container';
        document.body.appendChild(container);
        return container;
    }
    
    setupWebFileSystem() {
        // Web-based file system access
        this.fileInput = document.createElement('input');
        this.fileInput.type = 'file';
        this.fileInput.style.display = 'none';
        document.body.appendChild(this.fileInput);
    }
    
    setupWebSystemIntegration() {
        // Web-based system integration
        this.setupWebAutoStart();
        this.setupWebShortcuts();
    }
    
    setupWebAutoStart() {
        // Service worker removed to fix deployment issues
    }
    
    setupWebShortcuts() {
        // Web-based keyboard shortcuts
        document.addEventListener('keydown', (e) => {
            if (e.ctrlKey && e.shiftKey) {
                switch(e.key) {
                    case 'E':
                        e.preventDefault();
                        this.showApp();
                        break;
                    case 'B':
                        e.preventDefault();
                        dataManager.createBackup('manual');
                        break;
                    case 'Q':
                        e.preventDefault();
                        this.quitApp();
                        break;
                }
            }
        });
    }
    
    handleFileOpen(data) {
        if (data.type === 'json') {
            dataManager.importData(data.file);
        } else if (data.type === 'csv') {
            this.importCSV(data.file);
        }
    }
    
    handleAppClose() {
        // Save data before closing
        if (typeof saveData === 'function') {
            saveData();
        }
        
        // Create backup
        dataManager.createBackup('auto');
    }
    
    importCSV(file) {
        const reader = new FileReader();
        reader.onload = (e) => {
            const csv = e.target.result;
            const lines = csv.split('\n');
            const headers = lines[0].split(',');
            const data = lines.slice(1).map(line => {
                const values = line.split(',');
                const obj = {};
                headers.forEach((header, index) => {
                    obj[header.trim()] = values[index]?.trim() || '';
                });
                return obj;
            });
            
            // Process CSV data
            this.processImportedData(data);
        };
        reader.readAsText(file);
    }
    
    processImportedData(data) {
        // Process imported data based on type
        console.log('Processing imported data:', data);
        showNotification('Data imported successfully!', 'success');
    }
    
    getSystemInfo() {
        return {
            platform: navigator.platform,
            userAgent: navigator.userAgent,
            language: navigator.language,
            onLine: navigator.onLine,
            cookieEnabled: navigator.cookieEnabled,
            isElectron: this.isElectron,
            fileSystemAccess: this.fileSystemAccess,
            notificationPermission: this.notificationPermission
        };
    }
    
    checkForUpdates() {
        if (this.isElectron && this.electronAPI) {
            this.electronAPI.invoke('check-for-updates');
        } else {
            // Web-based update check
            this.checkWebUpdates();
        }
    }
    
    checkWebUpdates() {
        // Check for app updates
        fetch('/version.json')
            .then(response => response.json())
            .then(data => {
                const currentVersion = '1.0.132'; // Current app version
                if (data.version !== currentVersion) {
                    this.showNotification('Update Available', {
                        body: `Version ${data.version} is available. Current version: ${currentVersion}`,
                        requireInteraction: true,
                        onclick: () => window.open(data.downloadUrl, '_blank')
                    });
                }
            })
            .catch(error => {
                console.log('Update check failed:', error);
            });
    }
    
    setupWebNotifications() {
        // Enhanced web notification system
        this.notificationQueue = [];
        this.maxNotifications = 5;
    }
    
    showSystemNotification(title, body, icon) {
        this.showNotification(title, { body, icon });
    }
    
    scheduleNotification(title, body, delay) {
        setTimeout(() => {
            this.showNotification(title, { body });
        }, delay);
    }
    
    setupPeriodicNotifications() {
        // Schedule periodic notifications for important tasks
        setInterval(() => {
            this.checkPendingTasks();
        }, 60 * 60 * 1000); // Every hour
    }
    
    checkPendingTasks() {
        const pendingTasks = inventory.filter(item => 
            item.status === 'pending' && 
            new Date(item.dueDate) < new Date(Date.now() + 24 * 60 * 60 * 1000)
        );
        
        if (pendingTasks.length > 0) {
            this.showNotification('Pending Tasks', {
                body: `${pendingTasks.length} tasks are due soon`,
                requireInteraction: true
            });
        }
    }
}

// Initialize desktop manager
const desktopManager = new DesktopManager();

// Advanced Form Management & Validation System
class FormManager {
    constructor() {
        this.forms = new Map();
        this.templates = new Map();
        this.autoSaveInterval = null;
        this.validationRules = new Map();
        this.initializeFormManagement();
    }
    
    initializeFormManagement() {
        this.setupValidationRules();
        this.setupAutoSave();
        this.setupFormTemplates();
        this.setupSmartValidation();
    }
    
    setupValidationRules() {
        // Define validation rules for different field types
        this.validationRules.set('email', {
            pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
            message: 'Please enter a valid email address'
        });
        
        this.validationRules.set('phone', {
            pattern: /^[\+]?[1-9][\d]{0,15}$/,
            message: 'Please enter a valid phone number'
        });
        
        this.validationRules.set('price', {
            // Allow empty and in-progress typing (e.g. "25.") so live
            // validation does not lock the Save button while editing prices.
            pattern: /^\d*(\.\d{0,2})?$/,
            message: 'Please enter a valid price (e.g., 25.99)'
        });
        
        this.validationRules.set('date', {
            validator: (value) => {
                const date = new Date(value);
                return !isNaN(date.getTime()) && date > new Date('1900-01-01');
            },
            message: 'Please enter a valid date'
        });
        
        this.validationRules.set('required', {
            validator: (value) => value && value.trim().length > 0,
            message: 'This field is required'
        });
        
        this.validationRules.set('minLength', {
            validator: (value, min) => value && value.length >= min,
            message: (min) => `Must be at least ${min} characters long`
        });
        
        this.validationRules.set('maxLength', {
            validator: (value, max) => {
                if (typeof max !== 'number' || max < 0) {
                    console.warn('⚠️ Invalid maxLength parameter:', max, 'for value:', value);
                    return true; // Skip validation for invalid parameters
                }
                return !value || value.length <= max;
            },
            message: (max) => {
                if (typeof max !== 'number' || max < 0) {
                    console.error('❌ Invalid maxLength validation called with:', max);
                    return 'Invalid validation parameter';
                }
                return `Must be no more than ${max} characters long`;
            }
        });
    }
    
    setupAutoSave() {
        // Auto-save forms every 30 seconds
        this.autoSaveInterval = setInterval(() => {
            this.autoSaveAllForms();
        }, 30000);
    }
    
    setupFormTemplates() {
        // Define form templates for common use cases
        this.templates.set('inventory-item', {
            name: 'Inventory Item',
            fields: [
                { name: 'description', type: 'text', required: true, label: 'Item Description' },
                { name: 'category', type: 'select', required: true, label: 'Category', options: ['kits', 'hoops', 'fabric', 'thread', 'supplies'] },
                { name: 'quantity', type: 'number', required: true, label: 'Quantity', min: 0 },
                { name: 'status', type: 'select', required: true, label: 'Status', options: ['available', 'low-stock', 'out-of-stock'] },
                { name: 'location', type: 'text', label: 'Location' },
                { name: 'notes', type: 'textarea', label: 'Notes' }
            ]
        });
        
        this.templates.set('customer', {
            name: 'Customer',
            fields: [
                { name: 'name', type: 'text', required: true, label: 'Customer Name' },
                { name: 'email', type: 'email', required: true, label: 'Email Address' },
                { name: 'phone', type: 'tel', label: 'Phone Number' },
                { name: 'address', type: 'textarea', label: 'Address' },
                { name: 'notes', type: 'textarea', label: 'Notes' }
            ]
        });
        
        this.templates.set('sale', {
            name: 'Sale',
            fields: [
                { name: 'itemName', type: 'text', required: true, label: 'Item Name' },
                { name: 'customer', type: 'text', required: true, label: 'Customer' },
                { name: 'salePrice', type: 'number', required: true, label: 'Sale Price', min: 0, step: 0.01 },
                { name: 'dateSold', type: 'date', required: true, label: 'Date Sold' },
                { name: 'saleChannel', type: 'select', required: true, label: 'Sale Channel', options: ['individual', 'etsy', 'facebook', 'instagram', 'other'] },
                { name: 'notes', type: 'textarea', label: 'Notes' }
            ]
        });
    }
    
    setupSmartValidation() {
        // Set up real-time validation for all forms
        document.addEventListener('input', (e) => {
            if (e.target.matches('input, select, textarea')) {
                this.validateField(e.target);
            }
        });
        
        document.addEventListener('blur', (e) => {
            if (e.target.matches('input, select, textarea')) {
                this.validateField(e.target);
            }
        });
    }
    
    validateField(field) {
        const form = field.closest('form');
        if (!form) return;
        
        const formId = form.id;
        if (!formId) return;
        
        const fieldName = field.name;
        const fieldValue = field.value;
        const fieldType = field.type;
        
        // Empty optional fields (due date, invoiced date, price) must not
        // count as errors — that previously disabled Update on every tab.
        if ((fieldValue === '' || fieldValue == null) && !field.required) {
            this.updateFieldValidation(field, []);
            this.updateFormValidation(form);
            return true;
        }
        
        // Get validation rules for this field
        const rules = this.getFieldValidationRules(field);
        const errors = [];
        
        // Apply validation rules
        rules.forEach(rule => {
            if (!this.validateRule(fieldValue, rule)) {
                errors.push(rule.message);
            }
        });
        
        // Update field validation state
        this.updateFieldValidation(field, errors);
        
        // Update form validation state
        this.updateFormValidation(form);
        
        return errors.length === 0;
    }
    
    getFieldValidationRules(field) {
        const rules = [];
        const fieldType = field.type;
        const fieldName = field.name;
        
        // Required field validation
        if (field.required) {
            rules.push(this.validationRules.get('required'));
        }
        
        // Type-specific validation
        if (fieldType === 'email') {
            rules.push(this.validationRules.get('email'));
        } else if (fieldType === 'tel') {
            rules.push(this.validationRules.get('phone'));
        } else if (fieldType === 'number') {
            const nameOrId = `${fieldName || ''} ${field.id || ''}`;
            if (/price|Price/.test(nameOrId) && !/Total/i.test(nameOrId)) {
                rules.push(this.validationRules.get('price'));
            }
        } else if (fieldType === 'date') {
            rules.push(this.validationRules.get('date'));
        }
        
        // Length validation
        if (field.minLength && field.minLength > 0) {
            rules.push({
                validator: (value) => this.validationRules.get('minLength').validator(value, field.minLength),
                message: this.validationRules.get('minLength').message(field.minLength)
            });
        }
        
        if (field.maxLength && field.maxLength > 0) {
            rules.push({
                validator: (value) => this.validationRules.get('maxLength').validator(value, field.maxLength),
                message: this.validationRules.get('maxLength').message(field.maxLength)
            });
        }
        
        return rules;
    }
    
    validateRule(value, rule) {
        if (rule.pattern) {
            return rule.pattern.test(value);
        } else if (rule.validator) {
            return rule.validator(value);
        }
        return true;
    }
    
    updateFieldValidation(field, errors) {
        const fieldContainer = field.closest('.form-group') || field.parentElement;
        const errorContainer = fieldContainer.querySelector('.field-error');
        
        // Remove existing error styling
        field.classList.remove('error');
        if (errorContainer) {
            errorContainer.remove();
        }
        
        // Add error styling and message
        if (errors.length > 0) {
            field.classList.add('error');
            
            const errorDiv = document.createElement('div');
            errorDiv.className = 'field-error';
            errorDiv.textContent = errors[0]; // Show first error
            fieldContainer.appendChild(errorDiv);
        }
    }
    
    updateFormValidation(form) {
        const formId = form.id;
        const fields = form.querySelectorAll('input, select, textarea');
        const hasErrors = Array.from(fields).some(field => field.classList.contains('error'));
        
        // Update form validation state
        form.classList.toggle('has-errors', hasErrors);
        
        // Keep Update clickable. Optional date/price live-validation used to
        // disable submit with no message, which blocked price edits on every tab.
        const submitButton = form.querySelector('button[type="submit"]');
        if (submitButton) {
            submitButton.disabled = false;
        }
    }
    
    autoSaveAllForms() {
        this.forms.forEach((formData, formId) => {
            if (formData.autoSave) {
                this.autoSaveForm(formId);
            }
        });
    }
    
    autoSaveForm(formId) {
        const form = document.getElementById(formId);
        if (!form) return;
        
        const formData = this.serializeForm(form);
        const autoSaveKey = `autosave_${formId}`;
        
        // Only save if form has been modified
        const lastSaved = localStorage.getItem(`${autoSaveKey}_timestamp`);
        const formModified = form.dataset.modified === 'true';
        
        if (formModified && formData) {
            localStorage.setItem(autoSaveKey, JSON.stringify(formData));
            localStorage.setItem(`${autoSaveKey}_timestamp`, Date.now().toString());
            
            // Show auto-save indicator
            this.showAutoSaveIndicator(form);
        }
    }
    
    serializeForm(form) {
        const formData = {};
        const fields = form.querySelectorAll('input, select, textarea');
        
        fields.forEach(field => {
            if (field.name) {
                if (field.type === 'checkbox') {
                    formData[field.name] = field.checked;
                } else if (field.type === 'radio') {
                    if (field.checked) {
                        formData[field.name] = field.value;
                    }
                } else {
                    formData[field.name] = field.value;
                }
            }
        });
        
        return formData;
    }
    
    showAutoSaveIndicator(form) {
        const indicator = form.querySelector('.auto-save-indicator');
        if (indicator) {
            indicator.textContent = 'Auto-saved';
            indicator.classList.add('show');
            
            setTimeout(() => {
                indicator.classList.remove('show');
            }, 2000);
        }
    }
    
    restoreForm(formId) {
        const autoSaveKey = `autosave_${formId}`;
        const savedData = localStorage.getItem(autoSaveKey);
        
        if (savedData) {
            try {
                const formData = JSON.parse(savedData);
                this.populateForm(formId, formData);
                
                // Show restore notification
                this.showRestoreNotification(formId);
            } catch (error) {
                console.error('Failed to restore form data:', error);
            }
        }
    }
    
    populateForm(formId, formData) {
        const form = document.getElementById(formId);
        if (!form) return;
        
        Object.entries(formData).forEach(([name, value]) => {
            const field = form.querySelector(`[name="${name}"]`);
            if (field) {
                if (field.type === 'checkbox') {
                    field.checked = value;
                } else if (field.type === 'radio') {
                    if (field.value === value) {
                        field.checked = true;
                    }
                } else {
                    field.value = value;
                }
            }
        });
        
        // Mark form as restored
        form.dataset.restored = 'true';
    }
    
    showRestoreNotification(formId) {
        const form = document.getElementById(formId);
        if (!form) return;
        
        const notification = document.createElement('div');
        notification.className = 'restore-notification';
        notification.innerHTML = `
            <div class="restore-content">
                <i class="fas fa-undo"></i>
                <span>Form data restored from auto-save</span>
                <button onclick="this.parentElement.parentElement.remove()">×</button>
            </div>
        `;
        
        form.appendChild(notification);
        
        setTimeout(() => {
            if (notification.parentElement) {
                notification.remove();
            }
        }, 5000);
    }
    
    createFormFromTemplate(templateName, containerId) {
        const template = this.templates.get(templateName);
        if (!template) {
            console.error(`Template ${templateName} not found`);
            return;
        }
        
        const container = document.getElementById(containerId);
        if (!container) {
            console.error(`Container ${containerId} not found`);
            return;
        }
        
        const form = document.createElement('form');
        form.id = `${templateName}_form`;
        form.className = 'template-form';
        
        // Add form fields
        template.fields.forEach(field => {
            const fieldElement = this.createFormField(field);
            form.appendChild(fieldElement);
        });
        
        // Add form actions
        const actionsDiv = document.createElement('div');
        actionsDiv.className = 'form-actions';
        actionsDiv.innerHTML = `
            <button type="submit" class="btn btn-primary">Save</button>
            <button type="button" class="btn btn-secondary" onclick="formManager.clearForm('${form.id}')">Clear</button>
            <button type="button" class="btn btn-outline" onclick="formManager.saveAsTemplate('${form.id}')">Save as Template</button>
        `;
        form.appendChild(actionsDiv);
        
        // Add auto-save indicator
        const autoSaveIndicator = document.createElement('div');
        autoSaveIndicator.className = 'auto-save-indicator';
        autoSaveIndicator.textContent = 'Auto-save enabled';
        form.appendChild(autoSaveIndicator);
        
        container.appendChild(form);
        
        // Register form for auto-save
        this.forms.set(form.id, {
            autoSave: true,
            template: templateName
        });
        
        // Set up form event listeners
        this.setupFormEventListeners(form);
        
        return form;
    }
    
    createFormField(fieldConfig) {
        const fieldGroup = document.createElement('div');
        fieldGroup.className = 'form-group';
        
        const label = document.createElement('label');
        label.textContent = fieldConfig.label;
        if (fieldConfig.required) {
            label.innerHTML += ' <span class="required">*</span>';
        }
        fieldGroup.appendChild(label);
        
        let field;
        
        switch (fieldConfig.type) {
            case 'text':
            case 'email':
            case 'tel':
            case 'number':
            case 'date':
                field = document.createElement('input');
                field.type = fieldConfig.type;
                break;
            case 'textarea':
                field = document.createElement('textarea');
                break;
            case 'select':
                field = document.createElement('select');
                if (fieldConfig.options) {
                    fieldConfig.options.forEach(option => {
                        const optionElement = document.createElement('option');
                        optionElement.value = option;
                        optionElement.textContent = option;
                        field.appendChild(optionElement);
                    });
                }
                break;
            default:
                field = document.createElement('input');
                field.type = 'text';
        }
        
        field.name = fieldConfig.name;
        field.required = fieldConfig.required || false;
        
        if (fieldConfig.min !== undefined) field.min = fieldConfig.min;
        if (fieldConfig.max !== undefined) field.max = fieldConfig.max;
        if (fieldConfig.step !== undefined) field.step = fieldConfig.step;
        if (fieldConfig.placeholder) field.placeholder = fieldConfig.placeholder;
        
        fieldGroup.appendChild(field);
        
        return fieldGroup;
    }
    
    setupFormEventListeners(form) {
        // Mark form as modified on input
        form.addEventListener('input', () => {
            form.dataset.modified = 'true';
        });
        
        // Handle form submission
        form.addEventListener('submit', (e) => {
            e.preventDefault();
            this.handleFormSubmission(form);
        });
        
        // Handle form reset
        form.addEventListener('reset', () => {
            form.dataset.modified = 'false';
        });
    }
    
    handleFormSubmission(form) {
        const formData = this.serializeForm(form);
        const formId = form.id;
        
        // Validate form
        if (!this.validateForm(form)) {
            return false;
        }
        
        // Process form data
        this.processFormData(formId, formData);
        
        // Clear auto-save data
        this.clearAutoSaveData(formId);
        
        // Mark form as not modified
        form.dataset.modified = 'false';
        
        return true;
    }
    
    validateForm(form) {
        const fields = form.querySelectorAll('input, select, textarea');
        let isValid = true;
        
        fields.forEach(field => {
            if (!this.validateField(field)) {
                isValid = false;
            }
        });
        
        return isValid;
    }
    
    async processFormData(formId, formData) {
        // Process form data based on form type
        const formInfo = this.forms.get(formId);
        if (!formInfo) return;
        
        switch (formInfo.template) {
            case 'inventory-item':
                await this.processInventoryItem(formData);
                break;
            case 'customer':
                this.processCustomer(formData);
                break;
            case 'sale':
                this.processSale(formData);
                break;
            default:
                console.log('Processing form data:', formData);
        }
    }
    
    async processInventoryItem(formData) {
        const item = {
            id: Date.now(),
            description: formData.description,
            category: formData.category,
            quantity: parseInt(formData.quantity) || 0,
            status: formData.status,
            location: formData.location || '',
            notes: formData.notes || '',
            dateAdded: new Date().toISOString()
        };
        
        inventory.push(item);
        await saveData();
        loadInventoryTable();
        
        showNotification('Inventory item added successfully!', 'success');
    }
    
    processCustomer(formData) {
        const customer = {
            id: Date.now(),
            name: formData.name,
            email: formData.email,
            phone: formData.phone || '',
            address: formData.address || '',
            notes: formData.notes || '',
            dateAdded: new Date().toISOString()
        };
        
        customers.push(customer);
        saveData();
        loadCustomersTable();
        
        showNotification('Customer added successfully!', 'success');
    }
    
    processSale(formData) {
        const sale = {
            id: Date.now(),
            itemName: formData.itemName,
            customer: formData.customer,
            salePrice: parseFloat(formData.salePrice) || 0,
            dateSold: formData.dateSold,
            saleChannel: formData.saleChannel,
            notes: formData.notes || '',
            dateAdded: new Date().toISOString()
        };
        
        sales.push(sale);
        saveData();
        loadSalesTable();
        
        showNotification('Sale recorded successfully!', 'success');
    }
    
    clearForm(formId) {
        const form = document.getElementById(formId);
        if (!form) return;
        
        form.reset();
        form.dataset.modified = 'false';
        
        // Clear validation errors
        const errorFields = form.querySelectorAll('.error');
        errorFields.forEach(field => {
            field.classList.remove('error');
            const errorContainer = field.parentElement.querySelector('.field-error');
            if (errorContainer) {
                errorContainer.remove();
            }
        });
    }
    
    saveAsTemplate(formId) {
        const form = document.getElementById(formId);
        if (!form) return;
        
        const templateName = prompt('Enter template name:');
        if (!templateName) return;
        
        const fields = Array.from(form.querySelectorAll('input, select, textarea')).map(field => ({
            name: field.name,
            type: field.type,
            required: field.required,
            label: field.previousElementSibling?.textContent?.replace('*', '').trim() || field.name,
            placeholder: field.placeholder || ''
        }));
        
        this.templates.set(templateName, {
            name: templateName,
            fields: fields
        });
        
        // Save templates to localStorage
        localStorage.setItem('form_templates', JSON.stringify(Array.from(this.templates.entries())));
        
        showNotification('Template saved successfully!', 'success');
    }
    
    clearAutoSaveData(formId) {
        const autoSaveKey = `autosave_${formId}`;
        localStorage.removeItem(autoSaveKey);
        localStorage.removeItem(`${autoSaveKey}_timestamp`);
    }
    
    loadTemplates() {
        const savedTemplates = localStorage.getItem('form_templates');
        if (savedTemplates) {
            try {
                const templates = JSON.parse(savedTemplates);
                this.templates = new Map(templates);
            } catch (error) {
                console.error('Failed to load templates:', error);
            }
        }
    }
    
    saveTemplates() {
        localStorage.setItem('form_templates', JSON.stringify(Array.from(this.templates.entries())));
    }
    
    getFormTemplates() {
        return Array.from(this.templates.entries()).map(([name, template]) => ({
            name,
            ...template
        }));
    }
    
    createFormBuilder() {
        // Create a form builder interface
        const builder = document.createElement('div');
        builder.className = 'form-builder';
        builder.innerHTML = `
            <div class="form-builder-header">
                <h3>Form Builder</h3>
                <button class="btn btn-primary" onclick="formManager.saveFormBuilder()">Save Form</button>
            </div>
            <div class="form-builder-content">
                <div class="form-preview" id="formPreview"></div>
                <div class="form-fields">
                    <h4>Add Field</h4>
                    <div class="field-types">
                        <button class="btn btn-outline" onclick="formManager.addField('text')">Text</button>
                        <button class="btn btn-outline" onclick="formManager.addField('email')">Email</button>
                        <button class="btn btn-outline" onclick="formManager.addField('tel')">Phone</button>
                        <button class="btn btn-outline" onclick="formManager.addField('number')">Number</button>
                        <button class="btn btn-outline" onclick="formManager.addField('date')">Date</button>
                        <button class="btn btn-outline" onclick="formManager.addField('textarea')">Textarea</button>
                        <button class="btn btn-outline" onclick="formManager.addField('select')">Select</button>
                    </div>
                </div>
            </div>
        `;
        
        return builder;
    }
    
    addField(type) {
        const preview = document.getElementById('formPreview');
        if (!preview) return;
        
        const fieldConfig = {
            name: `field_${Date.now()}`,
            type: type,
            label: `New ${type} field`,
            required: false
        };
        
        const fieldElement = this.createFormField(fieldConfig);
        preview.appendChild(fieldElement);
    }
    
    saveFormBuilder() {
        const preview = document.getElementById('formPreview');
        if (!preview) return;
        
        const fields = Array.from(preview.querySelectorAll('.form-group')).map(group => {
            const field = group.querySelector('input, select, textarea');
            const label = group.querySelector('label');
            
            return {
                name: field.name,
                type: field.type,
                required: field.required,
                label: label.textContent.replace('*', '').trim()
            };
        });
        
        const templateName = prompt('Enter template name:');
        if (!templateName) return;
        
        this.templates.set(templateName, {
            name: templateName,
            fields: fields
        });
        
        this.saveTemplates();
        showNotification('Form template saved!', 'success');
    }
}

// Initialize form manager
const formManager = new FormManager();

// Global functions for HTML onclick handlers
function debouncedFilterItems() {
    searchManager.debouncedFilterItems();
}

function openAdvancedSearch(tab) {
    searchManager.openAdvancedSearch(tab);
}

function saveCurrentSearch(tab) {
    searchManager.saveCurrentSearch(tab);
}

function loadSavedSearches(tab) {
    searchManager.loadSavedSearches(tab);
}

function clearAllFilters(tab) {
    searchManager.clearAllFilters(tab);
}

function clearAdvancedSearch() {
    document.getElementById('advancedSearchForm').reset();
}

function saveAdvancedSearch() {
    searchManager.saveCurrentSearch(searchManager.currentTab);
}

// Error handling utilities
function logError(context, error, additionalInfo = {}) {
    console.error(`❌ ${context}:`, {
        message: error.message,
        stack: error.stack,
        ...additionalInfo
    });
}

// Check if running on localhost or local network
function isLocalhost() {
    const hostname = window.location.hostname;
    return hostname === 'localhost' || 
           hostname === '127.0.0.1' || 
           hostname === '' ||
           hostname.startsWith('192.168.') ||
           hostname.startsWith('10.') ||
           hostname.startsWith('172.');
}

function showChangePasswordModal() {
    const modal = document.getElementById('changePasswordModal');
    const passwordField = document.getElementById('currentPassword');
    
    if (modal) {
        modal.style.display = 'block';
    }
    if (passwordField) {
        passwordField.focus();
    }
}

function hideChangePasswordModal() {
    const modal = document.getElementById('changePasswordModal');
    const form = document.getElementById('changePasswordForm');
    const errorDiv = document.getElementById('changePasswordError');
    const successDiv = document.getElementById('changePasswordSuccess');
    
    if (modal) modal.style.display = 'none';
    if (form) form.reset();
    if (errorDiv) errorDiv.style.display = 'none';
    if (successDiv) successDiv.style.display = 'none';
}

async function handleChangePassword(event) {
    event.preventDefault();
    const currentPassword = document.getElementById('currentPassword').value;
    const newPassword = document.getElementById('newPassword').value;
    const confirmPassword = document.getElementById('confirmPassword').value;
    
    document.getElementById('changePasswordError').style.display = 'none';
    document.getElementById('changePasswordSuccess').style.display = 'none';
    
    if (newPassword.length < 4) {
        const errorText = document.getElementById('changePasswordErrorText');
        const errorDiv = document.getElementById('changePasswordError');
        if (errorText) errorText.textContent = 'New password must be at least 4 characters long.';
        if (errorDiv) errorDiv.style.display = 'block';
        return;
    }
    
    if (newPassword !== confirmPassword) {
        const errorText = document.getElementById('changePasswordErrorText');
        const errorDiv = document.getElementById('changePasswordError');
        if (errorText) errorText.textContent = 'New passwords do not match.';
        if (errorDiv) errorDiv.style.display = 'block';
        return;
    }

    try {
        const response = await fetch('/api/change-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ currentPassword, newPassword })
        });
        const data = await response.json();
        if (response.ok && data.success) {
            document.getElementById('changePasswordSuccess').style.display = 'block';
            setTimeout(() => hideChangePasswordModal(), 2000);
        } else {
            const errorText = document.getElementById('changePasswordErrorText');
            const errorDiv = document.getElementById('changePasswordError');
            if (errorText) errorText.textContent = data.message || 'Failed to change password';
            if (errorDiv) errorDiv.style.display = 'block';
        }
    } catch (error) {
        const errorText = document.getElementById('changePasswordErrorText');
        const errorDiv = document.getElementById('changePasswordError');
        if (errorText) errorText.textContent = 'Failed to change password. Please try again.';
        if (errorDiv) errorDiv.style.display = 'block';
    }
}

// Invoice Generation Functions
async function generateInvoice() {
    if (!await requireAuthentication('generate an invoice')) {
        sessionStorage.setItem('requestedTab', 'sales');
        return;
    }
    
    // Set today's date
    document.getElementById('invoiceDate').value = new Date().toISOString().split('T')[0];
    
    // Load customers
    loadCustomersForInvoice();
    
    // Clear sales selection initially
    document.getElementById('salesSelection').innerHTML = '<p>Please select a customer first to see their sales.</p>';
    
    // Add event listener to customer dropdown
    const customerSelect = document.getElementById('invoiceCustomer');
    customerSelect.onchange = function() {
        loadSalesForInvoice();
    };
    
    // Show modal
    document.getElementById('invoiceModal').style.display = 'block';
}


function loadCustomersForInvoice() {
    const select = document.getElementById('invoiceCustomer');
    select.innerHTML = '<option value="">Select Customer</option>';
    
    customers.forEach(customer => {
        const option = document.createElement('option');
        option.value = customer.name;
        option.textContent = customer.name;
        select.appendChild(option);
    });
}

function loadSalesForInvoice() {
    const container = document.getElementById('salesSelection');
    const customerSelect = document.getElementById('invoiceCustomer');
    container.innerHTML = '';
    
    if (sales.length === 0) {
        container.innerHTML = '<p>No sales found. Please add some sales first.</p>';
        return;
    }
    
    // Get selected customer
    const selectedCustomer = customerSelect.value;
    
    if (!selectedCustomer) {
        container.innerHTML = '<p>Please select a customer first to see their sales.</p>';
        return;
    }
    
    // Filter sales by selected customer and only show individual sales (exclude shop sales)
    const customerSales = sales.filter(sale => 
        sale.customer === selectedCustomer && 
        sale.saleChannel !== 'shop'
    );
    
    if (customerSales.length === 0) {
        container.innerHTML = `<p>No individual sales found for customer "${SecurityManager.escapeHtml(selectedCustomer)}". Shop sales are not included in invoices.</p>`;
        return;
    }
    
    // Show individual sales for the selected customer (exclude shop sales)
    customerSales.forEach((sale, index) => {
        // Find the original index in the sales array for proper mapping
        const originalIndex = sales.findIndex(s => s === sale);
        const saleDiv = document.createElement('div');
        saleDiv.className = 'sale-item';
        saleDiv.innerHTML = `
            <label class="sale-checkbox">
                <input type="checkbox" name="selectedSales" value="${originalIndex}" checked>
                <span class="sale-info">
                    <strong>${SecurityManager.escapeHtml(sale.itemName)}</strong> - $${sale.salePrice} - ${sale.dateSold}
                </span>
            </label>
        `;
        container.appendChild(saleDiv);
    });
}

async function handleInvoiceGeneration(event) {
    event.preventDefault();

    if (!await requireAuthentication('generate an invoice')) {
        return;
    }
    
    const customer = document.getElementById('invoiceCustomer').value;
    const date = document.getElementById('invoiceDate').value;
    const notes = document.getElementById('invoiceNotes').value;
    
    // Get selected sales
    const selectedSales = Array.from(document.querySelectorAll('input[name="selectedSales"]:checked'))
        .map(checkbox => {
            const index = parseInt(checkbox.value);
            return !isNaN(index) && index >= 0 && index < sales.length ? sales[index] : null;
        })
        .filter(sale => sale !== null);
    
    if (selectedSales.length === 0) {
        alert('Please select at least one sale to include in the invoice.');
        return;
    }
    
    // Validate that all selected sales belong to the same customer and are individual sales
    const invalidSales = selectedSales.filter(sale => sale.customer !== customer);
    if (invalidSales.length > 0) {
        alert('Error: Some selected sales do not belong to the selected customer. Please refresh the page and try again.');
        return;
    }
    
    // Validate that no shop sales are included (double-check)
    const shopSales = selectedSales.filter(sale => sale.saleChannel === 'shop');
    if (shopSales.length > 0) {
        alert('Error: Shop sales cannot be included in invoices. Please select only individual customer sales.');
        return;
    }
    
    // Calculate total
    const total = selectedSales.reduce((sum, sale) => sum + parseFloat(sale.salePrice || 0), 0);
    
    // Generate invoice
    const invoice = {
        id: generateInvoiceId(),
        customer: customer,
        date: date,
        notes: notes,
        sales: selectedSales,
        total: total,
        status: 'pending',
        createdAt: new Date().toISOString()
    };
    
    const stored = buildInvoiceRecordFromSales({
        id: invoice.id,
        customer,
        date,
        notes,
        sales: selectedSales,
        total,
        status: 'pending'
    });
    addInvoiceToHistory(stored).then((synced) => {
        if (!synced) {
            showNotification('Invoice shown — log in to save it to the cloud', 'warning');
        }
    });
    
    // Close modal
    closeModal('invoiceModal');
    
    // Show preview
    showInvoicePreview(invoiceForPreview(stored));
}

function generateInvoiceId() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const random = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
    return `INV-${year}${month}${day}-${random}`;
}

function showInvoicePreview(invoice) {
    const content = document.getElementById('invoiceContent');
    const preview = invoiceForPreview(invoice);
    
    content.innerHTML = '';
    content.innerHTML = generateInvoiceHTML(preview);
    
    currentInvoiceData = {
        businessName: "CyndyP Stitchcraft",
        businessEmail: "cyndypstitchcraft@gmail.com",
        invoiceTitle: "INVOICE",
        id: preview.id,
        date: preview.date,
        customer: preview.customer,
        sales: preview.sales,
        total: preview.total
    };
    
    document.getElementById('invoicePreviewModal').style.display = 'block';
}

function generateInvoiceHTML(invoice) {
    const businessName = "CyndyP Stitchcraft";
    const businessEmail = "cyndypstitchcraft@gmail.com";
    
    // Keep every selected line item. Identical descriptions (e.g. 3 separate
    // bookmark cards) are intentional — do not de-dupe by name/date/price.
    console.log('Invoice sales items:', invoice.sales?.length, invoice.sales);
    
    // Get customer details
    const customer = customers.find(c => c.name === invoice.customer);
    const customerInfo = customer ? `
        <p><strong>${SecurityManager.escapeHtml(customer.name)}</strong></p>
        ${customer.location ? `<p>${SecurityManager.escapeHtml(customer.location)}</p>` : ''}
        ${customer.contact ? `<p>${SecurityManager.escapeHtml(customer.contact)}</p>` : ''}
    ` : `<p><strong>${SecurityManager.escapeHtml(invoice.customer)}</strong></p>`;
    
    return `
        <div class="invoice-document">
            <div class="invoice-header-section">
                <div class="business-info">
                    <div class="business-logo">
                        ${brandLogoImgTag('invoice-logo', businessName + ' Logo')}
                    </div>
                    <h1>${businessName}</h1>
                    <p>Email: ${businessEmail}</p>
                </div>
                <div class="invoice-info">
                    <h2>INVOICE</h2>
                    <p><strong>Invoice #:</strong> ${invoice.id}</p>
                    <p><strong>Date:</strong> ${invoice.date}</p>
                </div>
            </div>
            
            <div class="invoice-items">
                <table class="invoice-table">
                    <thead>
                        <tr>
                            <th>Item</th>
                            <th>Date Invoiced</th>
                            <th>Price</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${invoice.sales.map(sale => `
                            <tr>
                                <td>${SecurityManager.escapeHtml(sale.itemName)}</td>
                                <td>${sale.dateSold}</td>
                                <td>$${sale.salePrice}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                    <tfoot>
                        <tr class="total-row">
                            <td colspan="2"><strong>Total:</strong></td>
                            <td><strong>$${invoice.total.toFixed(2)}</strong></td>
                        </tr>
                    </tfoot>
                </table>
            </div>
            
            <div class="invoice-signatures">
                <div class="signature-section">
                    <div class="signature-line">
                        <div class="signature-label">Artist Signature:</div>
                        <div class="signature-space"></div>
                        <div class="signature-date">Date: _______________</div>
                    </div>
                </div>
                <div class="signature-section">
                    <div class="signature-line">
                        <div class="signature-label">Shop Signature:</div>
                        <div class="signature-space"></div>
                        <div class="signature-date">Date: _______________</div>
                    </div>
                </div>
            </div>
            
            <div class="invoice-footer">
                <p>Thank you for your business!</p>
            </div>
        </div>
    `;
}

async function printInvoice() {
    if (!await requireAuthentication('print an invoice')) {
        return;
    }
    try {
        // Use the stored invoice data instead of extracting from modal
        if (!currentInvoiceData) {
            showNotification('No invoice data available for printing', 'error');
            return;
        }
        
        const invoiceData = currentInvoiceData;
        
        const printWindow = window.open('', '_blank');
        if (!printWindow) {
            showNotification('Please allow popups to print invoices', 'error');
            return;
        }
        
        // Generate clean invoice HTML for printing
        const cleanInvoiceHTML = generateCleanInvoiceHTML(invoiceData);
        
        // Use SecurityManager helper for safe document writing
        const invoicePrintHTML = `
            <!DOCTYPE html>
            <html>
                <head>
                    <title>Invoice</title>
                    <meta charset="UTF-8">
                    <style>
                        body { 
                            font-family: Arial, sans-serif; 
                            margin: 0; 
                            padding: 20px; 
                            background: white;
                            color: black;
                        }
                        .invoice-document { 
                            max-width: 800px; 
                            margin: 0 auto; 
                        }
                        .invoice-header-section { 
                            display: flex; 
                            justify-content: space-between; 
                            margin-bottom: 30px; 
                            border-bottom: 2px solid #000;
                            padding-bottom: 15px;
                        }
                        .business-info h1 { 
                            color: #000; 
                            margin-bottom: 10px; 
                            font-size: 24px;
                        }
                        .business-logo { 
                            text-align: center; 
                            margin-bottom: 15px; 
                        }
                        .invoice-logo { 
                            max-width: 120px; 
                            max-height: 60px; 
                            object-fit: contain; 
                        }
                        .invoice-info h2 { 
                            color: #000; 
                            margin-bottom: 10px; 
                            font-size: 20px;
                        }
                        .invoice-table { 
                            width: 100%; 
                            border-collapse: collapse; 
                            margin: 20px 0; 
                        }
                        .invoice-table th, .invoice-table td { 
                            border: 1px solid #000; 
                            padding: 8px; 
                            text-align: left; 
                        }
                        .invoice-table th { 
                            background-color: #f5f5f5; 
                            font-weight: bold;
                        }
                        .total-row { 
                            background-color: #f9f9f9; 
                            font-weight: bold; 
                            font-size: 16px;
                        }
                        .invoice-signatures { 
                            margin-top: 40px; 
                            display: block; 
                        }
                        .signature-section { 
                            margin-bottom: 25px; 
                            display: block; 
                        }
                        .signature-line { 
                            display: flex; 
                            align-items: flex-end; 
                            width: 100%; 
                            margin-bottom: 15px; 
                            gap: 15px; 
                            flex-direction: row; 
                        }
                        .signature-label { 
                            font-weight: bold; 
                            white-space: nowrap; 
                            min-width: 120px; 
                        }
                        .signature-space { 
                            flex: 1; 
                            height: 30px; 
                            border-bottom: 1px solid #000; 
                            margin: 0 10px; 
                        }
                        .signature-date { 
                            font-size: 0.9em; 
                            white-space: nowrap; 
                            min-width: 80px; 
                            text-align: right; 
                        }
                        .invoice-footer {
                            margin-top: 30px;
                            text-align: center;
                            font-style: italic;
                        }
                        @media print { 
                            body { margin: 0; padding: 15px; }
                            .invoice-document { max-width: none; }
                        }
                    </style>
                </head>
                <body>
                    ${cleanInvoiceHTML}
                </body>
            </html>
        `;
        
        SecurityManager.writeToWindow(printWindow, invoicePrintHTML);
        
        // Wait for content to load before printing
        setTimeout(() => {
            printWindow.print();
        }, 500);
        
    } catch (error) {
        console.error('Print error:', error);
        showNotification('Print failed: ' + error.message, 'error');
    }
}

// Extract invoice data from the modal content
function extractInvoiceDataFromModal() {
    try {
        const invoiceContent = document.getElementById('invoiceContent');
        if (!invoiceContent) return null;
        
        // Extract business info
        const businessName = invoiceContent.querySelector('.business-info h1')?.textContent || 'CyndyP Stitchcraft';
        const businessEmail = invoiceContent.querySelector('.business-info p')?.textContent?.replace('Email: ', '') || 'cyndypstitchcraft@gmail.com';
        
        // Extract invoice info
        const invoiceTitle = invoiceContent.querySelector('.invoice-info h2')?.textContent || 'INVOICE';
        const invoiceId = invoiceContent.querySelector('.invoice-info p')?.textContent?.replace('Invoice #: ', '') || `INV-${Date.now()}`;
        const invoiceDate = invoiceContent.querySelectorAll('.invoice-info p')[1]?.textContent?.replace('Date: ', '') || new Date().toLocaleDateString();
        
        // Extract customer info
        const customerInfo = invoiceContent.querySelector('.customer-info h3')?.textContent || 
                           invoiceContent.querySelector('.customer-info p')?.textContent?.replace('<strong>', '').replace('</strong>', '') || 
                           'No Customer';
        
        // Extract table data
        const sales = [];
        const tableRows = invoiceContent.querySelectorAll('.invoice-table tbody tr');
        let total = 0;
        
        tableRows.forEach(row => {
            const cells = row.querySelectorAll('td');
            if (cells.length >= 3) {
                const itemName = cells[0].textContent.trim();
                const dateInvoiced = cells[1].textContent.trim();
                const price = parseFloat(cells[2].textContent.replace('$', ''));
                
                if (itemName && !isNaN(price)) {
                    sales.push({
                        itemName,
                        dateSold: dateInvoiced,
                        salePrice: price
                    });
                    total += price;
                }
            }
        });
        
        return {
            businessName,
            businessEmail,
            invoiceTitle,
            id: invoiceId,
            date: invoiceDate,
            customer: customerInfo,
            sales,
            total
        };
    } catch (error) {
        console.error('Error extracting invoice data:', error);
        return null;
    }
}

// Generate clean invoice HTML for printing
function generateCleanInvoiceHTML(invoiceData) {
    return `
        <div class="invoice-document">
            <div class="invoice-header-section">
                <div class="business-info">
                    <div class="business-logo">
                        ${brandLogoImgTag('invoice-logo', invoiceData.businessName + ' Logo')}
                    </div>
                    <h1>${invoiceData.businessName}</h1>
                    <p>Email: ${invoiceData.businessEmail}</p>
                </div>
                <div class="invoice-info">
                    <h2>${invoiceData.invoiceTitle}</h2>
                    <p><strong>Invoice #:</strong> ${invoiceData.id}</p>
                    <p><strong>Date:</strong> ${invoiceData.date}</p>
                </div>
            </div>
            
            <div class="invoice-items">
                <table class="invoice-table">
                    <thead>
                        <tr>
                            <th>Item</th>
                            <th>Date Invoiced</th>
                            <th>Price</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${invoiceData.sales.map(sale => `
                            <tr>
                                <td>${SecurityManager.escapeHtml(sale.itemName)}</td>
                                <td>${sale.dateSold}</td>
                                <td>$${sale.salePrice}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                    <tfoot>
                        <tr class="total-row">
                            <td colspan="2"><strong>Total:</strong></td>
                            <td><strong>$${invoiceData.total.toFixed(2)}</strong></td>
                        </tr>
                    </tfoot>
                </table>
            </div>
            
            <div class="invoice-signatures">
                <div class="signature-section">
                    <div class="signature-line">
                        <div class="signature-label">Artist Signature:</div>
                        <div class="signature-space"></div>
                        <div class="signature-date">Date: _______________</div>
                    </div>
                </div>
                <div class="signature-section">
                    <div class="signature-line">
                        <div class="signature-label">Shop Signature:</div>
                        <div class="signature-space"></div>
                        <div class="signature-date">Date: _______________</div>
                    </div>
                </div>
            </div>
            
            <div class="invoice-footer">
                <p>Thank you for your business!</p>
            </div>
        </div>
    `;
}


function cleanupInvalidInvoices() {
    let hasChanges = false;
    let removedCount = 0;
    
    // Filter out invoices that contain shop sales
    const validInvoices = invoices.filter(invoice => {
        const hasShopSales = invoice.sales && invoice.sales.some(sale => sale.saleChannel === 'shop');
        if (hasShopSales) {
            hasChanges = true;
            removedCount++;
            console.log(`Removing invoice ${invoice.id} - contains shop sales`);
            return false;
        }
        return true;
    });
    
    if (hasChanges) {
        invoices.length = 0; // Clear the array
        invoices.push(...validInvoices); // Add back only valid invoices
        persistInvoices();
        console.log(`Cleaned up ${removedCount} invalid invoices`);
        showNotification(`Cleaned up ${removedCount} invalid invoices containing shop sales`, 'success');
    } else {
        showNotification('No invalid invoices found', 'info');
    }
}

function loadInvoicesTable() {
    const tbody = document.getElementById('invoicesTableBody');
    if (!tbody) return;
    tbody.innerHTML = '';
    
    const list = getInvoicesForHistoryList();
    if (list.length === 0) {
        const emptyMsg = invoices.length === 0
            ? 'No saved invoices yet. Create one from Completed items or Sales — it will appear here.'
            : 'No invoices match your search.';
        tbody.innerHTML = `<tr><td colspan="6">${emptyMsg}</td></tr>`;
        return;
    }
    
    list.forEach(invoice => {
        const row = document.createElement('tr');
        const displayDate = invoice.dateDisplay || formatInvoiceDisplayDate(invoice.date);
        const total = parseFloat(invoice.total) || 0;
        const safeId = SecurityManager.escapeHtml(String(invoice.id));
        row.innerHTML = `
            <td title="${safeId}">${safeId}</td>
            <td>${SecurityManager.escapeHtml(invoice.customer || '')}</td>
            <td>${SecurityManager.escapeHtml(displayDate)}</td>
            <td>${SecurityManager.escapeHtml(invoiceSourceLabel(invoice.source))}</td>
            <td>$${total.toFixed(2)}</td>
            <td class="invoice-history-actions">
                <button type="button" class="btn btn-small btn-outline invoice-action-btn" data-invoice-action="view" data-invoice-id="${safeId}" title="View" aria-label="View invoice">
                    <i class="fas fa-eye"></i>
                </button>
                <button type="button" class="btn btn-small btn-primary invoice-action-btn" data-invoice-action="print" data-invoice-id="${safeId}" title="Print" aria-label="Print invoice">
                    <i class="fas fa-print"></i>
                </button>
                <button type="button" class="btn btn-small btn-danger invoice-action-btn" data-invoice-action="delete" data-invoice-id="${safeId}" title="Remove from history" aria-label="Remove invoice from history">
                    <i class="fas fa-trash"></i>
                </button>
            </td>
        `;
        tbody.appendChild(row);
    });
}

function initInvoicesTableActions() {
    const table = document.getElementById('invoicesTable');
    if (!table || table.dataset.invoiceActionsWired === '1') return;
    table.dataset.invoiceActionsWired = '1';

    table.addEventListener('click', async (event) => {
        const button = event.target.closest('[data-invoice-action]');
        if (!button) return;

        event.preventDefault();
        event.stopPropagation();

        const invoiceId = button.getAttribute('data-invoice-id');
        const action = button.getAttribute('data-invoice-action');
        if (!invoiceId || !action) return;

        if (action === 'view') {
            closeModal('invoicesListModal');
            viewInvoice(invoiceId);
        } else if (action === 'print') {
            closeModal('invoicesListModal');
            printInvoiceById(invoiceId);
        } else if (action === 'delete') {
            await deleteInvoiceFromHistory(invoiceId);
        }
    });
}

function viewInvoice(invoiceId) {
    const invoice = invoices.find(inv => inv.id === invoiceId);
    if (invoice) {
        allGeneratedInvoices = [];
        currentInvoiceIndex = 0;
        showInvoicePreview(invoiceForPreview(invoice));
    }
}

function printInvoiceById(invoiceId) {
    const invoice = invoices.find(inv => inv.id === invoiceId);
    if (invoice) {
        viewInvoice(invoiceId);
        setTimeout(() => printInvoice(), 150);
    }
}


function saveInvoicesToLocalStorage() {
    localStorage.setItem('embroideryInvoices', JSON.stringify(invoices));
}

function getInvoicesFromLocalStorage() {
    try {
        const stored = localStorage.getItem('embroideryInvoices');
        if (!stored) return [];
        const parsed = JSON.parse(stored);
        return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
        console.warn('Could not parse saved invoices:', e);
        return [];
    }
}

function mergeInvoiceLists(serverList, localList) {
    const byId = new Map();
    const add = (inv) => {
        if (!inv || !inv.id) return;
        const existing = byId.get(inv.id);
        if (!existing) {
            byId.set(inv.id, inv);
            return;
        }
        const existingTime = new Date(existing.createdAt || existing.date || 0).getTime();
        const newTime = new Date(inv.createdAt || inv.date || 0).getTime();
        byId.set(inv.id, newTime >= existingTime ? inv : existing);
    };
    (serverList || []).forEach(add);
    (localList || []).forEach(add);
    return Array.from(byId.values());
}

function loadInvoicesFromLocalStorage() {
    invoices = getInvoicesFromLocalStorage();
}

function formatInvoiceDisplayDate(dateValue) {
    if (!dateValue) return '';
    if (typeof dateValue === 'string' && !dateValue.includes('T')) {
        return dateValue;
    }
    const d = new Date(dateValue);
    return Number.isNaN(d.getTime()) ? String(dateValue) : d.toLocaleDateString();
}

function normalizeInvoiceLineItems(salesOrItems, fallbackDate) {
    if (!salesOrItems || !salesOrItems.length) return [];
    return salesOrItems.map((row) => {
        if (row.itemName != null || row.description != null) {
            const price = row.salePrice != null ? row.salePrice : row.total != null
                ? row.total
                : (row.quantity || 1) * (row.price || 0);
            return {
                itemName: row.itemName || row.description || row.name || 'Item',
                dateSold: row.dateSold || fallbackDate || formatInvoiceDisplayDate(new Date()),
                salePrice: parseFloat(price) || 0
            };
        }
        const qty = row.quantity || 1;
        const unit = row.price || 0;
        return {
            itemName: row.description || row.name || 'Item',
            dateSold: fallbackDate || formatInvoiceDisplayDate(new Date()),
            salePrice: row.total != null ? parseFloat(row.total) : qty * unit
        };
    });
}

function buildInvoiceRecordFromCompleted(invoice) {
    const displayDate = formatInvoiceDisplayDate(invoice.date);
    return {
        id: invoice.id,
        customer: invoice.customer,
        date: invoice.date || new Date().toISOString(),
        dateDisplay: displayDate,
        total: parseFloat(invoice.total) || 0,
        status: invoice.status || 'completed',
        source: 'completed',
        notes: invoice.notes || `Generated from ${(invoice.items || []).length} completed item(s)`,
        createdAt: invoice.createdAt || new Date().toISOString(),
        sales: normalizeInvoiceLineItems(invoice.items || [], displayDate)
    };
}

function buildInvoiceRecordFromSales({ id, customer, date, notes, sales: saleRows, total, status }) {
    const displayDate = formatInvoiceDisplayDate(date);
    return {
        id,
        customer,
        date: date || new Date().toISOString().split('T')[0],
        dateDisplay: displayDate,
        total: parseFloat(total) || 0,
        status: status || 'pending',
        source: 'sales',
        notes: notes || '',
        createdAt: new Date().toISOString(),
        sales: normalizeInvoiceLineItems(saleRows, displayDate)
    };
}

function invoiceForPreview(invoice) {
    const displayDate = invoice.dateDisplay || formatInvoiceDisplayDate(invoice.date);
    const lineItems = normalizeInvoiceLineItems(invoice.sales || invoice.items || [], displayDate);
    return {
        id: invoice.id,
        date: displayDate,
        customer: invoice.customer,
        sales: lineItems,
        total: parseFloat(invoice.total) || lineItems.reduce((sum, line) => sum + (parseFloat(line.salePrice) || 0), 0),
        notes: invoice.notes || '',
        status: invoice.status || 'completed'
    };
}

function addInvoiceToHistory(invoiceRecord) {
    if (!invoiceRecord || !invoiceRecord.id) return Promise.resolve(false);
    const existingIndex = invoices.findIndex((inv) => inv.id === invoiceRecord.id);
    if (existingIndex >= 0) {
        invoices[existingIndex] = invoiceRecord;
    } else {
        invoices.push(invoiceRecord);
    }
    return persistInvoices();
}

async function persistInvoices() {
    saveInvoicesToLocalStorage();
    try {
        const response = await fetch('/api/invoices', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json',
                'X-Base-Revision': String(window.StitchSync.getRevision()) },
            credentials: 'include',
            body: JSON.stringify(invoices)
        });
        if (!response.ok) {
            if (response.status === 409) window.StitchSync.reportConflict();
            const errText = await response.text().catch(() => response.statusText);
            if (response.status === 401 || response.status === 403) {
                showNotification('Invoice saved on this device only — log in to sync to the cloud', 'warning');
            } else {
                showNotification('Invoice saved locally but cloud sync failed', 'warning');
            }
            throw new Error(errText || response.statusText);
        }
        const result = await response.json();
        window.StitchSync.setRevision(result.meta);
        return true;
    } catch (error) {
        console.warn('Invoice cloud save failed (kept in browser storage):', error.message);
        return false;
    }
}

async function syncInvoicesAfterLogin() {
    const localInvoices = getInvoicesFromLocalStorage();
    const merged = mergeInvoiceLists(invoices, localInvoices);
    if (merged.length === 0) return;
    const beforeIds = new Set(invoices.map((inv) => inv.id));
    invoices = merged;
    saveInvoicesToLocalStorage();
    const needsCloudSync = merged.some((inv) => !beforeIds.has(inv.id)) || merged.length > beforeIds.size;
    if (needsCloudSync) {
        const synced = await persistInvoices();
        if (synced) {
            console.log('✅ Invoice history synced to cloud after login');
        }
    }
}

async function syncMergedInvoicesToCloud(serverInvoices, mergedInvoices) {
    if (!mergedInvoices.length) return;
    const serverIds = new Set((serverInvoices || []).map((inv) => inv.id));
    const hasLocalOnly = mergedInvoices.some((inv) => !serverIds.has(inv.id));
    if (!hasLocalOnly && mergedInvoices.length <= (serverInvoices || []).length) {
        return;
    }
    const status = await checkAuthStatus();
    if (!status.authenticated) return;
    await persistInvoices();
}

async function openInvoicesHistoryModal() {
    if (!await requireAuthentication('view past invoices')) {
        return;
    }
    const search = document.getElementById('invoiceHistorySearch');
    if (search) search.value = '';
    loadInvoicesTable();
    document.getElementById('invoicesListModal').style.display = 'block';
}

function filterInvoicesHistory() {
    loadInvoicesTable();
}

function getInvoicesForHistoryList() {
    const term = (document.getElementById('invoiceHistorySearch')?.value || '').trim().toLowerCase();
    const sorted = [...invoices].sort((a, b) => {
        const ta = new Date(a.createdAt || a.date || 0).getTime();
        const tb = new Date(b.createdAt || b.date || 0).getTime();
        return tb - ta;
    });
    if (!term) return sorted;
    return sorted.filter((inv) => {
        const haystack = [
            inv.id,
            inv.customer,
            inv.source,
            inv.notes,
            inv.dateDisplay,
            formatInvoiceDisplayDate(inv.date)
        ].filter(Boolean).join(' ').toLowerCase();
        return haystack.includes(term);
    });
}

function invoiceSourceLabel(source) {
    if (source === 'completed') return 'Completed';
    if (source === 'sales') return 'Sales';
    return 'Invoice';
}

async function deleteInvoiceFromHistory(invoiceId) {
    if (!await requireAuthentication('delete this invoice')) {
        return;
    }
    const inv = invoices.find((i) => i.id === invoiceId);
    if (!inv) return;
    const ok = confirm(`Remove invoice ${invoiceId} for ${inv.customer}? This cannot be undone.`);
    if (!ok) return;
    invoices = invoices.filter((i) => i.id !== invoiceId);
    await persistInvoices();
    loadInvoicesTable();
    showNotification('Invoice removed from history', 'success');
}

// Password visibility toggle function
function togglePassword(inputId) {
    const input = document.getElementById(inputId);
    const icon = document.getElementById(inputId + '-icon');
    
    if (input.type === 'password') {
        input.type = 'text';
        icon.classList.remove('fa-eye');
        icon.classList.add('fa-eye-slash');
    } else {
        input.type = 'password';
        icon.classList.remove('fa-eye-slash');
        icon.classList.add('fa-eye');
    }
}

// Helper functions to preserve expanded customer groups during edits
function getCurrentlyExpandedCustomerGroups() {
    const expandedCustomers = [];
    const customerHeaders = document.querySelectorAll('.customer-header');
    
    customerHeaders.forEach(header => {
        const customer = header.getAttribute('data-customer');
        const groupId = `customer-group-${customer.replace(/\s+/g, '-').toLowerCase()}`;
        const groupRow = document.getElementById(groupId);
        
        // Check if the group is expanded (display is not 'none')
        if (groupRow && groupRow.style.display !== 'none') {
            expandedCustomers.push(customer);
        }
    });
    
    return expandedCustomers;
}

function restoreExpandedCustomerGroups(expandedCustomers) {
    // Use setTimeout to ensure the DOM has been updated
    setTimeout(() => {
        expandedCustomers.forEach(customer => {
            const groupId = `customer-group-${customer.replace(/\s+/g, '-').toLowerCase()}`;
            const groupRow = document.getElementById(groupId);
            
            // If the group exists and is not expanded, expand it
            if (groupRow && groupRow.style.display === 'none') {
                // Find the corresponding header and toggle icon
                const customerHeader = document.querySelector(`[data-customer="${customer}"]`);
                if (customerHeader) {
                    const toggleIcon = customerHeader.querySelector('.customer-toggle');
                    if (toggleIcon) {
                        // Expand the group
                        groupRow.style.display = 'table-row';
                        toggleIcon.classList.remove('fa-chevron-right');
                        toggleIcon.classList.add('fa-chevron-down');
                    }
                }
            }
        });
    }, 50); // Increased timeout to ensure DOM is fully updated
}


let isAuthenticated = false;
let authEnabled = false;
let currentUsername = null;
let authLastConfirmedAt = 0;
const AUTH_CONFIRM_TTL_MS = 5 * 60 * 1000;

function isLocalDevelopmentHost() {
    const hostname = window.location.hostname;
    const port = window.location.port;
    return hostname === 'localhost' ||
        hostname === '127.0.0.1' ||
        hostname === '' ||
        hostname === '0.0.0.0' ||
        (hostname.startsWith('192.168.') && port === '3002') ||
        (hostname.startsWith('10.') && port === '3002') ||
        (hostname.startsWith('172.') && port === '3002');
}

// Check auth status with server
async function checkAuthStatus() {
    console.log('🔍 checkAuthStatus called');
    
    try {
        const response = await fetch('/api/auth/status', {
            credentials: 'include'
        });
        const data = await response.json();
        console.log('🔍 Auth status response:', data);
        
        isAuthenticated = !!data.authenticated;
        authEnabled = data.authEnabled !== false;
        currentUsername = data.username || null;
        currentUserIsDbUser = !!data.isDbUser;

        if (isAuthenticated && currentUsername) {
            authLastConfirmedAt = Date.now();
            sessionStorage.setItem('embroidery_auth', JSON.stringify({
                authenticated: true,
                username: currentUsername,
                timestamp: Date.now()
            }));
        } else {
            sessionStorage.removeItem('embroidery_auth');
            isAuthenticated = false;
            currentUsername = null;
            currentUserIsDbUser = false;
            authLastConfirmedAt = 0;
        }

        console.log('🔍 Setting auth state from server:', { isAuthenticated, authEnabled, currentUsername, currentUserIsDbUser });
        updateAuthUI();
        return { authenticated: isAuthenticated, authEnabled: authEnabled };
    } catch (error) {
        console.error('Failed to check auth status:', error);
        sessionStorage.removeItem('embroidery_auth');
        isAuthenticated = false;
        currentUsername = null;
        updateAuthUI();
        return { authenticated: false, authEnabled: true };
    }
}

// Update auth UI elements
function applyLoginGate() {
    const loggedIn = !!(authEnabled && isAuthenticated);
    document.body.classList.toggle('user-authenticated', loggedIn);
    if (!loggedIn) {
        inventory = [];
        customers = [];
        sales = [];
        invoices = [];
        window.inventory = inventory;
        window.customers = customers;
        window.sales = sales;
    }
}

function updateAuthUI() {
    console.log('🔄 updateAuthUI called:', { authEnabled, isAuthenticated, currentUsername, currentUserIsDbUser });
    applyLoginGate();
    const authContainer = document.getElementById('authStatusContainer');
    const authUsernameSpan = document.getElementById('authUsername');
    const changePasswordBtn = document.getElementById('changePasswordBtn');
    const loginPromptBtn = document.getElementById('loginPromptBtn');
    const showLoginBtn = authEnabled && !isAuthenticated;

    if (loginPromptBtn) {
        loginPromptBtn.style.display = showLoginBtn ? 'inline-flex' : 'none';
    }

    if (!authContainer || !authUsernameSpan) {
        return;
    }

    if (authEnabled && isAuthenticated && currentUsername) {
        console.log('✅ Showing authenticated UI');
        authContainer.style.display = 'flex';
        authUsernameSpan.textContent = currentUsername;
        if (changePasswordBtn) {
            changePasswordBtn.style.display = currentUserIsDbUser ? '' : 'none';
        }
        updatePartnerSetupUI();
    } else {
        console.log('❌ Hiding authenticated UI');
        authContainer.style.display = 'none';
        if (changePasswordBtn) changePasswordBtn.style.display = 'none';
        const setupBtn = document.getElementById('partnerSetupBtn');
        if (setupBtn) setupBtn.style.display = 'none';
    }
}

function promptLoginRequired(message, operationName) {
    const defaultMessage = 'Please log in to save invoices, add items, and make changes.';
    showAuthModal(message || defaultMessage);
    showNotification(
        operationName
            ? `You must be logged in to ${operationName}`
            : 'Please log in to continue',
        'error'
    );
}

// Check if user is authenticated (for operations)
async function checkAuthentication() {
    if (isAuthenticated && authLastConfirmedAt && (Date.now() - authLastConfirmedAt) < AUTH_CONFIRM_TTL_MS) {
        return true;
    }
    const status = await checkAuthStatus();
    return status.authenticated;
}

// Require authentication for protected operations
// Returns true if authenticated, false if not (and shows login modal)
async function requireAuthentication(operationName = 'this action') {
    const isAuth = await checkAuthentication();
    if (!isAuth) {
        const invoiceOps = ['create an invoice', 'generate an invoice', 'view past invoices'];
        const message = invoiceOps.some((op) => operationName.includes(op))
            ? 'Log in to create and save invoices for Past Invoices.'
            : 'Please log in to save changes to the cloud.';
        promptLoginRequired(message, operationName);
        return false;
    }
    return true;
}

// Debug function to check hostname detection
function debugHostnameDetection() {
    const hostname = window.location.hostname;
    const port = window.location.port;
    const href = window.location.href;
    const isLocalhost = hostname === 'localhost' || 
                       hostname === '127.0.0.1' ||
                       hostname === '' ||
                       hostname === '0.0.0.0' ||
                       (hostname.startsWith('192.168.') && port === '3002') ||
                       (hostname.startsWith('10.') && port === '3002') ||
                       (hostname.startsWith('172.') && port === '3002');
    
    console.log('🔍 Hostname Detection Debug:', {
        hostname,
        port,
        href,
        isLocalhost,
        willBypassAuth: isLocalhost
    });
    
    return { hostname, port, href, isLocalhost };
}

// Show login modal
function showAuthModal(message) {
    const msgEl = document.getElementById('authModalMessage');
    if (msgEl) {
        msgEl.textContent = message || 'Please log in to save invoices, add items, and make changes.';
    }
    document.getElementById('authModal').style.display = 'block';
    const usernameInput = document.getElementById('adminUsername');
    const passwordInput = document.getElementById('adminPassword');
    if (usernameInput.value) {
        passwordInput.focus();
    } else {
        usernameInput.focus();
    }
}

// Hide login modal
function hideAuthModal() {
    document.getElementById('authModal').style.display = 'none';
    document.getElementById('authForm').reset();
    document.getElementById('authError').style.display = 'none';
}

// Handle login form submission
async function handleAuthSubmit(event) {
    event.preventDefault();
    const username = document.getElementById('adminUsername').value;
    const password = document.getElementById('adminPassword').value;
    
    console.log('🔐 Login attempt:', { username, password: password.substring(0, 3) + '***' });
    
    try {
        const response = await fetch('/api/login', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            credentials: 'include',
            body: JSON.stringify({ username, password })
        });
        
        console.log('📡 Login response status:', response.status);
        const data = await response.json();
        console.log('📡 Login response data:', data);
        
        if (data.success) {
            console.log('✅ Login successful, setting authentication state');
            isAuthenticated = true;
            currentUsername = data.username;
            currentUserIsDbUser = !!data.isDbUser;
            authLastConfirmedAt = Date.now();
            authEnabled = true;
            
            // Store authentication in session storage for persistence
            sessionStorage.setItem('embroidery_auth', JSON.stringify({
                authenticated: true,
                username: data.username,
                timestamp: Date.now()
            }));
            
            console.log('🔐 Authentication state:', { isAuthenticated, currentUsername, authEnabled });
            hideAuthModal();
            updateAuthUI();
            showNotification('Login successful!', 'success');
            await loadDataFromAPI();
            await syncInvoicesAfterLogin();
            await retryPendingCloudSave('login');
            
            // Switch to the requested tab if any
            const requestedTab = sessionStorage.getItem('requestedTab');
            if (requestedTab) {
            switchTab(requestedTab);
            sessionStorage.removeItem('requestedTab');
        }
        } else {
            document.getElementById('authError').style.display = 'block';
            document.getElementById('authErrorText').textContent = data.message || 'Invalid credentials. Please try again.';
            document.getElementById('adminPassword').value = '';
            document.getElementById('adminPassword').focus();
        }
    } catch (error) {
        console.error('Login error:', error);
        document.getElementById('authError').style.display = 'block';
        document.getElementById('authErrorText').textContent = 'Login failed. Please try again.';
        document.getElementById('adminPassword').value = '';
        document.getElementById('adminPassword').focus();
    }
}

// Handle logout
async function logout() {
    try {
        const response = await fetch('/api/logout', {
            method: 'POST',
            credentials: 'include'
        });
        
        const data = await response.json();
        
        if (data.success) {
            isAuthenticated = false;
            currentUsername = null;
            currentUserIsDbUser = false;
            authLastConfirmedAt = 0;
            
            // Clear session storage
            sessionStorage.removeItem('embroidery_auth');
            
            updateAuthUI();
            showAuthModal('Please log in to continue.');
            showNotification('Logged out successfully', 'success');
            
            // Optionally reload to clear any cached data
            // window.location.reload();
        }
    } catch (error) {
        console.error('Logout error:', error);
        showNotification('Logout failed', 'error');
    }
}

async function requireAuth(tabName) {
    const protectedTabs = ['completed', 'sales', 'reports', 'data'];
    
    if (protectedTabs.includes(tabName)) {
        const isAuth = await checkAuthentication();
        if (!isAuth) {
            sessionStorage.setItem('requestedTab', tabName);
            const tabMessages = {
                completed: 'Log in to access Completed Items, create invoices, and save them for later.',
                sales: 'Log in to access Sales.',
                reports: 'Log in to access Reports.',
                data: 'Log in to access Data Management.'
            };
            promptLoginRequired(tabMessages[tabName], `access ${tabName}`);
            return false;
        }
    }
    return true;
}

// Force cache busting on page load
if (window.performance && window.performance.navigation.type === 1) {
    // Page was refreshed, force reload of resources
    console.log('🔄 Page refreshed - forcing cache bust');
}

// Initialize the application
document.addEventListener('DOMContentLoaded', async function() {
    console.log('🚀 Embroidery Inventory Manager Initialized');
    refreshStaleAppShellIfNeeded();
    
    await loadTenantConfig();
    checkPartnerSetupUrl();
    
    // Debug hostname detection for authentication
    debugHostnameDetection();
    
    // Remove any existing install banners or sales notifications
    const existingBanner = document.querySelector('.install-banner');
    if (existingBanner) {
        existingBanner.remove();
    }
    
    // Aggressively prevent PWA install banner
    window.addEventListener('beforeinstallprompt', function(e) {
        console.log('🚫 PWA install prompt prevented');
        e.preventDefault();
        e.stopImmediatePropagation();
        return false;
    });
    
    // Remove any PWA-related elements
    const pwaElements = document.querySelectorAll('[data-pwa], .pwa-banner, .install-prompt');
    pwaElements.forEach(el => el.remove());
    
    // Hide bulk actions container on page load
    const bulkContainer = document.getElementById('bulkActionsContainer');
    if (bulkContainer) {
        bulkContainer.style.display = 'none';
        console.log('🚫 Bulk actions container hidden on page load');
    }
    
    // Hide projects pagination on page load - not needed
    const projectsPagination = document.getElementById('projectsPagination');
    if (projectsPagination) {
        projectsPagination.style.display = 'none';
        console.log('🚫 Projects pagination hidden on page load');
    }
    
    // Hide inventory pagination on page load - not needed
    const inventoryPagination = document.getElementById('inventoryPagination');
    if (inventoryPagination) {
        inventoryPagination.style.display = 'none';
        console.log('🚫 Inventory pagination hidden on page load');
    }
    
    // Remove any existing sales notifications
    const existingNotifications = document.querySelectorAll('.notification');
    existingNotifications.forEach(notification => {
        if (notification.textContent.includes('All sales already have commission data')) {
            notification.remove();
        }
    });
    
    initializeApp();
    updateVersionDisplay();
    await checkAuthStatus();
    await checkPartnerAccountStatus();
    if (isAuthenticated) {
        await loadDataFromAPI();
    } else {
        showAuthModal('Please log in to view and manage your inventory.');
    }
    updateLocationFilters();
    updateCustomerFilters();
    
    // Set up cross-view synchronization
    setupViewSynchronization();
    
    // Initialize photo functionality and mobile features
    setupPhotoPreviews();
    registerServiceWorker();
    setupMobileFeatures();
    setupMobileModalEnhancements();
});

function updateVersionDisplay() {
    const versionElement = document.getElementById('versionDisplay');
    if (versionElement) {
        // Use the same version as defined in the script
        const currentVersion = '1.0.132';
        versionElement.innerHTML = `<i class="fas fa-tag"></i> v${currentVersion}`;
    }
}

function initializeApp() {
    // Show production mode indicator if not localhost
    if (!isLocalhost()) {
        const statusElement = document.getElementById('connectionStatus');
        if (statusElement) {
            statusElement.innerHTML = '<i class="fas fa-shield-alt"></i> Production Mode';
            statusElement.className = 'status-indicator connected';
        }
    }
    
    // Tab navigation
    const navButtons = document.querySelectorAll('.nav-btn');
    navButtons.forEach(btn => {
        btn.addEventListener('click', function() {
            const tabName = this.getAttribute('data-tab');
            switchTab(tabName);
        });
    });
    
    // Ensure sticky positioning works
    setupStickyElements();

    // Form submissions with null checks
    const addItemForm = document.getElementById('addItemForm');
    if (addItemForm) addItemForm.addEventListener('submit', handleAddItem);
    
    const addInventoryForm = document.getElementById('addInventoryForm');
    if (addInventoryForm) addInventoryForm.addEventListener('submit', handleAddInventory);
    
    const addProjectForm = document.getElementById('addProjectForm');
    if (addProjectForm) addProjectForm.addEventListener('submit', handleAddProject);
    
    wireProjectGiftCheckboxes();
    
    const addCustomerForm = document.getElementById('addCustomerForm');
    if (addCustomerForm) addCustomerForm.addEventListener('submit', handleAddCustomer);
    
    const editCustomerForm = document.getElementById('editCustomerForm');
    if (editCustomerForm) editCustomerForm.addEventListener('submit', handleEditCustomer);
    
    const addSaleForm = document.getElementById('addSaleForm');
    if (addSaleForm) addSaleForm.addEventListener('submit', handleAddSale);
    
    const editSaleForm = document.getElementById('editSaleForm');
    if (editSaleForm) editSaleForm.addEventListener('submit', handleEditSale);
    
    // Separate modal form listeners
    const editProjectForm = document.getElementById('editProjectForm');
    if (editProjectForm) {
        editProjectForm.addEventListener('submit', handleEditProject);
        console.log('Edit project form event listener added');
    }
    
    const editInventoryForm = document.getElementById('editInventoryForm');
    if (editInventoryForm) {
        editInventoryForm.addEventListener('submit', handleEditInventory);
        console.log('Edit inventory form event listener added');
    }
    
    const editCompletedItemForm = document.getElementById('editCompletedItemForm');
    if (editCompletedItemForm) {
        editCompletedItemForm.addEventListener('submit', handleEditCompletedItem);
        console.log('Edit completed item form event listener added');
    }
    
    const addCompletedItemForm = document.getElementById('addCompletedItemForm');
    if (addCompletedItemForm) {
        addCompletedItemForm.addEventListener('submit', handleAddCompletedItem);
        console.log('Add completed item form event listener added');
    }

    const quickAddCompletedForm = document.getElementById('quickAddCompletedForm');
    if (quickAddCompletedForm) {
        quickAddCompletedForm.addEventListener('submit', handleQuickAddCompletedItem);
    }

    const wipStatusForm = document.getElementById('wipStatusForm');
    if (wipStatusForm) {
        wipStatusForm.addEventListener('submit', applyWIPStatusFromModal);
    }
    
    // Close button event listeners are handled by onclick attributes in HTML

    // Set today's date for sale date
    const saleDate = document.getElementById('saleDate');
    if (saleDate) saleDate.value = new Date().toISOString().split('T')[0];
    
    // Add event listeners for quantity and price calculation
    const itemQuantity = document.getElementById('itemQuantity');
    const itemPrice = document.getElementById('itemPrice');
    const editProjectQuantity = document.getElementById('editProjectQuantity');
    const editProjectPrice = document.getElementById('editProjectPrice');
    const editInventoryQuantity = document.getElementById('editInventoryQuantity');
    const editInventoryPrice = document.getElementById('editInventoryPrice');
    
    if (itemQuantity) itemQuantity.addEventListener('input', calculateTotalValue);
    if (itemPrice) itemPrice.addEventListener('input', calculateTotalValue);
    if (editProjectQuantity) editProjectQuantity.addEventListener('input', calculateEditProjectTotalValue);
    if (editProjectPrice) editProjectPrice.addEventListener('input', calculateEditProjectTotalValue);
    if (editInventoryQuantity) editInventoryQuantity.addEventListener('input', calculateEditInventoryTotalValue);
    if (editInventoryPrice) editInventoryPrice.addEventListener('input', calculateEditInventoryTotalValue);
    
    // Check connection status
    checkConnectionStatus();
    
    // Initialize connection status display (show on localhost, hide on live site)
    initializeConnectionStatus();
    
    // Authentication event listeners with null checks
    const authForm = document.getElementById('authForm');
    if (authForm) authForm.addEventListener('submit', handleAuthSubmit);
    
    const closeAuthModal = document.getElementById('closeAuthModal');
    if (closeAuthModal) closeAuthModal.addEventListener('click', hideAuthModal);
    
    const cancelAuth = document.getElementById('cancelAuth');
    if (cancelAuth) cancelAuth.addEventListener('click', hideAuthModal);

    const loginPromptBtn = document.getElementById('loginPromptBtn');
    if (loginPromptBtn) {
        loginPromptBtn.addEventListener('click', () => showAuthModal());
    }
    
    // Close auth modal when clicking outside
    const authModal = document.getElementById('authModal');
    if (authModal) {
        authModal.addEventListener('click', function(event) {
            if (event.target === this) {
                hideAuthModal();
            }
        });
    }
    
    // Password change event listeners with null checks
    const changePasswordBtn = document.getElementById('changePasswordBtn');
    if (changePasswordBtn) changePasswordBtn.addEventListener('click', showChangePasswordModal);

    const partnerSetupBtn = document.getElementById('partnerSetupBtn');
    if (partnerSetupBtn) partnerSetupBtn.addEventListener('click', showPartnerSetupModal);

    const partnerSetupForm = document.getElementById('partnerSetupForm');
    if (partnerSetupForm) partnerSetupForm.addEventListener('submit', handlePartnerSetup);

    const partnerSetPasswordForm = document.getElementById('partnerSetPasswordForm');
    if (partnerSetPasswordForm) partnerSetPasswordForm.addEventListener('submit', handlePartnerSetPassword);

    const cancelPartnerSetup = document.getElementById('cancelPartnerSetup');
    if (cancelPartnerSetup) cancelPartnerSetup.addEventListener('click', hidePartnerSetupModal);

    const closePartnerSetupModal = document.getElementById('closePartnerSetupModal');
    if (closePartnerSetupModal) closePartnerSetupModal.addEventListener('click', hidePartnerSetupModal);

    const closePartnerSetPasswordModal = document.getElementById('closePartnerSetPasswordModal');
    if (closePartnerSetPasswordModal) closePartnerSetPasswordModal.addEventListener('click', hidePartnerSetPasswordModal);
    
    const changePasswordForm = document.getElementById('changePasswordForm');
    if (changePasswordForm) changePasswordForm.addEventListener('submit', handleChangePassword);
    
    const closeChangePasswordModal = document.getElementById('closeChangePasswordModal');
    if (closeChangePasswordModal) closeChangePasswordModal.addEventListener('click', hideChangePasswordModal);
    
    const cancelChangePassword = document.getElementById('cancelChangePassword');
    if (cancelChangePassword) cancelChangePassword.addEventListener('click', hideChangePasswordModal);
    
    // Close change password modal when clicking outside
    const changePasswordModal = document.getElementById('changePasswordModal');
    if (changePasswordModal) {
        changePasswordModal.addEventListener('click', function(event) {
            if (event.target === this) {
                hideChangePasswordModal();
            }
        });
    }
    
    // Invoice form event listener with null check
    const invoiceForm = document.getElementById('invoiceForm');
    if (invoiceForm) invoiceForm.addEventListener('submit', handleInvoiceGeneration);
    
    // Load invoices from localStorage
    loadInvoicesFromLocalStorage();
    initInvoicesTableActions();
    
    // Check for logo
    checkLogo();
    ensureSalesBinDiscountUi();
}

function checkLogo() {
    const logo = document.getElementById('logo');
    const fallbackIcon = document.getElementById('fallback-icon');
    const brandSrc = BRAND_LOGO_PATH;
    const fallbackSrc = BRAND_LOGO_FALLBACK;

    const applyFavicon = (src) => {
        document.querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"]').forEach((link) => {
            link.href = src;
        });
    };

    const showLogo = (img) => {
        img.style.display = 'block';
        if (fallbackIcon) {
            fallbackIcon.style.display = 'none';
        }
        applyFavicon(img.src.split('?')[0]);
    };

    if (logo) {
        logo.onload = function() {
            showLogo(this);
        };
        logo.onerror = function() {
            if (!this.dataset.triedFallback) {
                this.dataset.triedFallback = '1';
                this.src = fallbackSrc;
                return;
            }
            this.style.display = 'none';
            if (fallbackIcon) {
                fallbackIcon.style.display = 'inline';
            }
        };
        logo.src = brandSrc;
        applyFavicon(brandSrc);
        // Cached logos may not fire onload again after src is set
        if (logo.complete && logo.naturalWidth > 0) {
            showLogo(logo);
        }
    } else {
        applyFavicon(brandSrc);
    }
}

function setupStickyElements() {
    // Simple setup - CSS handles the sticky positioning
    console.log('Sticky elements setup complete');
    
    // Prevent scroll bubbling from table container
    const tableContainer = document.querySelector('.table-container');
    if (tableContainer) {
        tableContainer.addEventListener('wheel', function(e) {
            const { scrollTop, scrollHeight, clientHeight } = this;
            
            // If we're at the top and trying to scroll up, prevent it
            if (scrollTop === 0 && e.deltaY < 0) {
                e.preventDefault();
            }
            // If we're at the bottom and trying to scroll down, prevent it
            else if (scrollTop + clientHeight >= scrollHeight && e.deltaY > 0) {
                e.preventDefault();
            }
        }, { passive: false });
    }
}

function calculateTotalValue() {
    const quantity = parseInt(document.getElementById('itemQuantity').value) || 0;
    const price = parseFloat(document.getElementById('itemPrice').value) || 0;
    const totalValue = quantity * price;
    
    document.getElementById('itemTotalPrice').value = totalValue.toFixed(2);
}

function calculateEditTotalValue() {
    // Try both project and inventory field IDs since we don't know which modal is open
    const projectQuantity = document.getElementById('editProjectQuantity');
    const projectPrice = document.getElementById('editProjectPrice');
    const projectTotal = document.getElementById('editProjectTotalPrice');
    
    const inventoryQuantity = document.getElementById('editInventoryQuantity');
    const inventoryPrice = document.getElementById('editInventoryPrice');
    const inventoryTotal = document.getElementById('editInventoryTotalPrice');
    
    // Determine which modal is active and calculate accordingly
    if (projectQuantity && projectPrice && projectTotal) {
        const quantity = parseInt(projectQuantity.value) || 0;
        const price = parseFloat(projectPrice.value) || 0;
        const totalValue = quantity * price;
        projectTotal.value = totalValue.toFixed(2);
    } else if (inventoryQuantity && inventoryPrice && inventoryTotal) {
        const quantity = parseInt(inventoryQuantity.value) || 0;
        const price = parseFloat(inventoryPrice.value) || 0;
        const totalValue = quantity * price;
        inventoryTotal.value = totalValue.toFixed(2);
    } else {
        console.warn('calculateEditTotalValue: Required elements not found');
    }
}

function calculateEditInventoryTotalValue() {
    const quantity = parseInt(document.getElementById('editInventoryQuantity').value) || 0;
    const price = parseFloat(document.getElementById('editInventoryPrice').value) || 0;
    const totalValue = quantity * price;
    
    document.getElementById('editInventoryTotalPrice').value = totalValue.toFixed(2);
}

function calculateEditProjectTotalValue() {
    const quantity = parseInt(document.getElementById('editProjectQuantity').value) || 0;
    const price = parseFloat(document.getElementById('editProjectPrice').value) || 0;
    const totalValue = quantity * price;
    
    const totalPriceElement = document.getElementById('editProjectTotalPrice');
    if (totalPriceElement) {
        totalPriceElement.value = totalValue.toFixed(2);
    }
}

function toEditablePrice(value) {
    if (value == null || value === '') return 0;
    if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
    const parsed = parseFloat(String(value).replace(/[^0-9.-]/g, ''));
    return Number.isFinite(parsed) ? parsed : 0;
}

function enablePriceField(fieldId) {
    const priceField = document.getElementById(fieldId);
    if (!priceField) return;
    priceField.disabled = false;
    priceField.readOnly = false;
    priceField.removeAttribute('disabled');
    priceField.removeAttribute('readonly');
    priceField.style.pointerEvents = 'auto';
    priceField.style.opacity = '1';
    priceField.style.cursor = 'text';
}

function setPriceFieldValue(fieldId, value) {
    const priceField = document.getElementById(fieldId);
    if (!priceField) return;
    enablePriceField(fieldId);
    priceField.value = toEditablePrice(value);
}

async function editItem(itemIdOrIndex) {
    // Require authentication
    if (!await requireAuthentication('edit this item')) {
        return;
    }
    
    console.log('📦 editItem called with ID/Index:', itemIdOrIndex); // Debug log
    
    let item;
    let actualIndex;
    
    // Handle both ID and index parameters
    if (typeof itemIdOrIndex === 'string' || typeof itemIdOrIndex === 'number' && itemIdOrIndex > 1000) {
        // It's an ID (string or large number)
        actualIndex = inventory.findIndex(i => i.id === itemIdOrIndex);
        if (actualIndex >= 0) {
            item = inventory[actualIndex];
        }
    } else {
        // It's an index (small number)
        actualIndex = parseInt(itemIdOrIndex);
        if (actualIndex >= 0 && actualIndex < inventory.length) {
            item = inventory[actualIndex];
        }
    }
    
    if (!item) {
        console.error('Item not found with parameter:', itemIdOrIndex);
        return;
    }
    
    console.log('📝 Item to edit:', item); // Debug log
    console.log('📝 Item type:', item.type); // Debug log
    
    // Populate the edit form with null checks
    const setElementValue = (id, value) => {
        const element = document.getElementById(id);
        if (element) {
            element.value = value;
        } else {
            console.warn(`Element with id '${id}' not found`);
        }
    };
    
    // Determine the correct field prefix based on item type
    const itemType = item.type || 'project';
    const fieldPrefix = itemType === 'inventory' ? 'editInventory' : 'editProject';
    
    setElementValue(`${fieldPrefix}Index`, actualIndex);
    setElementValue(`${fieldPrefix}Description`, item.description || item.name || '');
    setElementValue(`${fieldPrefix}Location`, item.location || '');
    setElementValue(`${fieldPrefix}Quantity`, item.quantity || 1);
    setPriceFieldValue(`${fieldPrefix}Price`, item.price);
    setElementValue(`${fieldPrefix}Type`, item.type || 'project');
    setElementValue(`${fieldPrefix}Status`, item.status || 'completed');
    // setElementValue(`${fieldPrefix}Category`, item.category || ''); // Field removed
    setElementValue(`${fieldPrefix}Notes`, item.notes || '');
    setElementValue(`${fieldPrefix}Supplier`, item.supplier || '');
    setElementValue(`${fieldPrefix}ReorderPoint`, item.reorderPoint || 0);
    
    // Populate customer dropdown for projects
    if (itemType === 'project' && customers.length > 0) {
        populateCustomerSelect(`${fieldPrefix}Customer`);
        setElementValue(`${fieldPrefix}Customer`, item.customer || '');
    }
    
    // Update status options and modal title based on type FIRST
    console.log('Item type for edit:', item.type); // Debug log
    updateEditStatusOptions();
    
    // Hide/show fields based on item status for completed items
    const hideCompletedItemFields = (itemStatus) => {
        console.log('🔍 hideCompletedItemFields called with status:', itemStatus);
        const fieldsToHide = [
            `${fieldPrefix}DueDate`,
            `${fieldPrefix}Priority`, 
            `${fieldPrefix}Tags`,
            `${fieldPrefix}PatternLink`
        ];
        
        console.log('🔍 Fields to hide:', fieldsToHide);
        
        fieldsToHide.forEach(fieldId => {
            const fieldElement = document.getElementById(fieldId);
            console.log(`🔍 Field ${fieldId}:`, fieldElement ? 'found' : 'not found');
            if (fieldElement) {
                const formGroup = fieldElement.closest('.form-group');
                if (formGroup) {
                    const shouldHide = itemStatus === 'completed';
                    formGroup.style.display = shouldHide ? 'none' : 'block';
                    console.log(`🔍 Field ${fieldId} ${shouldHide ? 'HIDDEN' : 'SHOWN'}`);
                }
            }
        });
    };
    
    // NOW set all the field values after the options are created
    setElementValue(`${fieldPrefix}Status`, item.status || 'completed');
    
    // Apply field visibility based on status AFTER the status is set
    hideCompletedItemFields(item.status || 'completed');
    
    // Set project-specific fields (customer will be set after dropdown population)
    setElementValue(`${fieldPrefix}DueDate`, item.dueDate || '');
    setElementValue(`${fieldPrefix}Priority`, item.priority || 'medium');
    setElementValue(`${fieldPrefix}Tags`, item.tags || '');
    setElementValue(`${fieldPrefix}PatternLink`, item.patternLink || '');
    
    // Populate customer dropdown BEFORE setting the value
    populateCustomerSelect(`${fieldPrefix}Customer`);
    
    // NOW set the customer value (this will override the dropdown population)
    setElementValue(`${fieldPrefix}Customer`, item.customer || '');
    
    if (itemType === 'project') {
        const editGift = document.getElementById('editProjectIsGift');
        if (editGift) {
            editGift.checked = !!item.isGift;
            applyGiftRestrictionsToProjectStatusSelect('editProjectStatus', editGift.checked);
        }
    }
    
    // Calculate and set total value
    calculateEditTotalValue();
    
    // IMPORTANT: Hide fields AFTER all values are set to prevent reset
    setTimeout(() => {
        hideCompletedItemFields(item.status || 'completed');
    }, 100);
    
    // Display existing image if available (only for projects, not inventory items)
    const imageSection = document.getElementById(`${fieldPrefix}ImageSection`);
    const imageDisplay = document.getElementById(`${fieldPrefix}ImageDisplay`);
    
    // Clear any previous image and hide section by default (with null checks)
    if (imageDisplay) {
        imageDisplay.src = '';
    }
    if (imageSection) {
        imageSection.style.display = 'none';
    }
    
    // Show image section for projects and inventory items with images
    if (item.type === 'project' || !item.type || (item.imageData || item.photo?.dataUrl)) {
        if (item.imageData || item.photo?.dataUrl) {
            const imageData = item.imageData || item.photo?.dataUrl;
            if (imageData && imageData.trim() !== '' && imageData !== 'undefined') {
                if (imageDisplay && imageSection) {
                    imageDisplay.src = imageData;
                    imageSection.style.display = 'block';
                    console.log('📸 Displaying existing image in edit modal');
                }
            } else {
                console.log('📸 Image data is empty or invalid, hiding section');
            }
        } else {
            console.log('📸 No image to display in edit modal');
        }
    } else {
        console.log('📸 Inventory item - not showing image section');
    }
    
    // Show the appropriate edit modal based on item type
    const modalId = itemType === 'inventory' ? 'editInventoryModal' : 'editProjectModal';
    const editModal = document.getElementById(modalId);
    
    if (editModal) {
        editModal.style.display = 'block';
        console.log(`Edit modal (${modalId}) should be visible now`); // Debug log
    } else {
        console.error(`Edit modal (${modalId}) not found!`);
    }
}

// Dedicated function for editing Work in Progress items
function editWIPItem(index) {
    console.log('🔧 editWIPItem called with index:', index);
    
    const item = inventory[index];
    console.log('📝 WIP Item to edit:', item);
    console.log('📝 Item type:', item.type);
    
    // Force the item to be treated as a project for WIP items
    if (!item.type || item.type === 'inventory') {
        console.log('⚠️ Item has no type or is inventory, treating as project for WIP');
        item.type = 'project';
    }
    
    // Call editProject with the corrected item
    editProject(index);
}

// Edit inventory item using dedicated inventory modal
function editInventoryItem(index) {
    console.log('📦 editInventoryItem called with index:', index);
    
    const item = inventory[index];
    console.log('📝 Inventory item to edit:', item);
    
    // Populate the inventory edit form
    document.getElementById('editInventoryIndex').value = index;
    document.getElementById('editInventoryDescription').value = item.description || item.name || '';
    document.getElementById('editInventoryQuantity').value = item.quantity || 1;
    // Category and location fields removed - skip them
    setPriceFieldValue('editInventoryPrice', item.price);
    document.getElementById('editInventorySupplier').value = item.supplier || '';
    document.getElementById('editInventoryReorderPoint').value = item.reorderPoint || 0;
    document.getElementById('editInventoryStatus').value = item.status || 'available';
    document.getElementById('editInventoryNotes').value = item.notes || '';
    
    // Calculate and set total value
    calculateEditInventoryTotalValue();
    
    // Show the inventory modal
    document.getElementById('editInventoryModal').style.display = 'block';
}

function editProject(index) {
    console.log('🎯 editProject called with index:', index);
    console.log('📊 Total inventory items:', inventory.length);
    console.log('📝 Inventory at index', index, ':', inventory[index]);
    
    const item = inventory[index];
    console.log('Project to edit:', item);
    
    // Populate the project edit form
    document.getElementById('editProjectIndex').value = index;
    document.getElementById('editProjectDescription').value = item.description || item.name || '';
    document.getElementById('editProjectQuantity').value = item.quantity || 1;
    setPriceFieldValue('editProjectPrice', item.price);
    const locationField = document.getElementById('editProjectLocation');
    if (locationField) {
        locationField.value = item.location || '';
    }
    calculateEditProjectTotalValue();
    // document.getElementById('editProjectCategory').value = item.category || ''; // Field removed
    document.getElementById('editProjectStatus').value = item.status || 'pending';
    const editGift = document.getElementById('editProjectIsGift');
    if (editGift) {
        editGift.checked = !!item.isGift;
        applyGiftRestrictionsToProjectStatusSelect('editProjectStatus', editGift.checked);
    }
    const editSaleDateInput = document.getElementById('editProjectSaleDate');
    if (editSaleDateInput) {
        const existingSale = item.saleId ? sales.find(s => s.id === item.saleId) : null;
        const existingDate = existingSale?.dateSold || item.dateSold || '';
        editSaleDateInput.value = existingDate || getLocalISODate();
    }
    toggleProjectSaleDateField('editProject');
    document.getElementById('editProjectDueDate').value = item.dueDate || '';
    document.getElementById('editProjectPriority').value = item.priority || 'medium';
    document.getElementById('editProjectTags').value = item.tags || '';
    document.getElementById('editProjectPatternLink').value = item.patternLink || '';
    document.getElementById('editProjectNotes').value = item.notes || '';
    
    // Populate customer dropdown
    if (customers.length > 0) {
        populateCustomerSelect('editProjectCustomer');
        document.getElementById('editProjectCustomer').value = item.customer || '';
    } else {
        console.log('Customers not loaded yet, waiting...');
        // Wait a bit and try again
        setTimeout(() => {
            if (customers.length > 0) {
                populateCustomerSelect('editProjectCustomer');
                document.getElementById('editProjectCustomer').value = item.customer || '';
            } else {
                console.log('Customers still not loaded');
            }
        }, 100);
    }
    
    // Projects don't need images - they're tracked through inventory, ideas, and gallery
    
    // Show the project modal
    enablePriceField('editProjectPrice');
    document.getElementById('editProjectModal').style.display = 'block';
    console.log('Edit project modal should be visible now');
}

async function handleEditProject(e) {
    e.preventDefault();
    
    console.log('🎯 handleEditProject called!');
    
    showLoadingSpinner('Updating project...', 'edit-project');
    
    const getElementValue = (id) => {
        const element = document.getElementById(id);
        return element ? element.value : '';
    };
    
    try {
        // Basic validation
        const description = getElementValue('editProjectDescription').trim();
        
        if (!description) {
            alert('Please enter a description for the project.');
            return;
        }
        
        const index = parseInt(getElementValue('editProjectIndex'));
        if (isNaN(index)) {
            console.error('Invalid project index');
            return;
        }
        
        const newStatus = getElementValue('editProjectStatus');
        const isGift = document.getElementById('editProjectIsGift')?.checked || false;
        const resolved = resolveGiftProjectStatus(newStatus, isGift);
        if (isGift && newStatus === 'sold') {
            showNotification('Gift projects cannot be marked as sold.', 'error');
            return;
        }
        const shouldCreateSale = resolved.status === 'sold';
        
        // Update the project
        inventory[index] = {
            ...inventory[index],
            description: description,
            quantity: parseInt(getElementValue('editProjectQuantity')) || 1,
            price: toEditablePrice(getElementValue('editProjectPrice')),
            category: '', // Field removed
            status: resolved.status,
            isGift: resolved.isGift,
            customer: applyTenantCustomerDefault(getElementValue('editProjectCustomer')),
            location: getElementValue('editProjectLocation'),
            dueDate: getElementValue('editProjectDueDate'),
            priority: getElementValue('editProjectPriority'),
            tags: getElementValue('editProjectTags'),
            patternLink: getElementValue('editProjectPatternLink'),
            notes: getElementValue('editProjectNotes'),
            type: 'project'
        };
        
        if (shouldCreateSale) {
            createOrUpdateSaleFromProject(index, getElementValue('editProjectSaleDate'));
        }
        
        // Save current filters before refresh
        saveCurrentFilters('projects');
        
        // Save data
        await saveData();
        
        // Restore filters before refresh so loadProjectsCards uses them
        restoreFilters('projects');
        
        // Refresh displays
        loadInventoryTable();
        if (typeof loadProjectsCards === 'function') {
            loadProjectsCards();
        }
        if (shouldCreateSale) {
            refreshSalesViews();
        }
        
        // Close modal
        closeModal('editProjectModal');
        
        console.log('Project updated successfully');
    } catch (error) {
        console.error('Failed to update project:', error);
        showNotification('Could not update the project. Please try again.', 'error');
    } finally {
        hideLoadingSpinner('edit-project');
    }
}

async function handleEditInventory(e) {
    e.preventDefault();
    
    console.log('📦 handleEditInventory called!');
    
    const getElementValue = (id) => {
        const element = document.getElementById(id);
        return element ? element.value : '';
    };
    
    // Basic validation
    const description = getElementValue('editInventoryDescription').trim();
    
    if (!description) {
        alert('Please enter a description for the inventory item.');
        return;
    }
    
    const index = parseInt(getElementValue('editInventoryIndex'));
    if (isNaN(index)) {
        console.error('Invalid inventory index');
        return;
    }
    
    const newStatus = getElementValue('editInventoryStatus');
    const shouldCreateSale = newStatus === 'sold';
    
    // Update the inventory item
    inventory[index] = {
        ...inventory[index],
        description: description,
        quantity: parseInt(getElementValue('editInventoryQuantity')) || 1,
        category: '',
        price: parseFloat(getElementValue('editInventoryPrice')) || 0,
        location: '',
        supplier: getElementValue('editInventorySupplier'),
        reorderPoint: parseInt(getElementValue('editInventoryReorderPoint')) || 0,
        status: newStatus,
        notes: getElementValue('editInventoryNotes'),
        type: 'inventory'
    };
    
    if (shouldCreateSale) {
        createOrUpdateSaleFromProject(index);
    }
    
    // Save data
    await saveData();
    
    // Refresh displays
    loadInventoryItemsTable();
    if (shouldCreateSale) {
        refreshSalesViews();
    }
    
    // Close modal
    closeModal('editInventoryModal');
    
    console.log('Inventory item updated successfully');
}

async function handleEditCompletedItem(e) {
    e.preventDefault();
    
    console.log('🎯 handleEditCompletedItem called!');
    
    const getElementValue = (id) => {
        const element = document.getElementById(id);
        return element ? element.value : '';
    };
    
    const indexField = document.getElementById('editCompletedItemIndex');
    if (!indexField || indexField.value === '') {
        showNotification('Invalid item index', 'error');
        return;
    }
    
    const index = parseInt(indexField.value);
    if (index < 0 || index >= inventory.length) {
        showNotification('Invalid item index', 'error');
        return;
    }
    
    // Basic validation
    const description = getElementValue('editCompletedItemDescription');
    if (!description.trim()) {
        showNotification('Description is required', 'error');
        return;
    }
    
    // Store expanded customer groups before reload
    const expandedCustomers = getCurrentlyExpandedCustomerGroups();
    
    const statusSelect = document.getElementById('editCompletedItemStatus');
    const statusValue = statusSelect?.value || 'completed';
    const isGift = statusValue === 'gift';
    const isSold = statusValue === 'sold';
    const v2vOn = isEditCompletedItemV2vActive();
    const saleDate = getElementValue('editCompletedItemSaleDate') || getLocalISODate();

    if (isSold && !getElementValue('editCompletedItemSaleDate')) {
        showNotification('Please enter the sale date', 'error');
        return;
    }
    if (isSold && isEditCompletedItemBinActive() && getEditCompletedItemBinRegisterAmount() == null) {
        showNotification('Enter the amount received for this discounted sale', 'error');
        return;
    }

    const oldPrice = inventory[index].price;
    const newPrice = toEditablePrice(getElementValue('editCompletedItemPrice'));

    // Update the item
    inventory[index] = {
        ...inventory[index],
        description: description.trim(),
        quantity: parseInt(getElementValue('editCompletedItemQuantity')) || 1,
        price: newPrice,
        customer: applyTenantCustomerDefault(getElementValue('editCompletedItemCustomer')),
        location: getElementValue('editCompletedItemLocation'),
        notes: getElementValue('editCompletedItemNotes'),
        invoicedDate: getElementValue('editCompletedItemInvoicedDate'),
        status: isGift ? 'gift' : (statusValue === 'discontinued' ? 'discontinued' : (isSold ? 'sold' : 'completed')),
        isGift,
        v2vDiscountOnSale: v2vOn,
        photo: inventory[index].photo,
        imageData: inventory[index].imageData
    };

    if (!isGift && !isSold) {
        appendCompletedPriceHistory(inventory[index], oldPrice, newPrice);
    }

    if (isSold) {
        if (v2vOn) {
            inventory[index].lastSaleVendorDiscountPercent = V2V_VENDOR_DISCOUNT_PERCENT;
        }
        const binOn = isEditCompletedItemBinActive();
        const binAmount = getEditCompletedItemBinRegisterAmount();
        createOrUpdateSaleFromProject(index, saleDate, {
            vendorDiscountPercent: v2vOn ? V2V_VENDOR_DISCOUNT_PERCENT : 0,
            registerAmount: binOn ? binAmount : undefined
        });
    }
    
    console.log('Completed item updated:', inventory[index]);
    
    const syncChanges = syncChangesForInventoryIndex(index, isSold);
    await saveData(syncChanges.length ? { syncChanges } : {});
    loadCompletedItemsTable(); // Refresh completed items
    loadInventoryTable(); // Refresh projects table
    updateCustomerFilters();
    
    // Restore expanded customer groups after reload
    restoreExpandedCustomerGroups(expandedCustomers);
    
    // Close modal
    closeModal('editCompletedItemModal');
    
    let msg = 'Completed item updated successfully';
    if (inventory[index].status === 'gift') {
        msg = 'Saved as a gift — it will show on Projects, not in Completed';
    } else if (inventory[index].status === 'sold') {
        const listed = getProjectTotalPrice(inventory[index]);
        const binOn = isEditCompletedItemBinActive();
        const register = resolveMarkAsSoldRegisterTotal(listed, v2vOn, binOn ? getEditCompletedItemBinRegisterAmount() : null);
        msg = binOn && Number.isFinite(register)
            ? `Marked sold — $${register.toFixed(2)} toward monthly sales (discounted).`
            : v2vOn
                ? `Marked sold — $${register.toFixed(2)} toward monthly sales (V2V).`
                : 'Marked sold and sale recorded.';
        refreshSalesViews();
    }
    showNotification(msg, 'success');
    console.log('Completed item updated successfully');
}

async function handleAddCompletedItem(e) {
    e.preventDefault();
    
    console.log('🎯 handleAddCompletedItem called!');
    
    const getElementValue = (id) => {
        const element = document.getElementById(id);
        return element ? element.value : '';
    };
    
    // Basic validation
    const description = getElementValue('addCompletedItemDescription');
    if (!description.trim()) {
        showNotification('Description is required', 'error');
        return;
    }
    
    // Store expanded customer groups before reload
    const expandedCustomers = getCurrentlyExpandedCustomerGroups();

    const quantity = Math.max(1, Math.min(50, parseInt(getElementValue('addCompletedItemQuantity'), 10) || 1));
    const price = parseFloat(getElementValue('addCompletedItemPrice')) || 0;
    
    // Create new completed item (quantity expands into individual cards)
    const isGift = document.getElementById('addCompletedItemIsGift')?.checked === true;
    const newItem = {
        description: description.trim(),
        name: description.trim(),
        quantity: 1,
        price: price,
        totalValue: price,
        customer: applyTenantCustomerDefault(getElementValue('addCompletedItemCustomer')),
        invoicedDate: getElementValue('addCompletedItemInvoicedDate'),
        status: isGift ? 'gift' : 'completed',
        type: 'project',
        isGift: isGift,
        createdAt: new Date().toISOString(),
        dateAdded: new Date().toISOString(),
        dateCompleted: isGift ? undefined : new Date().toISOString()
    };

    const newItems = expandQuantityIntoIndividualRecords(newItem, quantity);
    inventory.push(...newItems);
    
    console.log(`New completed item(s): ${newItems.length}`, newItems[0]);
    
    await saveData();
    loadCompletedItemsTable(); // Refresh completed items
    loadInventoryTable(); // Refresh projects table
    updateCustomerFilters();
    
    // Restore expanded customer groups after reload
    restoreExpandedCustomerGroups(expandedCustomers);
    
    // Close modal
    closeModal('addCompletedItemModal');
    
    const msg = isGift
        ? (quantity === 1 ? 'Saved as a gift — it will show on Projects, not in Completed' : `Created ${quantity} gift cards`)
        : (quantity === 1
            ? 'Completed item added successfully'
            : `Created ${quantity} individual completed cards`);
    showNotification(msg, 'success');
    console.log('Completed item(s) added successfully');
}

async function handleEditItem(e) {
    e.preventDefault();
    
    console.log('🎯 handleEditItem called!'); // Debug log
    console.log('📋 Event:', e);
    console.log('📋 Form data:', new FormData(e.target));
    
    // Get form elements safely - define this first!
    const getElementValue = (id) => {
        const element = document.getElementById(id);
        return element ? element.value : '';
    };
    
    // Basic validation
    const description = document.getElementById('editItemDescription').value.trim();
    
    if (!description) {
        showNotification('Please fill in the description', 'error');
        return;
    }
    
    const index = parseInt(document.getElementById('editItemIndex').value);
    const quantity = parseInt(document.getElementById('editItemQuantity').value) || 1;
    const pricePerItem = parseFloat(document.getElementById('editItemPrice').value) || 0;
    const totalValue = quantity * pricePerItem;
    
    console.log('Updating item at index:', index); // Debug log
    
    // Get the new status before updating
    const newStatus = getElementValue('editItemStatus');
    const shouldCreateSale = newStatus === 'sold';
    const oldStatus = inventory[index].status;
    console.log(`🔄 Status change: ${oldStatus} → ${newStatus}`);
    
    // Store expanded customer groups before updating
    const expandedCustomers = getCurrentlyExpandedCustomerGroups();
    
    // Update the item (preserve existing image data)
    inventory[index] = {
        ...inventory[index],
        name: description, // Use description as name
        customer: applyTenantCustomerDefault(getElementValue('editItemCustomer')),
        location: getElementValue('editItemLocation') || 'Not specified',
        description: description,
        quantity: quantity,
        price: pricePerItem,
        totalValue: totalValue,
        type: getElementValue('editItemType'),
        status: newStatus,
        priority: getElementValue('editItemPriority') || 'medium',
        dueDate: getElementValue('editItemDueDate') || null,
        notes: getElementValue('editItemNotes'),
        category: getElementValue('editItemCategory'),
        supplier: getElementValue('editItemSupplier'),
        reorderPoint: parseInt(getElementValue('editItemReorderPoint')) || 0,
        tags: getElementValue('editItemTags'),
        patternLink: getElementValue('editItemPatternLink'),
        // Preserve existing image data
        photo: inventory[index].photo,
        imageData: inventory[index].imageData
    };
    
    console.log('Item updated:', inventory[index]); // Debug log
    
    if (shouldCreateSale) {
        createOrUpdateSaleFromProject(index);
    }
    
    await saveData();
    loadInventoryTable(); // Projects table
    if (typeof loadProjectsCards === 'function') {
        loadProjectsCards();
    }
    loadInventoryItemsTable(); // Inventory items table
    loadWIPTab(); // Refresh Work in Progress tab
    if (shouldCreateSale) {
        refreshSalesViews();
    }
    updateCustomerFilters();
    
    // Restore expanded customer groups after reload
    restoreExpandedCustomerGroups(expandedCustomers);
    
    console.log('About to close edit modal'); // Debug log
    
    // Close modal and clear form
    const editModal = document.getElementById('editItemModal');
    if (editModal) {
        editModal.style.display = 'none';
        // Clear the form
        document.getElementById('editItemForm').reset();
        console.log('Edit modal closed and form cleared'); // Debug log
    }
    
    showNotification('Item updated successfully!', 'success');
}

function initializeConnectionStatus() {
    const connectionStatusContainer = document.getElementById('connectionStatusContainer');
    if (connectionStatusContainer) {
        // Show connection status on localhost, hide on live site
        if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
            connectionStatusContainer.style.display = 'flex';
        } else {
            connectionStatusContainer.style.display = 'none';
        }
    }
}

async function checkConnectionStatus() {
    const statusElement = document.getElementById('connectionStatus');
    try {
        const response = await fetch('/health');
        if (response.ok) {
            statusElement.innerHTML = '<i class="fas fa-circle"></i> Connected';
            statusElement.className = 'status-indicator connected';
        } else {
            throw new Error(`Server responded with status: ${response.status} ${response.statusText}`);
        }
    } catch (error) {
        console.error('Connection check failed:', error.message);
        statusElement.innerHTML = '<i class="fas fa-circle"></i> Offline Mode';
        statusElement.className = 'status-indicator disconnected';
        // Fallback to localStorage
        loadDataFromLocalStorage();
    }
}

// Add caching to prevent repeated API calls
let lastAPILoad = 0;
const API_CACHE_DURATION = 10000; // 10 seconds cache
let isLoadingAPI = false;

function syncChangesForInventoryIndex(index, includeSale) {
    const item = inventory[index];
    if (!item) return [];
    const changes = [{ collection: 'inventory', op: 'upsert', doc: { ...item } }];
    if (includeSale) {
        const saleId = item.saleId;
        const sale = saleId ? sales.find(s => s.id === saleId) : null;
        if (sale) changes.push({ collection: 'sales', op: 'upsert', doc: { ...sale } });
    }
    return changes;
}

function showSyncConflictBanner() {
    const el = document.getElementById('syncConflictBanner');
    if (el) el.hidden = false;
}

function hideSyncConflictBanner() {
    const el = document.getElementById('syncConflictBanner');
    if (el) el.hidden = true;
}

function initStitchSyncPolling() {
    if (!window.StitchSync || window.__stitchSyncPollStarted) return;
    window.__stitchSyncPollStarted = true;
    window.StitchSync.configure({
        onConflict: () => showSyncConflictBanner(),
        onReload: async () => {
            if (window.isModifying || window.isSaving || document.querySelector('.modal[style*="display: block"]')) return;
            await loadDataFromAPI({ force: true, syncRefresh: true });
        }
    });
    document.getElementById('syncConflictReloadBtn')?.addEventListener('click', async () => {
        if (await loadDataFromAPI({ force: true, syncRefresh: true })) hideSyncConflictBanner();
    });
    document.getElementById('syncConflictDismissBtn')?.addEventListener('click', () => hideSyncConflictBanner());
    window.StitchSync.startPolling();
}

async function loadDataFromAPI(options = {}) {
    console.log('📡 loadDataFromAPI called - isLoadingAPI:', isLoadingAPI, 'lastAPILoad:', lastAPILoad, 'inventory.length:', inventory.length);

    const auth = await checkAuthStatus();
    if (!auth.authenticated) {
        applyLoginGate();
        return;
    }

    // Prevent multiple simultaneous API calls
    if (isLoadingAPI) {
        console.log('📡 API load already in progress, skipping...');
        return;
    }
    
    // Check cache
    const now = Date.now();
    if (!options.force && now - lastAPILoad < API_CACHE_DURATION && inventory.length > 0) {
        console.log('📡 Using cached API data...');
        return;
    }
    
    console.log('📡 Making fresh API calls...');
    isLoadingAPI = true;
    lastAPILoad = now;
    
    // Show loading spinner
    showLoadingSpinner('Loading data...', 'load');
    
    try {
        console.log('📡 Loading data from API...');
        const snapshotRes = await fetch('/api/snapshot', { credentials: 'include' });

        if (!snapshotRes.ok) {
            const errorText = await snapshotRes.text().catch(() => snapshotRes.statusText);
            throw new Error(`Failed to load snapshot: ${snapshotRes.status} ${errorText}`);
        }

        const snapshot = await snapshotRes.json();
        if (snapshot.meta && window.StitchSync) {
            window.StitchSync.setRevision(snapshot.meta);
        }
        inventory = snapshot.inventory || [];
        customers = snapshot.customers || [];
        sales = snapshot.sales || [];
        invoices = snapshot.invoices || [];
        if (!Array.isArray(invoices)) invoices = [];
        const serverInvoices = [...invoices];
        const localInvoices = getInvoicesFromLocalStorage();
        invoices = mergeInvoiceLists(serverInvoices, localInvoices);
        saveInvoicesToLocalStorage();
        await syncMergedInvoicesToCloud(serverInvoices, invoices);
        
        // Assign to window object for mobile cards
        window.inventory = inventory;
        window.customers = customers;
        window.sales = sales;
        // Migrate old status values
        migrateWorkInProgressStatus();
        
        console.log('✅ Data loaded from API successfully:');
        console.log('  📦 Inventory items:', inventory.length);
        console.log('  👥 Customers:', customers.length);
        console.log('  💰 Sales records:', sales.length);
        console.log('  📄 Invoices:', invoices.length);

        hideLoadingSpinner('load');
        loadData();
        updateConnectionStatus('connected');
        refreshReportsTabAfterDataLoad();
        initStitchSyncPolling();
        return true;
    } catch (error) {
        console.error('❌ API data loading failed:', error.message);
        hideLoadingSpinner('load');
        
        // Provide specific error message
        let errorMessage = 'Failed to load data';
        if (error.message && (error.message.includes('Failed to fetch') || error.message.includes('NetworkError'))) {
            errorMessage = 'Network error - check your internet connection';
        } else if (error.message && error.message.includes('401') || error.message.includes('403')) {
            errorMessage = 'Authentication required - please log in';
        } else if (error.message && error.message.includes('500')) {
            errorMessage = 'Server error - please try again in a moment';
        }
        
        showError(errorMessage, error, () => {
            loadDataFromAPI();
        });
        
        if (options.syncRefresh) return false;
        window.StitchSync?.reportConflict();
        console.log('🔄 Falling back to localStorage...');
        loadDataFromLocalStorage();
        updateConnectionStatus('disconnected');
    } finally {
        isLoadingAPI = false;
    }
}

// Migrate old "work-in-progress" status to "in-progress", and finished gifts to gift status
function migrateWorkInProgressStatus() {
    let migrated = 0;
    inventory.forEach(item => {
        if (item.status === 'work-in-progress') {
            item.status = 'in-progress';
            migrated++;
        }
        if (item.type === 'project' && item.isGift && (item.status === 'completed' || item.status === 'sold')) {
            item.status = 'gift';
            migrated++;
        }
        if (item.status === 'gift') {
            item.isGift = true;
        }
    });
    if (migrated > 0) {
        console.log(`🔄 Migrated ${migrated} item(s) to current status values`);
        // Save the migrated data
        saveData();
    }
}

function loadDataFromLocalStorage() {
    // Skip loading if we're in the middle of any data modification
    if (window.isSaving || window.isModifying) {
        console.log('🔄 Skipping loadDataFromLocalStorage - modification in progress');
        return;
    }
    
    console.log('🔄 Loading data from localStorage');
    inventory = readLocalStorageJsonForTenant('inventory') || [];
    customers = readLocalStorageJsonForTenant('customers') || [];
    sales = readLocalStorageJsonForTenant('sales') || [];
    loadInvoicesFromLocalStorage();
    
    // Assign to window object for mobile cards
    window.inventory = inventory;
    window.customers = customers;
    window.sales = sales;
    
    // Migrate old status values
    migrateWorkInProgressStatus();
    
    loadData();
}

function updateConnectionStatus(status) {
    const statusElement = document.getElementById('connectionStatus');
    if (status === 'connected') {
        statusElement.innerHTML = '<i class="fas fa-circle"></i> Connected';
        statusElement.className = 'status-indicator connected';
    } else {
        statusElement.innerHTML = '<i class="fas fa-circle"></i> Offline Mode';
        statusElement.className = 'status-indicator disconnected';
    }
}

// Clear all mobile cards to prevent cross-contamination
function clearAllMobileCards() {
    MobileCardManager.clearAll();
}

async function switchTab(tabName) {
    if (tenantConfig.enabledTabs && !tenantConfig.enabledTabs.includes(tabName)) {
        return;
    }
    // Check authentication for protected tabs
    if (!await requireAuth(tabName)) {
        return; // Authentication modal will be shown
    }
    
    // Save current filters before switching tabs
    const currentActiveTab = document.querySelector('.nav-btn.active')?.getAttribute('data-tab');
    if (currentActiveTab && currentActiveTab !== tabName) {
        saveCurrentFilters(currentActiveTab);
    }
    
    // Hide all tabs
    document.querySelectorAll('.tab-content').forEach(tab => {
        tab.classList.remove('active');
    });
    
    // Remove active class from all nav buttons
    document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    
    // Clear all mobile cards to prevent cross-contamination
    clearAllMobileCards();
    
    // Show selected tab
    const tabEl = document.getElementById(tabName);
    if (!tabEl) return;
    tabEl.classList.add('active');
    
    // Add active class to clicked button
    const tabBtn = document.querySelector(`[data-tab="${tabName}"]`);
    if (tabBtn) tabBtn.classList.add('active');
    syncMobileNavActive(tabName);
    
    // Hide bulk actions by default and move back to body
    const bulkContainer = document.getElementById('bulkActionsContainer');
    if (bulkContainer) {
        bulkContainer.style.display = 'none';
        // Move back to body if it's not already there
        if (!document.body.contains(bulkContainer)) {
            document.body.appendChild(bulkContainer);
        }
    }
    
    // Load data for the tab
    if (tabName === 'projects') {
        const mobile = isMobileLayout();
        const desktopContainer = document.getElementById('projectsCards');
        const mobileContainer = document.getElementById('mobileInventoryCards');
        if (desktopContainer) desktopContainer.style.display = mobile ? 'none' : '';
        if (mobileContainer) mobileContainer.style.display = mobile ? '' : 'none';
        if (mobile) loadMobileInventoryCards();
        else loadProjectsCards();
        // Hide pagination for projects - not needed
        const projectsPagination = document.getElementById('projectsPagination');
        if (projectsPagination) {
            projectsPagination.style.display = 'none';
        }
    } else if (tabName === 'inventory') {
        const mobile = isMobileLayout();
        const desktopContainer = document.getElementById('inventoryCards');
        const mobileContainer = document.getElementById('mobileInventoryItemsCards');
        if (desktopContainer) desktopContainer.style.display = mobile ? 'none' : '';
        if (mobileContainer) mobileContainer.style.display = mobile ? '' : 'none';
        if (mobile) loadMobileInventoryItemsCards();
        else loadInventoryCards();
        // Hide pagination for inventory - not needed
        const inventoryPagination = document.getElementById('inventoryPagination');
        if (inventoryPagination) {
            inventoryPagination.style.display = 'none';
        }
    } else if (tabName === 'customers') {
        // Load customers - use EITHER desktop cards OR mobile cards, not both
        if (isMobile()) {
            console.log('📱 Mobile detected - loading mobile customer cards only');
            loadMobileCustomerCards();
        } else {
            console.log('🖥️ Desktop detected - loading desktop customer cards only');
            loadCustomersCards();
        }
    } else if (tabName === 'wip') {
        loadWIPTab();
        // Load mobile cards for WIP
        if (isMobile()) {
            loadMobileWIPCards();
        }
    } else if (tabName === 'sales') {
        // Load sales - use EITHER desktop cards OR mobile cards, not both
        if (isMobile()) {
            console.log('📱 Mobile detected - loading mobile sales cards only');
            loadMobileSalesCards();
        } else {
            console.log('🖥️ Desktop detected - loading desktop sales cards only');
            loadSalesCards();
        }
        // Show bulk actions integrated with sales actions
        if (bulkContainer) {
            bulkContainer.style.display = 'block';
            // Move bulk actions to be integrated with existing sales actions
            const salesActions = document.querySelector('#sales .sales-actions');
            if (salesActions && !salesActions.contains(bulkContainer)) {
                salesActions.appendChild(bulkContainer);
            }
        }
        } else if (tabName === 'completed') {
            // Load completed items — restore filters after repopulating customer list so the table uses the correct selection
            populateCompletedCustomerFilter();
            restoreFilters('completed');
            loadCompletedItemsTable();
        } else if (tabName === 'reports') {
        loadReportsDashboard();
        // Show bulk actions as a separate section below report actions
        if (bulkContainer) {
            bulkContainer.style.display = 'block';
            // Move bulk actions to appear after the report actions section
            const reportsTab = document.getElementById('reports');
            const reportActions = document.querySelector('#reports .report-actions');
            if (reportsTab && reportActions && !reportsTab.contains(bulkContainer)) {
                const nextSibling = reportActions.nextSibling;
                if (nextSibling && nextSibling.parentNode === reportsTab) {
                    reportsTab.insertBefore(bulkContainer, nextSibling);
                } else {
                    reportsTab.appendChild(bulkContainer);
                }
            }
        }
    } else if (tabName === 'data') {
        if (typeof dataManager !== 'undefined' && dataManager.updateDataManagementUI) {
            dataManager.updateDataManagementUI();
        }
    }
    
    // Restore filters after loading, but never overwrite a search box the user is typing in
    setTimeout(() => {
        const typingEl = document.activeElement;
        const typingInSearch = typingEl && (
            typingEl.id === 'searchItems' ||
            typingEl.id === 'completedSearchItems' ||
            typingEl.id === 'wipSearch' ||
            typingEl.id === 'inventorySearch' ||
            typingEl.id === 'salesSearch'
        );
        if (typingInSearch) {
            saveCurrentFilters(tabName);
            return;
        }
        restoreFilters(tabName);
    }, 100);
}

// Add throttling to loadData to prevent excessive calls
let lastLoadData = 0;
const LOAD_DATA_THROTTLE = 1000; // 1 second throttle

function loadData({ force = false } = {}) {
    const now = Date.now();
    if (!force && now - lastLoadData < LOAD_DATA_THROTTLE) {
        debugLog('📊 loadData throttled, skipping...');
        return;
    }
    lastLoadData = now;
    
    debugLog('📊 Loading all data...');
    cleanCopyText();
    
    // Save current filters before reloading
    const activeTab = document.querySelector('.nav-btn.active');
    if (activeTab) {
        const tabName = activeTab.getAttribute('data-tab');
        saveCurrentFilters(tabName);
        
        // Load the appropriate view based on current active tab
        switchTab(tabName);
    } else {
        // Default to projects tab if no active tab
        switchTab('projects');
    }
    
    // Load other data that doesn't depend on current tab
    updateLocationFilters();
    updateCustomerFilters();
    updateReportFilters();
}

function cleanCopyText() {
    let hasChanges = false;
    
    inventory.forEach(item => {
        // Remove "(Copy)" from item names
        if (item.name && item.name.includes(' (Copy)')) {
            item.name = item.name.replace(' (Copy)', '');
            hasChanges = true;
        }
        
        // Remove copy notation from notes
        if (item.notes && item.notes.includes('(Copied from:')) {
            item.notes = item.notes.replace(/\s*\(Copied from:.*?\)/, '');
            hasChanges = true;
        }
        
        // Remove standalone copy notes
        if (item.notes && item.notes.startsWith('Copied from:')) {
            item.notes = '';
            hasChanges = true;
        }
    });
    
    // Save changes if any were made
    if (hasChanges) {
        saveData();
        console.log('Cleaned up copy text from existing items');
    }
}

// API Functions
const CLOUD_SAVE_KEY = 'embroidery_last_cloud_save';
const PENDING_CLOUD_SAVE_KEY = 'embroidery_pending_cloud_save';
const MEDIA_STUB_PREFIX = '__omitted_media__';
const MEDIA_SIZE_THRESHOLD = 8000;

function getAppDataSnapshot() {
    return {
        inventory: Array.isArray(inventory) ? inventory : [],
        customers: Array.isArray(customers) ? customers : [],
        sales: Array.isArray(sales) ? sales : [],
        invoices: Array.isArray(invoices) ? invoices : []
    };
}

function getAppDataItemCount() {
    const data = getAppDataSnapshot();
    return Object.values(data).reduce((sum, list) => sum + list.length, 0);
}

function isDataUrl(value) {
    return typeof value === 'string' && value.length > MEDIA_SIZE_THRESHOLD && value.startsWith('data:');
}

function isMediaStub(value) {
    return typeof value === 'string' && value.startsWith(MEDIA_STUB_PREFIX);
}

function stripHeavyMedia(value) {
    if (Array.isArray(value)) return value.map(stripHeavyMedia);
    if (value && typeof value === 'object') {
        const out = {};
        for (const [key, nested] of Object.entries(value)) {
            out[key] = isDataUrl(nested) ? `${MEDIA_STUB_PREFIX}:${nested.length}` : stripHeavyMedia(nested);
        }
        return out;
    }
    return value;
}

function itemRestoreKey(item) {
    if (!item || typeof item !== 'object') return '';
    return String(item._id || item.id || item.title || item.description || item.name || '');
}

function mergeSlimRestore(restoredList, currentList) {
    const currentByKey = new Map();
    (currentList || []).forEach(item => {
        const key = itemRestoreKey(item);
        if (key) currentByKey.set(key, item);
    });
    return (restoredList || []).map(item => {
        if (!item || typeof item !== 'object') return item;
        const current = currentByKey.get(itemRestoreKey(item));
        if (!current) return item;
        const merged = { ...item };
        for (const [key, value] of Object.entries(item)) {
            if (isMediaStub(value) && current[key]) merged[key] = current[key];
        }
        return merged;
    });
}

function formatBytes(bytes) {
    const size = Number(bytes) || 0;
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function writeLocalStorageJson(key, value) {
    const payload = typeof value === 'string' ? value : JSON.stringify(value);
    try {
        localStorage.setItem(key, payload);
        return true;
    } catch (error) {
        if (error && error.name === 'QuotaExceededError') {
            cleanupLocalStorage();
            Object.keys(localStorage)
                .filter(k => k.startsWith('backup_') && k !== 'backup_info')
                .sort()
                .slice(0, 5)
                .forEach(k => localStorage.removeItem(k));
            try {
                localStorage.setItem(key, payload);
                return true;
            } catch (retryError) {
                console.warn('localStorage still full after cleanup:', retryError.message);
                return false;
            }
        }
        console.warn('localStorage write failed:', error);
        return false;
    }
}

function getCloudSaveInfo() {
    try {
        return JSON.parse(localStorage.getItem(CLOUD_SAVE_KEY) || 'null');
    } catch (error) {
        return null;
    }
}

function getPendingCloudSave() {
    try {
        return JSON.parse(localStorage.getItem(PENDING_CLOUD_SAVE_KEY) || 'null');
    } catch (error) {
        return null;
    }
}

function markCloudSaveSuccess() {
    writeLocalStorageJson(CLOUD_SAVE_KEY, {
        timestamp: new Date().toISOString(),
        totalItems: getAppDataItemCount()
    });
    localStorage.removeItem(PENDING_CLOUD_SAVE_KEY);
    if (typeof dataManager !== 'undefined' && dataManager.updateDataManagementUI) {
        dataManager.updateDataManagementUI();
    }
}

function markCloudSavePending(reason) {
    writeLocalStorageJson(PENDING_CLOUD_SAVE_KEY, {
        timestamp: new Date().toISOString(),
        reason: reason || 'live save failed'
    });
    if (typeof dataManager !== 'undefined' && dataManager.updateDataManagementUI) {
        dataManager.updateDataManagementUI();
    }
}

async function retryPendingCloudSave(source = 'auto') {
    if (window.isSaving) return;
    const pending = getPendingCloudSave();
    if (!pending) return;
    try {
        const status = await checkAuthStatus();
        if (!status.authenticated) return;
        console.log('☁️ Retrying pending live save from', source);
        await saveData();
    } catch (error) {
        console.warn('Pending live save retry failed:', error);
    }
}

async function saveDataToAPI() {
    console.log('🌐 saveDataToAPI() called');
    console.log('🌐 isSaving:', window.isSaving, 'isModifying:', window.isModifying);

    const payload = {
        baseRevision: window.StitchSync.writableRevision(),
        inventory: Array.isArray(inventory) ? inventory : [],
        customers: Array.isArray(customers) ? customers : [],
        sales: Array.isArray(sales) ? sales : [],
        invoices: Array.isArray(invoices) ? invoices : []
    };

    const response = await fetch('/api/snapshot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload)
    });

    if (response.status === 409) {
        const body = await response.json().catch(() => ({}));
        window.StitchSync.reportConflict(body.meta);
        throw Object.assign(new Error('Shared data changed. Reload before saving.'), { status: 409 });
    }

    if (!response.ok) {
        const errorText = await response.text().catch(() => response.statusText);
        const message = `Failed to save snapshot: ${response.status} ${errorText}`;
        if (response.status === 401 || response.status === 403) {
            throw new Error('Authentication required - please log in again');
        }
        if (response.status === 413) {
            throw new Error('Data is too large to upload in one request');
        }
        if (response.status >= 500) {
            throw new Error('Server error while saving data');
        }
        if (/Failed to fetch|NetworkError/i.test(errorText)) {
            throw new Error(navigator.onLine
                ? 'Could not reach the live site while saving'
                : 'Network error - check your internet connection');
        }
        throw new Error(message);
    }

    const result = await response.json().catch(() => ({}));
    if (result.meta && window.StitchSync) {
        window.StitchSync.setRevision(result.meta);
    }
    console.log('✅ Data saved to API successfully (snapshot)');
}

async function saveDataToLocalStorage() {
    const snapshot = getAppDataSnapshot();
    const writeAll = (data) => {
        const ok = [
            writeLocalStorageJson(tenantDataStorageKey('inventory'), data.inventory),
            writeLocalStorageJson(tenantDataStorageKey('customers'), data.customers),
            writeLocalStorageJson(tenantDataStorageKey('sales'), data.sales)
        ].every(Boolean);
        saveInvoicesToLocalStorage();
        localStorage.setItem('lastDataSave', Date.now().toString());
        return ok;
    };

    if (writeAll(snapshot)) {
        console.log('Data saved to localStorage successfully');
        return;
    }

    console.warn('Full localStorage save failed, retrying without large photos');
    if (writeAll(stripHeavyMedia(snapshot))) {
        console.log('Data saved to localStorage without large photos');
        return;
    }

    throw new Error('This browser is out of storage space');
}

function cleanupLocalStorage() {
    try {
        console.log('🧹 Cleaning up localStorage...');
        
        // Remove old backup data
        const keysToRemove = [];
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && (key.includes('backup') || key.includes('temp') || key.includes('old')) &&
                key !== CLOUD_SAVE_KEY && key !== PENDING_CLOUD_SAVE_KEY && key !== 'backup_info') {
                keysToRemove.push(key);
            }
        }
        
        keysToRemove.forEach(key => {
            localStorage.removeItem(key);
            console.log(`Removed old data: ${key}`);
        });
        
        // Clear any large photo data that might be taking up space
        const inventoryData = localStorage.getItem(tenantDataStorageKey('inventory'))
            || localStorage.getItem(LEGACY_TENANT_STORAGE_KEYS.inventory);
        if (inventoryData) {
            try {
                const inventory = JSON.parse(inventoryData);
                let hasLargePhotos = false;
                
                inventory.forEach(item => {
                    if (item.photo && item.photo.dataUrl && item.photo.dataUrl.length > 100000) {
                        // Remove large photo data
                        item.photo = { ...item.photo, dataUrl: null };
                        hasLargePhotos = true;
                    }
                });
                
                if (hasLargePhotos) {
                    localStorage.setItem(tenantDataStorageKey('inventory'), JSON.stringify(inventory));
                    console.log('Removed large photo data to free up space');
                }
            } catch (e) {
                console.log('Could not clean inventory data');
            }
        }
        
        console.log('✅ LocalStorage cleanup completed');
    } catch (error) {
        console.error('❌ Cleanup failed:', error);
    }
}

async function saveData(options = {}) {
    // Prevent multiple simultaneous saves
    if (window.isSaving) {
        console.log('💾 Save already in progress, skipping');
        return;
    }
    
    console.log('💾 saveData() called');
    
    // Set flags to prevent storage events from interfering
    window.isSaving = true;
    window.isModifying = true;
    console.log('💾 Set isSaving = true, isModifying = true');
    
    // Show loading spinner
    showLoadingSpinner('Saving data...', 'save');
    
    // Validate data before saving
    if (!validateDataIntegrity()) {
        console.error('Data validation failed, skipping save');
        hideLoadingSpinner('save');
        showError('Data validation failed', new Error('Please refresh and try again'));
        window.isSaving = false;
        window.isModifying = false;
        return;
    }
    
    try {
        const status = await checkAuthStatus();
        if (!status.authenticated) {
            hideLoadingSpinner('save');
            promptLoginRequired('Log in to save changes.', 'save changes');
            window.isSaving = false;
            window.isModifying = false;
            return;
        }

        if (options.syncChanges?.length && window.StitchSync) {
            try {
                await window.StitchSync.savePatch(options.syncChanges);
                try { await saveDataToLocalStorage(); } catch (_) { /* non-fatal */ }
                markCloudSaveSuccess();
                hideLoadingSpinner('save');
                showNotification('Changes synced', 'success');
                window.isSaving = false;
                window.isModifying = false;
                setTimeout(() => {
                    window.isModifying = false;
                }, 500);
                return;
            } catch (patchErr) {
                if (patchErr.status === 409) {
                    hideLoadingSpinner('save');
                    window.isSaving = false;
                    window.isModifying = false;
                    return;
                }
                throw patchErr;
            }
        }

        await saveDataToAPI();
        try { await saveDataToLocalStorage(); } catch (_) { /* non-fatal */ }
        markCloudSaveSuccess();
        console.log('✅ Data saved to API successfully');
        hideLoadingSpinner('save');
        showNotification('Data saved to the live site', 'success');
    } catch (error) {
        console.error('❌ API save failed, falling back to localStorage:', error);
        try {
            await saveDataToLocalStorage();
            hideLoadingSpinner('save');
            const message = error.message || '';
            const needsLogin = /401|403|Auth/i.test(message);
            if (needsLogin) {
                promptLoginRequired('Log in to copy this save to the live site', 'save to the live site');
            }
            markCloudSavePending(message || 'live save failed');
            const notify = needsLogin
                ? 'Saved on this device. Log in to copy it to the live site.'
                : (!navigator.onLine
                    ? 'Saved on this device. It will retry the live site when you reconnect.'
                    : `Saved on this device. Live site was not updated: ${message}`);
            showNotification(notify, 'warning');
            // Do NOT reload from the cloud here — that would hide local-only items from the UI.
            window.isSaving = false;
            window.isModifying = false;
            return;
        } catch (localError) {
            hideLoadingSpinner('save');
            showError('Failed to save data', localError, () => {
                saveData();
            });
            window.isSaving = false;
            window.isModifying = false;
            return;
        }
    }
    
    // Clear the flags after a delay to allow storage events to resume
    setTimeout(() => {
        console.log('💾 Clearing isSaving and isModifying flags');
        window.isSaving = false;
        window.isModifying = false;
        // Trigger synchronization for both desktop and mobile views
        synchronizeViews();
    }, 1000); // Reduced delay to 1 second
}

/**
 * Merge items that exist only in this browser (memory and/or localStorage)
 * into MongoDB/cloud. Recovers projects added while not truly logged in.
 */
function mergeLocalOnlyRecords(stored, memory, fingerprintFn) {
    const byKey = new Map();
    const addCandidate = (item) => {
        if (!item || typeof item !== 'object') return;
        const key = fingerprintFn(item);
        if (!key) return;
        if (!byKey.has(key)) byKey.set(key, item);
    };
    (stored || []).forEach(addCandidate);
    (memory || []).forEach(addCandidate);
    return [...byKey.values()];
}

function inventoryFingerprint(item) {
    const id = String(item._id || '');
    const name = ((item.description || item.name || '') + '').trim().toLowerCase();
    const when = item.dateAdded || item.createdAt || '';
    const key = id || `${name}|${when}|${item.quantity || 1}|${item.status || ''}|${item.customer || ''}`;
    return key === '|||1||' ? '' : key;
}

function customerFingerprint(item) {
    const name = ((item.name || item.customer || '') + '').trim().toLowerCase();
    const when = item.dateAdded || item.createdAt || '';
    return name ? `${name}|${when}|${item.contact || ''}` : '';
}

function saleFingerprint(item) {
    const id = String(item.id || '');
    if (id) return `id:${id}`;
    const when = item.dateSold || '';
    const name = ((item.itemName || '') + '').trim().toLowerCase();
    const amt = item.listedPrice || item.netAmount || item.salePrice || 0;
    return name ? `${name}|${when}|${amt}|${item.customer || ''}` : '';
}

async function syncLocalOnlyInventoryToCloud() {
    const storedInventory = readLocalStorageJsonForTenant('inventory') || [];
    const storedCustomers = readLocalStorageJsonForTenant('customers') || [];
    const storedSales = readLocalStorageJsonForTenant('sales') || [];

    const memoryInventory = [
        ...(Array.isArray(inventory) ? inventory : []),
        ...(Array.isArray(window.inventory) ? window.inventory : [])
    ];
    const memoryCustomers = [
        ...(Array.isArray(customers) ? customers : []),
        ...(Array.isArray(window.customers) ? window.customers : [])
    ];
    const memorySales = [
        ...(Array.isArray(sales) ? sales : []),
        ...(Array.isArray(window.sales) ? window.sales : [])
    ];

    const invCandidates = mergeLocalOnlyRecords(storedInventory, memoryInventory, inventoryFingerprint);
    const custCandidates = mergeLocalOnlyRecords(storedCustomers, memoryCustomers, customerFingerprint);
    const saleCandidates = mergeLocalOnlyRecords(storedSales, memorySales, saleFingerprint);

    if (invCandidates.length === 0 && custCandidates.length === 0 && saleCandidates.length === 0) {
        return 0;
    }

    try {
        const res = await fetch('/api/snapshot', { credentials: 'include' });
        if (!res.ok) {
            throw new Error(`Failed to load cloud snapshot: ${res.status}`);
        }
        const cloud = await res.json();
        const cloudInv = Array.isArray(cloud.inventory) ? cloud.inventory : [];
        const cloudCust = Array.isArray(cloud.customers) ? cloud.customers : [];
        const cloudSales = Array.isArray(cloud.sales) ? cloud.sales : [];

        const cloudInvIds = new Set(cloudInv.map(i => String(i._id || '')));
        const cloudInvFp = new Set(cloudInv.map(inventoryFingerprint).filter(Boolean));
        const missingInv = invCandidates.filter(i => {
            const id = String(i._id || '');
            if (id && cloudInvIds.has(id)) return false;
            const fp = inventoryFingerprint(i);
            return fp && !cloudInvFp.has(fp);
        });

        const cloudCustFp = new Set(cloudCust.map(customerFingerprint).filter(Boolean));
        const missingCust = custCandidates.filter(c => {
            const fp = customerFingerprint(c);
            return fp && !cloudCustFp.has(fp);
        });

        const cloudSaleIds = new Set(cloudSales.map(s => String(s.id || '')));
        const cloudSaleFp = new Set(cloudSales.map(saleFingerprint).filter(Boolean));
        const missingSales = saleCandidates.filter(s => {
            const id = String(s.id || '');
            if (id && cloudSaleIds.has(id)) return false;
            const fp = saleFingerprint(s);
            return fp && !cloudSaleFp.has(fp);
        });

        const totalMissing = missingInv.length + missingCust.length + missingSales.length;
        if (totalMissing === 0) {
            console.log('☁️ No local-only records to sync');
            return 0;
        }

        if (window.StitchSync.writableRevision() !== cloud.meta?.revision) {
            window.StitchSync.reportConflict(cloud.meta);
            throw new Error('Shared data changed. Reload before syncing local records.');
        }
        inventory = [...cloudInv, ...missingInv];
        customers = [...cloudCust, ...missingCust];
        sales = [...cloudSales, ...missingSales];
        window.inventory = inventory;
        window.customers = customers;
        window.sales = sales;

        window.isSaving = true;
        window.isModifying = true;
        await saveDataToAPI();
        await saveDataToLocalStorage();
        window.isSaving = false;
        window.isModifying = false;
        markCloudSaveSuccess();

        if (typeof loadProjectsCards === 'function') loadProjectsCards();
        if (typeof loadCompletedItemsTable === 'function') loadCompletedItemsTable();
        if (typeof loadWIPTab === 'function') loadWIPTab();
        if (typeof updateDashboardStats === 'function') updateDashboardStats();
        if (typeof refreshSalesViews === 'function') refreshSalesViews();

        showNotification(
            `Synced ${totalMissing} local-only record(s) to the cloud (${missingInv.length} items, ${missingCust.length} customers, ${missingSales.length} sales)`,
            'success'
        );
        return totalMissing;
    } catch (err) {
        console.error('Local→cloud inventory sync failed:', err);
        const needsLogin = /401|403|Auth/i.test(err.message || '');
        showNotification(
            needsLogin
                ? 'Log in first, then use Push local-only items to cloud'
                : 'Could not sync local-only items — try again after logging in',
            'warning'
        );
        if (needsLogin) {
            promptLoginRequired('Log in to sync local items to the cloud', 'sync local items');
        }
        window.isSaving = false;
        window.isModifying = false;
        return 0;
    }
}

async function pushLocalOnlyItemsToCloudFromUI() {
    const ok = await requireAuthentication('sync local items to the cloud');
    if (!ok) return;

    showLoadingSpinner('Checking for local-only items...', 'local-sync');
    try {
        const n = await syncLocalOnlyInventoryToCloud();
        if (n === 0) {
            showNotification('Nothing local-only to push — browser and cloud already match', 'info');
        }
    } finally {
        hideLoadingSpinner('local-sync');
    }
}

function validateDataIntegrity() {
    try {
        // Validate inventory data
        if (!Array.isArray(inventory)) {
            console.error('Inventory is not an array');
            return false;
        }
        
        // Validate customers data
        if (!Array.isArray(customers)) {
            console.error('Customers is not an array');
            return false;
        }
        
        // Validate sales data
        if (!Array.isArray(sales)) {
            console.error('Sales is not an array');
            return false;
        }
        
        // Validate invoices data
        if (!Array.isArray(invoices)) {
            console.error('Invoices is not an array');
            return false;
        }
        
        // Check for corrupted image data
        const allData = [...inventory];
        for (const item of allData) {
            if (item.imageData) {
                if (typeof item.imageData === 'string') {
                    // Check if it's a valid base64 data URL
                    if (!item.imageData.startsWith('data:image/') || item.imageData.length < 100) {
                        console.warn('Invalid image data found, removing:', item.name || item.title);
                        delete item.imageData;
                    }
                }
            }
        }
        
        return true;
    } catch (error) {
        console.error('Data validation error:', error);
        return false;
    }
}

function synchronizeViews(options) {
    // Skip synchronization if we're in the middle of any data modification
    if (window.isSaving || window.isModifying) {
        console.log('🔄 Skipping synchronizeViews - modification in progress');
        return;
    }
    
    console.log('🔄 Synchronizing views');
    // Render the current tab in the appropriate layout.
    loadData(options);
    
    // Note: Mobile card refreshes are handled within the individual load functions
    // (loadInventoryTable, loadWIPTab, etc.) so we don't need to call them separately
}

function setupViewSynchronization() {
  let lastMobileLayout = isMobileLayout();

  const onLayoutChange = () => {
    lastMobileLayout = isMobileLayout();
    document.documentElement.classList.toggle('layout-mobile', lastMobileLayout);
    document.documentElement.classList.toggle('layout-desktop', !lastMobileLayout);
    synchronizeViews({ force: true });
  };

  const mql = getMobileLayoutMediaQuery();
  if (mql && typeof mql.addEventListener === 'function') {
    mql.addEventListener('change', onLayoutChange);
  } else if (mql && typeof mql.addListener === 'function') {
    mql.addListener(onLayoutChange);
  }
  document.documentElement.classList.toggle('layout-mobile', lastMobileLayout);
  document.documentElement.classList.toggle('layout-desktop', !lastMobileLayout);

  let resizeTimeout;
  window.addEventListener('resize', function() {
    clearTimeout(resizeTimeout);
    resizeTimeout = setTimeout(() => {
      if (isMobileLayout() !== lastMobileLayout) {
        onLayoutChange();
      } else {
        synchronizeViews();
      }
    }, 250);
  });
    
    // Set up periodic data refresh to catch changes from other tabs/windows
    setInterval(() => {
        // Skip refresh if we're in the middle of any data modification
        if (window.isSaving || window.isModifying) {
            console.log('🔄 Skipping periodic refresh - modification in progress');
            return;
        }
        
        // Check if data has changed by comparing localStorage timestamps
        const lastSaved = localStorage.getItem('lastDataSave');
        const currentTime = Date.now();
        
        if (lastSaved && (currentTime - parseInt(lastSaved)) < 5000) {
            // Data was recently saved, refresh views
            console.log('🔄 Periodic refresh triggered');
            synchronizeViews();
        }
    }, 3000); // Check every 3 seconds
    
    // Listen for storage changes from other tabs
    window.addEventListener('storage', function(e) {
        if (e.key && e.key.startsWith('embroidery')) {
            // Data was updated in another tab, refresh current view
            console.log('🔄 Data changed in another tab, refreshing...');
            console.log('🔄 isSaving:', window.isSaving, 'isModifying:', window.isModifying);
            setTimeout(() => {
                // Only refresh if we're not in the middle of any data modification
                if (!window.isSaving && !window.isModifying) {
                    console.log('🔄 Proceeding with data refresh from storage event');
                    loadDataFromLocalStorage();
                    synchronizeViews();
                } else {
                    console.log('🔄 Skipping data refresh - modification in progress');
                }
            }, 100);
        }
    });
    
    // Listen for focus events to refresh when user returns to tab (with throttling)
    let lastFocusRefresh = 0;
    const FOCUS_REFRESH_INTERVAL = 30000; // 30 seconds minimum between refreshes
    
    window.addEventListener('focus', function() {
        const now = Date.now();
        if (now - lastFocusRefresh > FOCUS_REFRESH_INTERVAL) {
            lastFocusRefresh = now;
            // Only refresh if data is empty or very old
            if (!inventory || inventory.length === 0 || !customers || customers.length === 0) {
        loadDataFromAPI().catch(() => {
            loadDataFromLocalStorage();
        });
            }
        }
    });
}

// Update status options based on item type
// Old helper functions removed - now using direct field visibility control

function updateStatusOptions() {
    const typeSelect = document.getElementById('itemType');
    const categorySelect = document.getElementById('itemCategory');
    const projectFields = document.getElementById('projectFields');
    const modalTitle = document.getElementById('addItemModalTitle');
    const submitButton = document.querySelector('#addItemForm button[type="submit"]');
    
    const inventoryFields = document.getElementById('inventoryFields');
    
    if (typeSelect.value === 'inventory') {
        // Show inventory fields, hide project fields
        if (inventoryFields) inventoryFields.style.display = 'block';
        if (projectFields) projectFields.style.display = 'none';
        
        // Inventory categories
        categorySelect.innerHTML = `
            <option value="">Select Category</option>
            <option value="kits">Kits</option>
            <option value="hoops">Hoops</option>
            <option value="fabric">Fabric</option>
            <option value="thread">Thread</option>
            <option value="supplies">Other Supplies</option>
        `;
        modalTitle.textContent = 'Add New Inventory Item';
        if (submitButton) submitButton.textContent = 'Add Item';
        const igInv = document.getElementById('itemIsGift');
        if (igInv) {
            igInv.checked = false;
            applyGiftRestrictionsToProjectStatusSelect('itemProjectStatus', false);
        }
    } else if (typeSelect.value === 'project') {
        // Hide inventory fields, show project fields
        if (inventoryFields) inventoryFields.style.display = 'none';
        if (projectFields) projectFields.style.display = 'block';
        
        // Project categories
        categorySelect.innerHTML = `
            <option value="">Select Category</option>
            <option value="hoop">Hoop</option>
            <option value="clothing">Clothing</option>
            <option value="custom">Custom</option>
            <option value="gift">Gift</option>
            <option value="home-decor">Home Decor</option>
            <option value="accessories">Accessories</option>
            <option value="other">Other</option>
        `;
        modalTitle.textContent = 'Add New Project';
        if (submitButton) submitButton.textContent = 'Add Project';
        const ig = document.getElementById('itemIsGift');
        applyGiftRestrictionsToProjectStatusSelect('itemProjectStatus', !!(ig && ig.checked));
    }
}

// Update edit status options based on item type
function updateEditStatusOptions() {
    // Try both project and inventory elements
    const projectTypeSelect = document.getElementById('editProjectType');
    const projectStatusSelect = document.getElementById('editProjectStatus');
    // const projectCategorySelect = document.getElementById('editProjectCategory'); // Field removed
    
    const inventoryTypeSelect = document.getElementById('editInventoryType');
    const inventoryStatusSelect = document.getElementById('editInventoryStatus');
    // const inventoryCategorySelect = document.getElementById('editInventoryCategory'); // Field removed
    
    // Determine which modal is active
    let typeSelect, statusSelect, categorySelect;
    if (projectTypeSelect && projectStatusSelect) {
        typeSelect = projectTypeSelect;
        statusSelect = projectStatusSelect;
        categorySelect = null; // Category field removed
    } else if (inventoryTypeSelect && inventoryStatusSelect) {
        typeSelect = inventoryTypeSelect;
        statusSelect = inventoryStatusSelect;
        categorySelect = null; // Category field removed
    } else {
        console.warn('updateEditStatusOptions: Required elements not found');
        return;
    }
    
    console.log('updateEditStatusOptions called, typeSelect.value:', typeSelect.value); // Debug log
    
    const inventoryFields = document.getElementById('editInventoryFields');
    
    if (typeSelect.value === 'inventory') {
        // Show inventory fields, hide project fields
        if (inventoryFields) inventoryFields.style.display = 'block';
        if (projectFields) projectFields.style.display = 'none';
        
        // Inventory status options
        statusSelect.innerHTML = `
            <option value="available">Available</option>
            <option value="low-stock">Low Stock</option>
            <option value="out-of-stock">Out of Stock</option>
        `;
        // Inventory categories
        categorySelect.innerHTML = `
            <option value="">Select Category</option>
            <option value="kits">Kits</option>
            <option value="hoops">Hoops</option>
            <option value="fabric">Fabric</option>
            <option value="thread">Thread</option>
            <option value="supplies">Other Supplies</option>
        `;
        modalTitle.textContent = 'Edit Inventory Item';
        submitButton.textContent = 'Update Inventory Item';
    } else if (typeSelect.value === 'project') {
        // Hide inventory fields, show project fields
        if (inventoryFields) {
            inventoryFields.style.display = 'none';
            console.log('Hiding inventory fields');
        }
        if (projectFields) {
            projectFields.style.display = 'block';
            console.log('Showing project fields');
        }
        
        // Project status options
        const previousStatus = statusSelect.value;
        statusSelect.innerHTML = `
            <option value="pending">Pending</option>
            <option value="in-progress">In Progress</option>
            <option value="completed">Completed</option>
            <option value="gift">Gift</option>
            <option value="sold">Sold</option>
        `;
        if (previousStatus) statusSelect.value = previousStatus;
        const editGift = document.getElementById('editProjectIsGift');
        applyGiftRestrictionsToProjectStatusSelect(statusSelect.id, !!(editGift && editGift.checked));
        // Project categories
        categorySelect.innerHTML = `
            <option value="">Select Category</option>
            <option value="hoop">Hoop</option>
            <option value="clothing">Clothing</option>
            <option value="custom">Custom</option>
            <option value="gift">Gift</option>
            <option value="home-decor">Home Decor</option>
            <option value="accessories">Accessories</option>
            <option value="other">Other</option>
        `;
        modalTitle.textContent = 'Edit Project';
        submitButton.textContent = 'Update Project';
    }
    
    // Hide/show fields based on status for completed items
    const currentStatus = statusSelect.value;
    const fieldPrefix = typeSelect.value === 'inventory' ? 'editInventory' : 'editProject';
    
    const fieldsToHide = [
        `${fieldPrefix}DueDate`,
        `${fieldPrefix}Priority`, 
        `${fieldPrefix}Tags`,
        `${fieldPrefix}PatternLink`
    ];
    
    fieldsToHide.forEach(fieldId => {
        const fieldElement = document.getElementById(fieldId);
        if (fieldElement) {
            const formGroup = fieldElement.closest('.form-group');
            if (formGroup) {
                formGroup.style.display = currentStatus === 'completed' ? 'none' : 'block';
            }
        }
    });
}

// Update table headers based on view mode
function updateTableHeaders(showDetailed = false) {
    const headerRow = document.getElementById('projectsTableHeader');
    if (!headerRow) return;
    
    if (showDetailed) {
        // Full detailed view for editing
        headerRow.innerHTML = `
            <th>Project</th>
            <th>Category</th>
            <th>Qty</th>
            <th>Status</th>
            <th>Due Date</th>
            <th>Notes</th>
            <th>Link</th>
            <th>Actions</th>
        `;
    } else {
        // Simplified home view
        headerRow.innerHTML = `
            <th>Project</th>
            <th>Status</th>
            <th>Due Date</th>
            <th>Actions</th>
        `;
    }
}

// Toggle between simplified and detailed view
let isDetailedView = false;
function toggleDetailedView() {
    isDetailedView = !isDetailedView;
    const toggleBtn = document.getElementById('toggleViewBtn');
    
    if (isDetailedView) {
        toggleBtn.innerHTML = '<i class="fas fa-eye-slash"></i> Simple View';
        toggleBtn.classList.remove('btn-outline');
        toggleBtn.classList.add('btn-primary');
    } else {
        toggleBtn.innerHTML = '<i class="fas fa-list"></i> Detailed View';
        toggleBtn.classList.remove('btn-primary');
        toggleBtn.classList.add('btn-outline');
    }
    
    // Reload the table with the new view mode
    loadInventoryTable(isDetailedView);
}

// Projects Management (Customer Work)
function loadInventoryTable(showDetailed = false) {
    // This function is deprecated - projects now use cards
    // Check if we're on the projects tab and load cards instead
    const activeTab = document.querySelector('.nav-btn.active');
    if (activeTab && activeTab.getAttribute('data-tab') === 'projects') {
        loadProjectsCards();
        return;
    }
    
    // For other tabs, this is a no-op since we use cards now
    console.log('loadInventoryTable called - using card layout instead');
    return;
    
    // Update table headers based on view mode
    updateTableHeaders(showDetailed);
    
    // Filter for projects only (not inventory items)
    const projectItems = inventory.filter(item => item.type === 'project' || !item.type);
    
    // Group items by customer
    const groupedItems = {};
    projectItems.forEach((item, filteredIndex) => {
        const customer = item.customer || 'No Customer';
        if (!groupedItems[customer]) {
            groupedItems[customer] = [];
        }
        // Find the original inventory index by comparing _id or name
        let originalIndex = inventory.findIndex(invItem => invItem === item);
        if (originalIndex === -1) {
            // Fallback: find by _id or name if reference comparison fails
            originalIndex = inventory.findIndex(invItem => 
                (invItem._id && item._id && invItem._id === item._id) || 
                (invItem.name === item.name && invItem.dateAdded === item.dateAdded)
            );
        }
        groupedItems[customer].push({ item, index: originalIndex });
    });
    
    // Sort customers alphabetically, with "No Customer" at the end
    const sortedCustomers = Object.keys(groupedItems).sort((a, b) => {
        if (a === 'No Customer') return 1;
        if (b === 'No Customer') return -1;
        return a.localeCompare(b);
    });
    
    sortedCustomers.forEach(customer => {
        const customerItems = groupedItems[customer];
        
        // Skip customers with no projects (shouldn't happen but safety check)
        if (!customerItems || customerItems.length === 0) {
            return;
        }
        
        // Create customer header row
        const headerRow = document.createElement('tr');
        headerRow.className = 'customer-header';
        headerRow.setAttribute('data-customer', customer);
        headerRow.onclick = () => toggleCustomerGroup(customer);
        
        // Calculate customer stats
        const totalProjects = customerItems.length;
        const inventoryCount = customerItems.filter(({ item }) => item.status === 'inventory').length;
        const pendingCount = customerItems.filter(({ item }) => item.status === 'pending').length;
        const inProgressCount = customerItems.filter(({ item }) => item.status === 'in-progress').length;
        const completedCount = customerItems.filter(({ item }) => item.status === 'completed').length;
        const giftCount = customerItems.filter(({ item }) => item.status === 'gift').length;
        const soldCount = customerItems.filter(({ item }) => item.status === 'sold').length;
        
        const colspan = showDetailed ? 8 : 4;
        const giftStat = giftCount > 0 ? `, ${giftCount} gift` : '';
        headerRow.innerHTML = `
            <td colspan="${colspan}">
                <div class="customer-header-content">
                    <i class="fas fa-chevron-right customer-toggle"></i>
                    <strong>${customer}</strong>
                    <span class="customer-stats">
                        ${totalProjects} project${totalProjects !== 1 ? 's' : ''} 
                        (${pendingCount} pending, ${inProgressCount} in progress, ${completedCount} completed${giftStat}, ${soldCount} sold)
                    </span>
                </div>
            </td>
        `;
        tbody.appendChild(headerRow);
        
        // Hide pagination completely - not needed for projects
        const paginationContainer = document.getElementById('projectsPagination');
        if (paginationContainer) {
            paginationContainer.style.display = 'none';
        }
    
    // Add individual project rows for this customer directly to the tbody
    customerItems.forEach(({ item, index }) => {
            const projectRow = document.createElement('tr');
            projectRow.className = 'project-row';
            
            // Add data attributes for filtering
            if (item.dueDate) {
                projectRow.dataset.dueDate = item.dueDate;
            }
            if (item.dateAdded) {
                projectRow.dataset.dateAdded = item.dateAdded;
            }
            if (item.priority) {
                projectRow.dataset.priority = item.priority;
            }
            
            // Format due date with urgency styling
            const dueDate = item.dueDate ? new Date(item.dueDate).toLocaleDateString() : '';
            const today = new Date();
            const dueDateObj = item.dueDate ? new Date(item.dueDate) : null;
            const isOverdue = dueDateObj && dueDateObj < today && item.status !== 'completed' && item.status !== 'sold' && item.status !== 'gift';
            const isDueSoon = dueDateObj && dueDateObj <= new Date(today.getTime() + 3 * 24 * 60 * 60 * 1000) && item.status !== 'completed' && item.status !== 'sold' && item.status !== 'gift';
            
            const dueDateClass = isOverdue ? 'due-date-overdue' : isDueSoon ? 'due-date-soon' : '';
            
            // Create pattern link button if link exists
            const patternLinkButton = item.patternLink ? 
                `<button class="btn btn-link" onclick="window.open('${item.patternLink}', '_blank')" title="Open Pattern">
                    <i class="fas fa-external-link-alt"></i> Pattern
                </button>` : 
                '<span class="text-muted"></span>';
            
            // Create quick action buttons based on current status
            let quickActions = '';
            const giftProject = item.type === 'project' && item.isGift;
            const markSoldDisabled = item.status === 'sold' || giftProject;
            if (item.status === 'inventory') {
                quickActions = `
                    <button class="btn btn-sm btn-primary" onclick="quickStatusChange(${index}, 'pending')" title="Start Project">
                        <i class="fas fa-play"></i>
                    </button>
                `;
            } else if (item.status === 'pending') {
                quickActions = `
                    <button class="btn btn-sm btn-primary" onclick="quickStatusChange(${index}, 'in-progress')" title="Start Work">
                        <i class="fas fa-play"></i>
                    </button>
                `;
            } else if (item.status === 'in-progress') {
                const doneStatus = giftProject ? 'gift' : 'completed';
                const doneTitle = giftProject ? 'Mark as Gift' : 'Mark Complete';
                quickActions = `
                    <button class="btn btn-sm btn-success" onclick="quickStatusChange(${index}, '${doneStatus}')" title="${doneTitle}">
                        <i class="fas fa-check"></i>
                    </button>
                `;
            } else if (item.status === 'completed') {
                quickActions = giftProject ? '' : `
                    <button class="btn btn-sm btn-info" onclick="quickStatusChange(${index}, 'sold')" title="Mark as Sold">
                        <i class="fas fa-dollar-sign"></i>
                    </button>
                `;
            }

            // Truncate notes for display
            const notes = item.notes || '';
            const truncatedNotes = notes.length > 30 ? notes.substring(0, 30) + '...' : notes;
            const notesDisplay = notes ? `<span title="${notes}">${truncatedNotes}</span>` : '<span class="text-muted"></span>';

            // Create category and tags display
            const categoryDisplay = item.category ? `<span class="category-badge category-${item.category}">${item.category}</span>` : '<span class="text-muted"></span>';
            const tags = item.tags ? item.tags.split(',').map(tag => tag.trim()).filter(tag => tag) : [];
            const tagsDisplay = tags.length > 0 ? 
                `<div class="tags-container">${tags.map(tag => `<span class="tag">${tag}</span>`).join('')}</div>` : 
                '<span class="text-muted"></span>';

            // Format type display
            const typeDisplay = item.type === 'inventory' ? 'Inventory' : 'Project';
            const typeClass = item.type === 'inventory' ? 'type-inventory' : 'type-project';
            
            if (showDetailed) {
                // Full detailed view for editing
                projectRow.innerHTML = `
                    <td class="project-name"><strong>${item.name}</strong></td>
                    <td class="project-category">${categoryDisplay}</td>
                    <td class="project-quantity"><span class="quantity-badge">${item.quantity || 1}</span></td>
                    <td class="project-status">
                        <span class="status-badge status-${item.status}">${item.status}</span>
                        <div class="quick-actions">${quickActions}</div>
                    </td>
                    <td class="project-due-date"><span class="due-date ${dueDateClass}">${dueDate}</span></td>
                    <td class="project-notes">${notesDisplay}</td>
                    <td class="project-pattern">${patternLinkButton}</td>
                    <td class="project-actions">
                        <div class="action-buttons">
                            <button class="btn btn-secondary" onclick="editProject(${index})" title="Edit Project">
                                <i class="fas fa-edit"></i>
                            </button>
                            <button class="btn btn-info" onclick="copyItem(${index})" title="Copy Item">
                                <i class="fas fa-copy"></i>
                            </button>
                            <button class="btn btn-success" onclick="markAsSold(${index})" ${markSoldDisabled ? 'disabled' : ''} title="${giftProject ? 'Gift project (not sold)' : 'Mark as Sold'}">
                                <i class="fas fa-check"></i>
                            </button>
                            <button class="btn btn-danger" onclick="deleteItem(${index})" title="Delete Item">
                                <i class="fas fa-trash"></i>
                            </button>
                        </div>
                    </td>
                `;
            } else {
                // Simplified home view
                projectRow.innerHTML = `
                    <td class="project-name"><strong>${item.name}</strong></td>
                    <td class="project-status">
                        <span class="status-badge status-${item.status}">${item.status}</span>
                        <div class="quick-actions">${quickActions}</div>
                    </td>
                    <td class="project-due-date"><span class="due-date ${dueDateClass}">${dueDate}</span></td>
                    <td class="project-actions">
                        <div class="action-buttons">
                            <button class="btn btn-secondary" onclick="editProject(${index})" title="Edit Project">
                                <i class="fas fa-edit"></i>
                            </button>
                            <button class="btn btn-info" onclick="copyItem(${index})" title="Copy Item">
                                <i class="fas fa-copy"></i>
                            </button>
                            <button class="btn btn-success" onclick="markAsSold(${index})" ${markSoldDisabled ? 'disabled' : ''} title="${giftProject ? 'Gift project (not sold)' : 'Mark as Sold'}">
                                <i class="fas fa-check"></i>
                            </button>
                            <button class="btn btn-danger" onclick="deleteItem(${index})" title="Delete Item">
                                <i class="fas fa-trash"></i>
                            </button>
                        </div>
                    </td>
                `;
            }
            // Start collapsed by default
            projectRow.style.display = 'none';
            tbody.appendChild(projectRow);
        });
    });
    
    // Restore expanded customer groups from localStorage
    restoreExpandedCustomerGroups();
    
    // Desktop table loaded
}

// Restore expanded customer groups after table is rebuilt
function restoreExpandedCustomerGroups() {
    const expandedCustomers = getExpandedCustomerGroups();
    console.log('🔄 Restoring expanded customer groups:', expandedCustomers);
    expandedCustomers.forEach(customerName => {
        expandCustomerGroup(customerName);
    });
}


// Expand a customer group (without toggling)
function expandCustomerGroup(customerName) {
    // Desktop version
    const desktopHeader = document.querySelector(`[data-customer="${customerName}"]`);
    const desktopChevron = desktopHeader ? desktopHeader.querySelector('.customer-toggle') : null;
    
    // Find all project rows for this customer
    const projectRows = document.querySelectorAll('.project-row');
    let customerProjectRows = [];
    
    projectRows.forEach(row => {
        const projectName = row.querySelector('.project-name strong')?.textContent;
        if (projectName) {
            let matchingProject;
            if (customerName === 'No Customer') {
                matchingProject = inventory.find(item => item.name === projectName && (!item.customer || item.customer === ''));
            } else {
                matchingProject = inventory.find(item => item.name === projectName && item.customer === customerName);
            }
            if (matchingProject) {
                customerProjectRows.push(row);
            }
        }
    });
    
    // Expand desktop version
    if (customerProjectRows.length > 0 && desktopChevron) {
        customerProjectRows.forEach(row => {
            row.style.display = 'table-row';
        });
        desktopChevron.className = 'fas fa-chevron-down customer-toggle';
    }
    
    // Mobile version
    const sanitizedCustomerName = customerName.replace(/\s+/g, '-').toLowerCase();
    const mobileContainer = document.getElementById('mobileInventoryCards');
    const mobileHeaderContent = mobileContainer ? mobileContainer.querySelector(`[data-customer="${customerName}"]`) : null;
    const mobileChevron = mobileHeaderContent ? mobileHeaderContent.querySelector('.customer-chevron') : null;
    const mobileProjectsContainer = document.getElementById(`customer-projects-${sanitizedCustomerName}`);
    
    if (mobileProjectsContainer && mobileChevron) {
        mobileProjectsContainer.style.display = 'block';
        mobileChevron.className = 'fas fa-chevron-down customer-chevron';
        mobileChevron.style.transform = 'rotate(0deg)';
    }
}

// CLEAN MOBILE CARD SYSTEM - REWRITTEN FROM SCRATCH
const MobileCardManager = {
    // Clear all mobile containers
    clearAll() {
        const containers = [
            'mobileInventoryCards',
            'mobileInventoryItemsCards', 
            'mobileCustomerCards',
            'mobileWIPCards',
            'mobileSalesCards',
            'mobileCompletedCards'
        ];
        
        containers.forEach(id => {
            const container = document.getElementById(id);
            if (container) {
    container.innerHTML = '';
            }
        });
    },
    
    // Create a simple add button
    createAddButton(text, onclick) {
        const buttonCard = document.createElement('div');
        buttonCard.className = 'mobile-card mobile-add-card';
        buttonCard.innerHTML = `
            <div class="mobile-card-content">
                <button class="btn btn-primary mobile-add-btn" onclick="${onclick}">
                    <i class="fas fa-plus"></i><span>${text}</span>
                </button>
            </div>
        `;
        return buttonCard;
    },
    
    // Create a simple data card
    createDataCard(title, subtitle, details, editFunction, deleteFunction, imageData = null) {
            const card = document.createElement('div');
        card.className = 'mobile-card';
            card.innerHTML = `
                <div class="mobile-card-content">
                ${imageData ? `<div class="mobile-card-image"><img src="${imageData}" alt="${title}" style="width: 100%; height: 120px; object-fit: cover; border-radius: 8px; margin-bottom: 0.5rem;"></div>` : ''}
                <h3>${title}</h3>
                <p><strong>${subtitle}</strong></p>
                ${details}
                <div class="mobile-card-actions">
                    <button class="btn btn-sm btn-edit" onclick="${editFunction}" title="Edit">
                        <i class="fas fa-edit"></i>
                    </button>
                    <button class="btn btn-sm btn-delete" onclick="${deleteFunction}" title="Delete">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
                </div>
            `;
        return card;
    },
    
    // Load projects
    loadProjects() {
        console.log('📱 MobileCardManager.loadProjects() called');
        const container = document.getElementById('mobileInventoryCards');
        if (!container) {
            console.error('❌ mobileInventoryCards container not found');
            return;
        }

        console.log('🧹 Clearing mobileInventoryCards container');
        container.innerHTML = '';
    
        // Add button
        container.appendChild(this.createAddButton('Add New Project', 'openAddProjectModal()'));
        
        // Get projects
        const searchTerm = document.getElementById('searchItems')?.value.toLowerCase() || '';
        const statusFilter = document.getElementById('statusFilter')?.value || '';
        const customerFilter = document.getElementById('customerFilter')?.value || '';
        const projects = (window.inventory || []).filter(item => {
            if (!(item.type === 'project' || !item.type)) return false;
            const matchesSearch = !searchTerm ||
                item.description?.toLowerCase().includes(searchTerm) ||
                item.name?.toLowerCase().includes(searchTerm) ||
                item.notes?.toLowerCase().includes(searchTerm) ||
                item.customer?.toLowerCase().includes(searchTerm);
            const matchesStatus = !statusFilter || item.status === statusFilter;
            const matchesCustomer = !customerFilter || item.customer === customerFilter;
            return matchesSearch && matchesStatus && matchesCustomer;
        });
        
        if (projects.length === 0) {
            const emptyCard = document.createElement('div');
            emptyCard.className = 'mobile-card';
            emptyCard.innerHTML = `
                <div class="mobile-card-content">
            <div class="empty-state">
                        <i class="fas fa-project-diagram"></i>
                        <h3>No Projects Yet</h3>
                        <p>Start creating your first embroidery project!</p>
                    </div>
            </div>
        `;
            container.appendChild(emptyCard);
        } else {
            // Use the same new card layout as desktop, just mobile-optimized
            projects.forEach((project, index) => {
                const actualIndex = inventory.findIndex(item => item === project);
                
                const card = document.createElement('div');
                card.className = 'mobile-card project-card-mobile';
                
                const statusClass = project.status ? project.status.toLowerCase().replace(/\s+/g, '-') : 'pending';
                const dueDate = project.dueDate ? new Date(project.dueDate).toLocaleDateString() : 'Not set';
                const customer = project.customer || 'No customer';
                
                card.innerHTML = `
                    <div class="mobile-card-content">
                        <div class="project-card-header">
                            <h3 class="project-card-title">${project.description || project.name || 'Untitled Project'}</h3>
                            <span class="project-card-status ${statusClass}">${project.status || 'pending'}</span>
                        </div>
                        <div class="project-card-details">
                            <div class="project-card-detail">
                                <span class="project-card-detail-label">Customer:</span>
                                <span class="project-card-detail-value">${customer}</span>
                            </div>
                            <div class="project-card-detail">
                                <span class="project-card-detail-label">Due Date:</span>
                                <span class="project-card-detail-value">${dueDate}</span>
                            </div>
                            <div class="project-card-detail">
                                <span class="project-card-detail-label">Quantity:</span>
                                <span class="project-card-detail-value">${project.quantity || 1}</span>
                            </div>
                            ${project.price ? `
                            <div class="project-card-detail">
                                <span class="project-card-detail-label">Price:</span>
                                <span class="project-card-detail-value">$${(project.price || 0).toFixed(2)}</span>
                            </div>
                            ` : ''}
                        </div>
                        <div class="project-card-actions">
                            <button class="btn btn-outline btn-sm" onclick="editItem(${actualIndex})" title="Edit Project">
                                <i class="fas fa-edit"></i> Edit
                            </button>
                            <button class="btn btn-outline btn-sm" onclick="copyItem(${actualIndex})" title="Copy Project">
                                <i class="fas fa-copy"></i> Copy
                            </button>
                            <button class="btn btn-danger btn-sm" onclick="deleteItem(${actualIndex})" title="Delete Project">
                                <i class="fas fa-trash"></i> Delete
                            </button>
                        </div>
                    </div>
                `;
                
                container.appendChild(card);
            });
        }
    },
    
    // Load customers
    loadCustomers() {
        const container = document.getElementById('mobileCustomerCards');
    if (!container) return;

    container.innerHTML = '';
    
        // Add button
        container.appendChild(this.createAddButton('Add New Customer', 'openAddCustomerModal()'));
        
        // Get customers
        const customers = window.customers || [];
        
        if (customers.length === 0) {
            const emptyCard = document.createElement('div');
            emptyCard.className = 'mobile-card';
            emptyCard.innerHTML = `
            <div class="mobile-card-content">
            <div class="empty-state">
                        <i class="fas fa-users"></i>
                        <h3>No Customers Yet</h3>
                        <p>Start adding your embroidery customers!</p>
                </div>
            </div>
        `;
            container.appendChild(emptyCard);
        } else {
            customers.forEach((customer, index) => {
                const details = `
                    <p><strong>Location:</strong> ${customer.location || 'No location'}</p>
                    <p><strong>Contact:</strong> ${customer.contact || 'No contact info'}</p>
                `;
                container.appendChild(this.createDataCard(
                    customer.name || 'Unnamed Customer',
                    'Customer',
                    details,
                    `editCustomer(${index})`,
                    `deleteCustomer(${index})`
                ));
            });
        }
    },
    
    // Load inventory items
    loadInventoryItems() {
        const container = document.getElementById('mobileInventoryItemsCards');
    if (!container) return;

    container.innerHTML = '';
    
        // Add button
        container.appendChild(this.createAddButton('Add New Inventory', 'openAddInventoryModal()'));
        
        // Get inventory items
        const items = (window.inventory || []).filter(item => {
            if (item.type !== 'inventory') return false;
            const searchTerm = document.getElementById('inventorySearch')?.value.toLowerCase() || '';
            const statusFilter = document.getElementById('inventoryStatusFilter')?.value || '';
            const categoryFilter = document.getElementById('inventoryCategoryFilter')?.value || '';
            const locationFilter = document.getElementById('inventoryLocationFilter')?.value || '';
            return (!searchTerm ||
                    item.description?.toLowerCase().includes(searchTerm) ||
                    item.name?.toLowerCase().includes(searchTerm)) &&
                   (!statusFilter || item.status === statusFilter) &&
                   (!categoryFilter || item.category === categoryFilter) &&
                   (!locationFilter || item.location === locationFilter);
        });
        
        if (items.length === 0) {
            const emptyCard = document.createElement('div');
            emptyCard.className = 'mobile-card';
            emptyCard.innerHTML = `
                <div class="mobile-card-content">
            <div class="empty-state">
                        <i class="fas fa-boxes"></i>
                        <h3>No Inventory Items Yet</h3>
                        <p>Start adding your embroidery supplies and materials!</p>
            </div>
            </div>
        `;
            container.appendChild(emptyCard);
        } else {
            items.forEach((item, index) => {
                const details = `
                    <p><strong>Quantity:</strong> ${item.quantity || 0}</p>
                    <p><strong>Unit Price:</strong> $${(item.unitPrice || 0).toFixed(2)}</p>
                    <p><strong>Total Value:</strong> $${(item.totalValue || 0).toFixed(2)}</p>
                `;
                container.appendChild(this.createDataCard(
                    item.description || 'Untitled Item',
                    'Inventory Item',
                    details,
                    `editInventoryItem(${index})`,
                    `deleteInventoryItem(${index})`
                ));
            });
        }
    }
};

function loadMobileInventoryCards() {
    MobileCardManager.loadProjects();
}

function loadMobileInventoryItemsCards() {
    MobileCardManager.loadInventoryItems();
}

function loadMobileWIPCards() {
    // WIP is handled by projects for now
    MobileCardManager.loadProjects();
}

function loadMobileCustomerCards() {
    MobileCardManager.loadCustomers();
}


function loadMobileSalesCards() {
    const container = document.getElementById('mobileSalesCards');
    if (!container) return;

    container.innerHTML = '';

    const addButtonCard = document.createElement('div');
    addButtonCard.className = 'mobile-card mobile-add-card';
    addButtonCard.innerHTML = `
        <div class="mobile-card-content">
            <button class="btn btn-primary mobile-add-btn" onclick="openAddSaleModal()">
                <i class="fas fa-plus"></i><span>Add New Sale</span>
                </button>
            </div>
        `;
    container.appendChild(addButtonCard);
    
    if (sales.length === 0) {
        const emptyCard = document.createElement('div');
        emptyCard.className = 'mobile-card';
        emptyCard.innerHTML = `
            <div class="mobile-card-content">
                <div class="empty-state">
                    <i class="fas fa-dollar-sign"></i>
                    <h3>No Sales Yet</h3>
                    <p>Start recording your embroidery sales!</p>
                </div>
            </div>
        `;
        container.appendChild(emptyCard);
        return;
    }
    
    populateSalesYearFilter();
    const matchingSales = sales.filter(saleMatchesSalesTabFilters);
    if (matchingSales.length === 0) {
        const emptyCard = document.createElement('div');
        emptyCard.className = 'mobile-card';
        emptyCard.innerHTML = `
            <div class="mobile-card-content">
                <div class="empty-state">
                    <i class="fas fa-filter"></i>
                    <h3>No Matching Sales</h3>
                    <p>Try changing search, customer, year, quarter, or month filters.</p>
                </div>
            </div>
        `;
        container.appendChild(emptyCard);
        return;
    }
    
    matchingSales.forEach((sale) => {
        const index = sales.indexOf(sale);
        if (index === -1) return;
        const listPrice = parseFloat(sale.listedPrice ?? sale.price ?? sale.salePrice ?? 0) || 0;
        const netPrice = parseFloat(sale.netAmount ?? sale.salePrice ?? sale.price ?? 0) || 0;
        const saleCard = document.createElement('div');
        saleCard.className = 'mobile-card';
        saleCard.innerHTML = `
            <div class="mobile-card-content">
                <h3>${SecurityManager.escapeHtml(sale.itemName || 'Sale')}</h3>
                <p class="mobile-card-subtitle">${SecurityManager.escapeHtml(sale.customer || 'No customer')}</p>
                <div class="mobile-card-details">
                    <div><strong>List:</strong> $${listPrice.toFixed(2)}</div>
                    <div><strong>Net:</strong> $${netPrice.toFixed(2)}</div>
                    <div><strong>Date:</strong> ${sale.dateSold || '—'}</div>
                </div>
                <div class="mobile-card-actions">
                    <button class="btn btn-outline btn-sm" onclick="editSale(${index})">
                        <i class="fas fa-edit"></i> Edit
                    </button>
                    <button class="btn btn-danger btn-sm" onclick="deleteSale(${index})">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </div>
        `;
        container.appendChild(saleCard);
    });
}

// Customer expansion state management
function getExpandedCustomerGroups() {
    try {
        const stored = localStorage.getItem('expandedCustomerGroups');
        return stored ? JSON.parse(stored) : [];
    } catch (e) {
        console.warn('Failed to load expanded customer groups:', e);
        return [];
    }
}

function saveExpandedCustomerGroups(expandedCustomers) {
    try {
        localStorage.setItem('expandedCustomerGroups', JSON.stringify(expandedCustomers));
    } catch (e) {
        console.warn('Failed to save expanded customer groups:', e);
    }
}

function isCustomerExpanded(customerName) {
    const expanded = getExpandedCustomerGroups();
    return expanded.includes(customerName);
}

function addExpandedCustomer(customerName) {
    const expanded = getExpandedCustomerGroups();
    if (!expanded.includes(customerName)) {
        expanded.push(customerName);
        saveExpandedCustomerGroups(expanded);
    }
}

function removeExpandedCustomer(customerName) {
    const expanded = getExpandedCustomerGroups();
    const filtered = expanded.filter(name => name !== customerName);
    saveExpandedCustomerGroups(filtered);
}

// Toggle customer group visibility
function toggleCustomerGroup(customerName) {
    // Handle both desktop and mobile versions
    const sanitizedCustomerName = customerName.replace(/\s+/g, '-').toLowerCase();
    
    // Desktop version - show/hide project rows for this customer
    const desktopHeader = document.querySelector(`[data-customer="${customerName}"]`);
    const desktopChevron = desktopHeader ? desktopHeader.querySelector('.customer-toggle') : null;
    
    // Find all project rows for this customer
    const projectRows = document.querySelectorAll('.project-row');
    let customerProjectRows = [];
    
    // Filter project rows that belong to this customer
    projectRows.forEach(row => {
        const projectName = row.querySelector('.project-name strong')?.textContent;
        if (projectName) {
            // Check if this project belongs to the customer
            let matchingProject;
            if (customerName === 'No Customer') {
                // For "No Customer", find projects where customer is null, undefined, or empty
                matchingProject = inventory.find(item => item.name === projectName && (!item.customer || item.customer === ''));
            } else {
                // For regular customers, match exactly
                matchingProject = inventory.find(item => item.name === projectName && item.customer === customerName);
            }
            if (matchingProject) {
                customerProjectRows.push(row);
            }
        }
    });
    
    // Mobile version - look for mobile container
    const mobileContainer = document.getElementById('mobileInventoryCards');
    const mobileHeaderContent = mobileContainer ? mobileContainer.querySelector(`[data-customer="${customerName}"]`) : null;
    const mobileChevron = mobileHeaderContent ? mobileHeaderContent.querySelector('.customer-chevron') : null;
    const mobileProjectsContainer = document.getElementById(`customer-projects-${sanitizedCustomerName}`);
    
    // Handle desktop version - toggle project row visibility
    if (customerProjectRows.length > 0 && desktopChevron) {
        const firstRow = customerProjectRows[0];
        const isVisible = firstRow.style.display !== 'none';
        
        if (isVisible) {
            // Collapse - hide all project rows for this customer
            customerProjectRows.forEach(row => {
                row.style.display = 'none';
            });
            desktopChevron.className = 'fas fa-chevron-right customer-toggle';
            removeExpandedCustomer(customerName);
        } else {
            // Expand - show all project rows for this customer
            customerProjectRows.forEach(row => {
                row.style.display = 'table-row';
            });
            desktopChevron.className = 'fas fa-chevron-down customer-toggle';
            addExpandedCustomer(customerName);
        }
    }
    
    // Handle mobile version
    if (mobileProjectsContainer && mobileChevron) {
        const isVisible = mobileProjectsContainer.style.display !== 'none';
        
        if (isVisible) {
            // Collapse
            mobileProjectsContainer.style.display = 'none';
            mobileChevron.className = 'fas fa-chevron-right customer-chevron';
            mobileChevron.style.transform = 'rotate(0deg)';
            removeExpandedCustomer(customerName);
        } else {
            // Expand
            mobileProjectsContainer.style.display = 'block';
            mobileChevron.className = 'fas fa-chevron-down customer-chevron';
            mobileChevron.style.transform = 'rotate(0deg)';
            addExpandedCustomer(customerName);
        }
    }
}

// Mobile card delete functions consolidated into main delete functions above


// Mobile modal enhancements
function setupMobileModalEnhancements() {
    // Only apply on mobile devices
    if (!isMobile()) return;
    
    // Mobile modal enhancements for touch devices
    console.log('📱 Mobile modal enhancements setup complete');
}

async function openAddInventoryModal(prefilledData = null) {
    // Require authentication
    if (!await requireAuthentication('add inventory')) {
        return;
    }
    
    const modal = document.getElementById('addInventoryModal');
    const form = document.getElementById('addInventoryForm');
    
    if (form) {
        form.reset();
        
        // If prefilled data is provided (from copy), populate the form
        if (prefilledData) {
            // Update modal title to indicate copying
            const modalTitle = modal.querySelector('h2');
            if (modalTitle) {
                modalTitle.innerHTML = '<i class="fas fa-copy"></i> Copy Item';
            }
            
            // Populate form fields with copied data (using correct field IDs)
            const fields = {
                'inventoryDescription': prefilledData.description || '',
                'inventoryQuantity': prefilledData.quantity || 1,
                'inventoryCategory': prefilledData.category || '',
                'inventoryStatus': prefilledData.status || 'available',
                'inventoryCost': prefilledData.price || 0,
                'inventoryNotes': prefilledData.notes || ''
            };
            
            // Set form values
            Object.keys(fields).forEach(fieldId => {
                const field = document.getElementById(fieldId);
                if (field) {
                    field.value = fields[fieldId];
                }
            });
        } else {
            // Reset modal title for new items
            const modalTitle = modal.querySelector('h2');
            if (modalTitle) {
                modalTitle.innerHTML = '<i class="fas fa-plus"></i> Add New Project';
            }
        }
    }
    
    if (modal) {
        // Ensure modal is fully visible and positioned correctly
        modal.setAttribute('style', 'display: block !important; visibility: visible !important; opacity: 1 !important; position: fixed !important; top: 0 !important; left: 0 !important; width: 100vw !important; height: 100vh !important; z-index: 9999 !important; background-color: rgba(0,0,0,0.5) !important;');
        modal.classList.add('show');
        modal.classList.remove('hide');
        
        // Focus on first input after a short delay
        setTimeout(() => {
            const firstInput = modal.querySelector('input[type="text"], input[type="number"], textarea, select');
            if (firstInput) {
                firstInput.focus();
            }
        }, 100);
        
        console.log('Add Inventory modal opened');
    } else {
        console.error('Add Inventory modal not found');
    }
}

// Dedicated Project Modal Functions  
async function openAddProjectModal(prefilledData = null) {
    // Require authentication
    if (!await requireAuthentication('add a project')) {
        return;
    }
    
    const modal = document.getElementById('addProjectModal');
    const form = document.getElementById('addProjectForm');
    
    if (form) {
        form.reset();
        
        // If prefilled data is provided (from copy), populate the form
        if (prefilledData) {
            // Update modal title to indicate copying
            const modalTitle = modal.querySelector('h3');
            if (modalTitle) {
                modalTitle.innerHTML = 'Copy Item';
            }
            
            // Populate form fields with copied data (using correct field IDs)
            const fields = {
                'projectDescription': prefilledData.description || '',
                'projectQuantity': prefilledData.quantity || 1,
                // 'projectCategory': prefilledData.category || '', // Field removed
                'projectStatus': prefilledData.status || 'pending',
                'projectCustomer': prefilledData.customer || '',
                'projectDueDate': prefilledData.dueDate || '',
                'projectPrice': prefilledData.price || 0,
                'projectPriority': prefilledData.priority || 'low',
                'projectNotes': prefilledData.notes || '',
                'projectLocation': prefilledData.location || 'Not specified',
                'projectTags': prefilledData.tags || '',
                'projectPatternLink': prefilledData.patternLink || ''
            };
            
            // Set form values
            Object.keys(fields).forEach(fieldId => {
                const field = document.getElementById(fieldId);
                if (field) {
                    field.value = fields[fieldId];
                }
            });
            const pg = document.getElementById('projectIsGift');
            if (pg) {
                pg.checked = !!prefilledData.isGift;
                applyGiftRestrictionsToProjectStatusSelect('projectStatus', pg.checked);
            }
        } else {
            // Reset modal title for new items
            const modalTitle = modal.querySelector('h3');
            if (modalTitle) {
                modalTitle.innerHTML = 'Add New Project';
            }
            const pg = document.getElementById('projectIsGift');
            if (pg) {
                pg.checked = false;
                applyGiftRestrictionsToProjectStatusSelect('projectStatus', false);
            }
        }
        
        toggleProjectSaleDateField('project');
    }
    
    enablePriceField('projectPrice');
    
    populateCustomerSelect('projectCustomer');
    const defaultShop = getDefaultShopCustomer();
    if (defaultShop) {
        const projectCustomerEl = document.getElementById('projectCustomer');
        if (projectCustomerEl && !projectCustomerEl.value) {
            projectCustomerEl.value = defaultShop;
        }
    }
    
    if (modal) {
        // Ensure modal is fully visible and positioned correctly
        modal.setAttribute('style', 'display: block !important; visibility: visible !important; opacity: 1 !important; position: fixed !important; top: 0 !important; left: 0 !important; width: 100vw !important; height: 100vh !important; z-index: 9999 !important; background-color: rgba(0,0,0,0.5) !important;');
        modal.classList.add('show');
        modal.classList.remove('hide');
        
        // Focus on first input after a short delay
        setTimeout(() => {
            const firstInput = modal.querySelector('input[type="text"], input[type="number"], textarea, select');
            if (firstInput) {
                firstInput.focus();
            }
        }, 100);
        
        console.log('Add Project modal opened');
    } else {
        console.error('Add Project modal not found');
    }
}

// Legacy function for backward compatibility
function openAddItemModal() {
    // Default to inventory for backward compatibility
    openAddInventoryModal();
}

// Handle Add Inventory Form
async function handleAddInventory(e) {
    e.preventDefault();
    console.log('🔘 Add Inventory button clicked!');
    
    showLoadingSpinner('Adding inventory item...', 'add-inventory');
    
    const description = document.getElementById('inventoryDescription').value.trim();
    const quantity = parseInt(document.getElementById('inventoryQuantity').value) || 1;
    const pricePerItem = parseFloat(document.getElementById('inventoryPrice').value) || 0;
    const totalValue = quantity * pricePerItem;
    
    if (!description) {
        alert('Please enter a description for the inventory item.');
        return;
    }
    
    const status = document.getElementById('inventoryStatus').value;
    const inventoryData = {
        name: description,
        description: description,
        quantity: quantity,
        price: pricePerItem,
        totalValue: totalValue,
        type: 'inventory',
        status: status,
        priority: 'medium',
        dueDate: null,
        notes: document.getElementById('inventoryNotes').value,
        category: '',
        supplier: document.getElementById('inventorySupplier').value,
        location: '',
        reorderPoint: parseInt(document.getElementById('inventoryReorderPoint').value) || 0,
        tags: '',
        patternLink: '',
        dateAdded: new Date().toISOString(),
        photo: null
    };
    
    // Handle photo upload
    const photoInput = document.getElementById('inventoryPhoto');
    if (photoInput.files && photoInput.files[0]) {
        try {
            const photoData = await processPhoto(photoInput.files[0]);
            inventoryData.photo = photoData;
            inventoryData.imageData = photoData.dataUrl;
        } catch (error) {
            console.error('Error processing photo:', error);
            alert('Error processing photo. Please try again.');
            return;
        }
    }
    
    // Add to inventory array
    inventory.push(inventoryData);
    const newIndex = inventory.length - 1;
    const shouldCreateSale = status === 'sold';
    if (shouldCreateSale) {
        createOrUpdateSaleFromProject(newIndex);
    }
    
    // Save data
    await saveData();
    
    // Update UI
    loadInventoryTable();
    updateDashboardStats();
    if (shouldCreateSale) {
        refreshSalesViews();
    }
    
    hideLoadingSpinner('add-inventory');
    
    // Close modal
    closeModal('addInventoryModal');
    
    // Show success message
    showNotification('Success', 'Inventory item added successfully!');
}

// Copy from last inventory item
function copyFromLastInventory() {
    if (inventory.length === 0) {
        alert('No previous inventory items to copy from.');
        return;
    }
    
    const lastItem = inventory[inventory.length - 1];
    
    // Populate form fields
    document.getElementById('inventoryDescription').value = lastItem.description || lastItem.name || '';
    document.getElementById('inventoryLocation').value = lastItem.location || '';
    document.getElementById('inventoryQuantity').value = lastItem.quantity || 1;
    document.getElementById('inventoryPrice').value = lastItem.price || 0;
    document.getElementById('inventoryStatus').value = lastItem.status || 'available';
    document.getElementById('inventoryCategory').value = lastItem.category || '';
    document.getElementById('inventoryNotes').value = lastItem.notes || '';
    document.getElementById('inventorySupplier').value = lastItem.supplier || '';
    document.getElementById('inventoryReorderPoint').value = lastItem.reorderPoint || 0;
    
    // Calculate total value
    const quantity = parseInt(document.getElementById('inventoryQuantity').value) || 1;
    const price = parseFloat(document.getElementById('inventoryPrice').value) || 0;
    document.getElementById('inventoryTotalPrice').value = (quantity * price).toFixed(2);
    
    showNotification('Copied', 'Form populated with last inventory item data.');
}

// Handle Add Project Form
/** Unique client id so multi-qty expands don't collide before Mongo assigns ObjectIds. */
function newClientRecordId(index = 0) {
    return `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Expand a project/completed add into N individual records (quantity 1 each).
 * Inventory supplies should NOT use this — stock stays on one record.
 */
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

/** Split the project open in Edit Project (qty N) into N individual cards. */
async function splitEditedProjectIntoIndividualCards() {
    const index = parseInt(document.getElementById('editProjectIndex')?.value, 10);
    if (Number.isNaN(index) || index < 0 || index >= inventory.length) {
        showNotification('No project selected to split', 'error');
        return;
    }

    const item = inventory[index];
    if (!item || item.type === 'inventory') {
        showNotification('Only projects can be split into cards', 'error');
        return;
    }

    const qtyField = parseInt(document.getElementById('editProjectQuantity')?.value, 10);
    const qty = Math.max(1, Math.min(50, qtyField || parseInt(item.quantity, 10) || 1));
    if (qty <= 1) {
        showNotification('Quantity is already 1 — nothing to split', 'info');
        return;
    }

    if (!confirm(`Split “${item.description || item.name || 'this project'}” into ${qty} individual cards (qty 1 each)?`)) {
        return;
    }

    showLoadingSpinner('Splitting into cards...', 'split-project');
    try {
        const unitPrice = parseFloat(document.getElementById('editProjectPrice')?.value) || parseFloat(item.price) || 0;
        const { _id, saleId, ...rest } = item;
        const base = {
            ...rest,
            name: document.getElementById('editProjectDescription')?.value?.trim() || item.name,
            description: document.getElementById('editProjectDescription')?.value?.trim() || item.description,
            price: unitPrice,
            quantity: 1,
            totalValue: unitPrice
        };
        const records = expandQuantityIntoIndividualRecords(base, qty);
        inventory.splice(index, 1, ...records);
        await saveData();
        closeModal('editProjectModal');
        loadInventoryTable();
        if (typeof loadProjectsCards === 'function') loadProjectsCards();
        if (typeof loadCompletedItemsTable === 'function') loadCompletedItemsTable();
        if (typeof loadWIPTab === 'function') loadWIPTab();
        updateDashboardStats();
        showNotification(`Split into ${qty} individual project cards`, 'success');
    } catch (err) {
        console.error('Split failed:', err);
        showNotification('Could not split project', 'error');
    } finally {
        hideLoadingSpinner('split-project');
    }
}

async function handleAddProject(e) {
    e.preventDefault();
    console.log('🔘 Add Project button clicked!');
    
    showLoadingSpinner('Adding project...', 'add-project');
    
    const description = document.getElementById('projectDescription').value.trim();
    const quantity = Math.max(1, Math.min(50, parseInt(document.getElementById('projectQuantity').value, 10) || 1));
    const price = parseFloat(document.getElementById('projectPrice').value) || 0;
    
    if (!description) {
        hideLoadingSpinner('add-project');
        alert('Please enter a description for the project.');
        return;
    }
    
    const status = document.getElementById('projectStatus').value;
    const isGift = document.getElementById('projectIsGift')?.checked || false;
    if (isGift && status === 'sold') {
        hideLoadingSpinner('add-project');
        showNotification('Gift projects cannot be marked as sold.', 'error');
        return;
    }
    const resolved = resolveGiftProjectStatus(status, isGift);
    
    const projectData = {
        name: description,
        description: description,
        quantity: 1,
        price: price,
        totalValue: price,
        type: 'project',
        status: resolved.status,
        isGift: resolved.isGift,
        priority: document.getElementById('projectPriority').value,
        dueDate: document.getElementById('projectDueDate').value || null,
        notes: document.getElementById('projectNotes').value,
        customer: applyTenantCustomerDefault(document.getElementById('projectCustomer').value),
        location: document.getElementById('projectLocation').value,
        patternLink: document.getElementById('projectPatternLink').value,
        tags: document.getElementById('projectTags').value,
        reorderPoint: 0,
        dateAdded: new Date().toISOString(),
        photo: null
    };
    
    // Quantity N → N individual project cards (each qty 1)
    const newProjects = expandQuantityIntoIndividualRecords(projectData, quantity);
    console.log(`📦 Expanding quantity ${quantity} into ${newProjects.length} project card(s)`, newProjects.map(p => ({ _id: p._id, quantity: p.quantity })));
    if (newProjects.length !== quantity) {
        console.error('❌ Quantity expand mismatch', { quantity, created: newProjects.length });
    }
    const startIndex = inventory.length;
    inventory.push(...newProjects);

    const shouldCreateSale = resolved.status === 'sold';
    if (shouldCreateSale) {
        const saleDate = document.getElementById('projectSaleDate')?.value || getLocalISODate();
        for (let i = 0; i < newProjects.length; i++) {
            createOrUpdateSaleFromProject(startIndex + i, saleDate);
        }
    }
    
    // If adding to a customer, ensure that customer stays expanded
    const customerName = projectData.customer || 'No Customer';
    const expandedCustomers = getCurrentlyExpandedCustomerGroups();
    if (!expandedCustomers.includes(customerName)) {
        expandedCustomers.push(customerName);
        saveExpandedCustomerGroups(expandedCustomers);
    }
    
    // Save data
    await saveData();
    
    // Handle customer switching if we're in copy mode
    if (window.copyMode && window.copyMode.isActive) {
        const originalCustomer = window.copyMode.originalCustomer;
        const newCustomer = projectData.customer || 'No Customer';
        
        // Close original customer group and focus on new customer
        if (originalCustomer !== newCustomer) {
            const expandedCustomers = getCurrentlyExpandedCustomerGroups();
            
            // Remove original customer from expanded list (close it)
            const originalIndex = expandedCustomers.indexOf(originalCustomer);
            if (originalIndex > -1) {
                expandedCustomers.splice(originalIndex, 1);
            }
            
            // Ensure new customer is expanded (focus on it)
            if (!expandedCustomers.includes(newCustomer)) {
                expandedCustomers.push(newCustomer);
            }
            
            saveExpandedCustomerGroups(expandedCustomers);
            console.log(`🔄 Copy mode: Closed "${originalCustomer}" and focused on "${newCustomer}"`);
        }
        
        // Clear copy mode
        window.copyMode = null;
    }
    
    // Update UI
    loadInventoryTable();
    if (typeof loadProjectsCards === 'function') {
        loadProjectsCards();
    }
    if (status === 'completed' && typeof loadCompletedItemsTable === 'function') {
        loadCompletedItemsTable();
    }
    updateDashboardStats();
    if (shouldCreateSale) {
        refreshSalesViews();
    }
    
    hideLoadingSpinner('add-project');
    
    // Close modal
    closeModal('addProjectModal');
    
    // Show success message
    const msg = quantity === 1
        ? 'Project added successfully!'
        : `Created ${quantity} individual project cards.`;
    showNotification('Success', msg);
}

// Copy from last project
function copyFromLastProject() {
    const projects = inventory.filter(item => item.type === 'project');
    if (projects.length === 0) {
        alert('No previous projects to copy from.');
        return;
    }
    
    const lastProject = projects[projects.length - 1];
    
    // Populate form fields
    document.getElementById('projectDescription').value = lastProject.description || lastProject.name || '';
    document.getElementById('projectQuantity').value = lastProject.quantity || 1;
    document.getElementById('projectStatus').value = lastProject.status || 'pending';
    toggleProjectSaleDateField('project');
    document.getElementById('projectCustomer').value = lastProject.customer || '';
    document.getElementById('projectDueDate').value = lastProject.dueDate || '';
    document.getElementById('projectPriority').value = lastProject.priority || 'medium';
    document.getElementById('projectPrice').value = lastProject.price || 0;
    document.getElementById('projectLocation').value = lastProject.location || '';
    document.getElementById('projectPatternLink').value = lastProject.patternLink || '';
    document.getElementById('projectTags').value = lastProject.tags || '';
    document.getElementById('projectNotes').value = lastProject.notes || '';
    const pg = document.getElementById('projectIsGift');
    if (pg) {
        pg.checked = !!lastProject.isGift;
        applyGiftRestrictionsToProjectStatusSelect('projectStatus', pg.checked);
    }
    
    showNotification('Copied', 'Form populated with last project data.');
}

/** Copy the project currently open in the edit project modal (button in edit modal). */
async function copyCurrentProject() {
    const indexField = document.getElementById('editProjectIndex');
    if (!indexField) {
        showNotification('Could not copy project', 'error');
        return;
    }
    const idx = parseInt(indexField.value, 10);
    if (Number.isNaN(idx) || idx < 0 || idx >= inventory.length) {
        showNotification('Error: Invalid project to copy', 'error');
        return;
    }
    const currentItem = inventory[idx];
    if (currentItem.type !== 'project') {
        showNotification('Not a project', 'error');
        return;
    }
    
    const copiedItem = {
        ...currentItem,
        status: 'pending',
        dateAdded: new Date().toISOString(),
        dueDate: null
    };
    delete copiedItem.saleId;
    
    const expandedCustomers = getCurrentlyExpandedCustomerGroups();
    const customerName = copiedItem.customer || 'No Customer';
    if (!expandedCustomers.includes(customerName)) {
        expandedCustomers.push(customerName);
        saveExpandedCustomerGroups(expandedCustomers);
    }
    
    inventory.push(copiedItem);
    await saveData();
    loadInventoryTable();
    if (typeof loadProjectsCards === 'function') {
        loadProjectsCards();
    }
    closeModal('editProjectModal');
    showNotification('Project copied successfully!', 'success');
}

async function handleAddItem(e) {
    e.preventDefault();
    console.log('🔘 Add Item button clicked!');
    
    // Get and sanitize form data
    const description = SecurityManager.sanitizeInput(document.getElementById('itemDescription').value.trim());
    console.log('📝 Description:', description);
    
    // Security validation
    if (!SecurityManager.validateInput(description, 'text')) {
        showNotification('Invalid description format', 'error');
        return;
    }
    
    if (!description) {
        showNotification('Please enter a description', 'error');
        return;
    }
    
    const quantity = parseInt(document.getElementById('itemQuantity').value) || 1;
    const pricePerItem = parseFloat(document.getElementById('itemPrice').value) || 0;
    const totalValue = quantity * pricePerItem;
    
    // Get form elements safely
    const getElementValue = (id) => {
        const element = document.getElementById(id);
        return element ? element.value : '';
    };
    
    // Create the new item first
    const newItem = {
        name: document.getElementById('itemDescription').value, // Use description as name
        customer: applyTenantCustomerDefault(getElementValue('itemCustomer')),
        location: getElementValue('itemLocation'),
        description: document.getElementById('itemDescription').value,
        quantity: quantity,
        price: pricePerItem,
        totalValue: totalValue,
        type: document.getElementById('itemType').value,
        status: document.getElementById('itemType').value === 'project' ? 
                document.getElementById('itemProjectStatus').value : 
                document.getElementById('itemStatus').value,
        priority: 'medium', // Default priority
        dueDate: getElementValue('itemDueDate') || null,
        notes: getElementValue('itemNotes'),
        category: getElementValue('itemCategory'),
        supplier: getElementValue('itemSupplier'),
        reorderPoint: parseInt(getElementValue('itemReorderPoint')) || 0,
        tags: '', // Default empty
        patternLink: getElementValue('itemPatternLink'),
        dateAdded: new Date().toISOString(),
        photo: null // Will be set after photo processing
    };
    
    if (newItem.type === 'project') {
        const giftEl = document.getElementById('itemIsGift');
        const resolved = resolveGiftProjectStatus(newItem.status, !!(giftEl && giftEl.checked));
        if (giftEl?.checked && newItem.status === 'sold') {
            showNotification('Gift projects cannot be marked as sold.', 'error');
            return;
        }
        newItem.status = resolved.status;
        newItem.isGift = resolved.isGift;
    } else {
        newItem.isGift = false;
    }
    
    // Handle photo if present
    const photoInput = document.getElementById('itemPhoto');
    const photoFile = photoInput && photoInput.files && photoInput.files.length > 0 ? photoInput.files[0] : null;
    let photoData = null;
    
    if (photoFile) {
        photoData = {
            name: photoFile.name,
            size: photoFile.size,
            type: photoFile.type,
            lastModified: photoFile.lastModified,
            dataUrl: null // Will be populated after reading
        };
        
        // Convert to base64 for storage
        const reader = new FileReader();
        reader.onload = async function(e) {
            try {
                photoData.dataUrl = e.target.result;
                newItem.photo = photoData;
                await saveItemWithPhoto(newItem);
            } catch (error) {
                console.error('Error processing photo data:', error);
                showNotification('Error processing photo. Item saved without photo.', 'warning');
                await saveItemWithPhoto(newItem);
            }
        };
        reader.onerror = async function(error) {
            console.error('Error reading photo file:', error);
            showNotification('Error reading photo file. Item saved without photo.', 'warning');
            await saveItemWithPhoto(newItem);
        };
        reader.readAsDataURL(photoFile);
    } else {
        await saveItemWithPhoto(newItem);
    }
}

async function saveItemWithPhoto(item) {
    console.log('💾 Saving item:', item);
    if (item) {
        // Projects: qty N → N cards. Inventory supplies keep a single stock quantity.
        const toAdd = (item.type === 'project' && (parseInt(item.quantity, 10) || 1) > 1)
            ? expandQuantityIntoIndividualRecords(item, item.quantity)
            : [item._id ? item : { ...item, _id: newClientRecordId(0) }];

        inventory.push(...toAdd);
        await saveData();
        loadInventoryTable(); // Projects table
        loadInventoryItemsTable(); // Inventory items table
        updateLocationFilters();
        updateCustomerFilters();
        
        // Auto-expand customer group if this is a project with a customer
        if (item.type === 'project' && item.customer) {
            setTimeout(() => {
                const customerGroup = document.querySelector(`[data-customer="${item.customer}"]`);
                if (customerGroup) {
                    customerGroup.classList.add('expanded');
                    const customerItems = customerGroup.querySelector('.customer-items');
                    if (customerItems) {
                        customerItems.style.display = 'block';
                    }
                }
            }, 100);
        }
        
        // Add small delay for mobile modal closing
        setTimeout(() => {
            closeModal('addItemModal');
            const count = toAdd.length;
            const msg = (item.type === 'project' && count > 1)
                ? `Created ${count} individual project cards`
                : 'Item added successfully!';
            showNotification(msg, 'success');
            console.log('✅ Item added and modal should be closed');
        }, 100);
    }
}

// Inventory Items Management (Supplies/Materials)
function loadInventoryItemsTable() {
    const tbody = document.getElementById('inventoryItemsTableBody');
    tbody.innerHTML = '';
    
    // Filter for inventory items only
    const inventoryItems = inventory.filter(item => item.type === 'inventory');
    
    if (inventoryItems.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="5" class="text-center text-muted">
                    <i class="fas fa-boxes"></i><br>
                    No inventory items found. <a href="#" onclick="openAddItemModal()">Add your first inventory item</a>
                </td>
            </tr>
        `;
        return;
    }
    
    // Sort by name
    inventoryItems.sort((a, b) => a.name.localeCompare(b.name));
    
    inventoryItems.forEach((item, index) => {
        // Find the original index by matching the item's unique properties
        const originalIndex = inventory.findIndex(originalItem => 
            originalItem.name === item.name && 
            originalItem.type === item.type && 
            originalItem.dateAdded === item.dateAdded
        );
        
        console.log(`Item: ${item.name}, Original Index: ${originalIndex}, Filtered Index: ${index}`);
        const row = document.createElement('tr');
        
        // Format category display
        const categoryDisplay = item.category ? `<span class="category-badge category-${item.category}">${item.category}</span>` : '<span class="text-muted">-</span>';
        
        // Format status display
        const statusDisplay = item.status ? `<span class="status-badge status-${item.status}">${item.status.replace('-', ' ')}</span>` : '<span class="text-muted">-</span>';
        
        // Format notes
        const notes = item.notes || '';
        const truncatedNotes = notes.length > 30 ? notes.substring(0, 30) + '...' : notes;
        const notesDisplay = notes ? `<span title="${notes}">${truncatedNotes}</span>` : '<span class="text-muted">-</span>';
        
        // Format supplier display
        const supplierDisplay = item.supplier ? `<span class="supplier-info">${item.supplier}</span>` : '<span class="text-muted">-</span>';
        
        // Format reorder point with warning if low stock
        const reorderPoint = item.reorderPoint || 0;
        const isLowStock = item.quantity <= reorderPoint && reorderPoint > 0;
        const reorderDisplay = reorderPoint > 0 ? 
            `<span class="reorder-point ${isLowStock ? 'low-stock-warning' : ''}">${reorderPoint}</span>` : 
            '<span class="text-muted">-</span>';
        
        row.innerHTML = `
            <td><strong>${item.name}</strong></td>
            <td><span class="quantity-badge">${item.quantity || 1}</span></td>
            <td>${statusDisplay}</td>
            <td>${supplierDisplay}<br><small>Reorder: ${reorderDisplay}</small></td>
            <td>
                <div class="action-buttons">
                    <button class="btn btn-secondary" onclick="editInventoryItem(${originalIndex})" title="Edit Item">
                        <i class="fas fa-edit"></i>
                    </button>
                    <button class="btn btn-info" onclick="console.log('Copy button clicked for index:', ${originalIndex}); copyItem(${originalIndex})" title="Copy Item">
                        <i class="fas fa-copy"></i>
                    </button>
                    <button class="btn btn-danger" onclick="deleteItem(${originalIndex})" title="Delete Item">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </td>
        `;
        
        tbody.appendChild(row);
    });
    
    // Desktop table loaded
    
    // Hide pagination for inventory - not needed
    const inventoryPagination = document.getElementById('inventoryPagination');
    if (inventoryPagination) {
        inventoryPagination.style.display = 'none';
    }
}

// Filter inventory items
function filterInventory() {
    saveCurrentFilters('inventory');
    if (isMobile()) {
        loadMobileInventoryItemsCards();
    } else {
        loadInventoryCards();
    }
}

// Customer Management
function loadCustomersTable() {
    // Since customers use cards layout, call the cards function instead
    loadCustomersCards();
}

async function openAddCustomerModal() {
    // Require authentication
    if (!await requireAuthentication('add a customer')) {
        return;
    }
    
    const modal = document.getElementById('addCustomerModal');
    const form = document.getElementById('addCustomerForm');
    
    if (form) {
        form.reset();
    }
    
    if (modal) {
        // Ensure modal is fully visible and positioned correctly
        modal.setAttribute('style', 'display: block !important; visibility: visible !important; opacity: 1 !important; position: fixed !important; top: 0 !important; left: 0 !important; width: 100vw !important; height: 100vh !important; z-index: 9999 !important; background-color: rgba(0,0,0,0.5) !important;');
        modal.classList.add('show');
        modal.classList.remove('hide');
        
        // Focus on first input after a short delay
        setTimeout(() => {
            const firstInput = modal.querySelector('input[type="text"], input[type="email"], input[type="tel"], textarea');
            if (firstInput) {
                firstInput.focus();
            }
        }, 100);
        
        console.log('Add Customer modal opened');
    } else {
        console.error('Add Customer modal not found');
    }
}

async function handleAddCustomer(e) {
    e.preventDefault();
    
    showLoadingSpinner('Adding customer...', 'add-customer');
    
    const requiresVendorNumber = document.getElementById('customerRequiresVendorNumber').checked || false;
    const vendorNumber = document.getElementById('customerVendorNumber').value.trim();
    
    if (requiresVendorNumber && !vendorNumber) {
        showNotification('Please enter a vendor number for vendors that require it', 'error');
        return;
    }
    
    const newCustomer = {
        name: document.getElementById('customerName').value,
        contact: document.getElementById('customerContact').value,
        location: document.getElementById('customerLocation').value,
        requiresVendorNumber: requiresVendorNumber,
        vendorNumber: requiresVendorNumber ? vendorNumber : '',
        dateAdded: new Date().toISOString()
    };
    
    customers.push(newCustomer);
    await saveData();
    loadCustomersTable();
    updateLocationFilters();
    updateCustomerFilters();
    
    // Refresh customer dropdowns in modals and forms
    const selectsToUpdate = [
        'itemCustomer',
        'projectCustomer',
        'editProjectCustomer',
        'addCompletedItemCustomer',
        'editCompletedItemCustomer'
    ];
    
    selectsToUpdate.forEach(selectId => {
        try {
            populateCustomerSelect(selectId);
        } catch (err) {
            console.warn(`Unable to populate customer select "${selectId}":`, err);
        }
    });
    
    // If add project modal is open, auto-select the new customer
    const projectCustomerSelect = document.getElementById('projectCustomer');
    if (projectCustomerSelect) {
        projectCustomerSelect.value = newCustomer.name;
    }
    
    // Also update edit project modal if it's open
    const editProjectSelect = document.getElementById('editProjectCustomer');
    if (editProjectSelect && editProjectSelect.value === '') {
        editProjectSelect.value = newCustomer.name;
    }
    
    // Auto-expand the newly added customer group in projects view
    setTimeout(() => {
        const customerName = newCustomer.name;
        const groupId = `customer-group-${customerName.replace(/\s+/g, '-').toLowerCase()}`;
        const groupRow = document.getElementById(groupId);
        const customerHeader = document.querySelector(`[data-customer="${customerName}"]`);
        
        if (groupRow && customerHeader) {
            // Collapse all other customer groups first
            const allCustomerGroups = document.querySelectorAll('.customer-group');
            const allToggleIcons = document.querySelectorAll('.customer-toggle');
            
            allCustomerGroups.forEach(group => {
                if (group.id !== groupId) {
                    group.style.display = 'none';
                }
            });
            
            allToggleIcons.forEach(icon => {
                if (icon !== customerHeader.querySelector('.customer-toggle')) {
                    icon.classList.remove('fa-chevron-down');
                    icon.classList.add('fa-chevron-right');
                }
            });
            
            // Expand the new customer group
            groupRow.style.display = 'table-row';
            const toggleIcon = customerHeader.querySelector('.customer-toggle');
            if (toggleIcon) {
                toggleIcon.classList.remove('fa-chevron-right');
                toggleIcon.classList.add('fa-chevron-down');
            }
        }
    }, 100); // Small delay to ensure DOM is updated
    
    hideLoadingSpinner('add-customer');
    
    closeModal('addCustomerModal');
    
    showNotification('Customer added successfully!', 'success');
}

async function handleEditCustomer(e) {
    e.preventDefault();
    
    showLoadingSpinner('Updating customer...', 'edit-customer');
    
    try {
        const form = e.target;
        const customerIndex = parseInt(form.dataset.customerIndex);
        
        if (isNaN(customerIndex) || customerIndex < 0 || customerIndex >= customers.length) {
            showNotification('Error: Invalid customer selected', 'error');
            return;
        }
        
        const customer = customers[customerIndex];
        const oldName = customer.name;
        
        // Update customer data
        const requiresVendorNumber = document.getElementById('editCustomerRequiresVendorNumber').checked || false;
        const vendorNumber = document.getElementById('editCustomerVendorNumber').value.trim();
        
        if (requiresVendorNumber && !vendorNumber) {
            showNotification('Please enter a vendor number for vendors that require it', 'error');
            return;
        }
        
        customer.name = document.getElementById('editCustomerName').value;
        customer.contact = document.getElementById('editCustomerContact').value;
        customer.location = document.getElementById('editCustomerLocation').value;
        customer.status = document.getElementById('editCustomerStatus').value;
        customer.requiresVendorNumber = requiresVendorNumber;
        customer.vendorNumber = requiresVendorNumber ? vendorNumber : '';
        
        // If customer name changed, update all references in inventory and sales
        if (oldName !== customer.name) {
            inventory.forEach(item => {
                if (item.customer === oldName) {
                    item.customer = customer.name;
                }
            });
            
            sales.forEach(sale => {
                if (sale.customer === oldName) {
                    sale.customer = customer.name;
                }
            });
        }
        
        await saveData();
        
        // Close modal before refreshing UI to ensure it disappears immediately
        closeModal('editCustomerModal');
        
        loadCustomersTable();
        loadInventoryTable();
        loadSalesTable();
        updateLocationFilters();
        updateCustomerFilters();
        
        const selectsToUpdate = [
            'itemCustomer',
            'projectCustomer',
            'editProjectCustomer',
            'addCompletedItemCustomer',
            'editCompletedItemCustomer'
        ];
        
        selectsToUpdate.forEach(selectId => {
            try {
                populateCustomerSelect(selectId);
            } catch (err) {
                console.warn(`Unable to populate customer select "${selectId}":`, err);
            }
        });
        
        showNotification('Customer updated successfully!', 'success');
    } catch (error) {
        console.error('Failed to update customer:', error);
        showNotification('Failed to update customer. Please try again.', 'error');
    } finally {
        hideLoadingSpinner('edit-customer');
    }
}

// Print Invoice Functions
function openPrintInvoiceModal() {
    if (!checkAuthentication()) {
        sessionStorage.setItem('requestedTab', 'sales');
        showAuthModal();
        return;
    }
    
    // Set today's date
    document.getElementById('printInvoiceDate').value = new Date().toISOString().split('T')[0];
    
    // Clear the form
    document.getElementById('printInvoiceForm').reset();
    document.getElementById('printInvoiceDate').value = new Date().toISOString().split('T')[0];
    
    // Ensure at least one item row exists
    const itemsContainer = document.getElementById('printInvoiceItems');
    if (itemsContainer.children.length === 0) {
        addInvoiceItem();
    }
    
    document.getElementById('printInvoiceModal').style.display = 'block';
}

function addInvoiceItem() {
    const container = document.getElementById('printInvoiceItems');
    const itemRow = document.createElement('div');
    itemRow.className = 'invoice-item-row';
    
    itemRow.innerHTML = `
        <input type="text" name="itemDescription[]" placeholder="Item description" required>
        <input type="number" name="itemQuantity[]" placeholder="Qty" min="1" value="1" required>
        <input type="number" name="itemCost[]" placeholder="Cost" min="0" step="0.01" required>
        <button type="button" class="btn btn-sm btn-outline" onclick="removeInvoiceItem(this)">
            <i class="fas fa-trash"></i>
        </button>
    `;
    
    container.appendChild(itemRow);
}

function removeInvoiceItem(button) {
    const container = document.getElementById('printInvoiceItems');
    if (container.children.length > 1) {
        button.parentElement.remove();
    } else {
        showNotification('At least one item is required', 'warning');
    }
}

function previewPrintInvoice() {
    const form = document.getElementById('printInvoiceForm');
    if (!form) {
        showNotification('Form not found', 'error');
        return;
    }
    
    const formData = new FormData(form);
    
    // Validate required fields
    const vendorName = formData.get('vendorName');
    const invoiceDate = formData.get('invoiceDate');
    
    if (!vendorName || !invoiceDate) {
        showNotification('Please fill in all required fields', 'error');
        return;
    }
    
    // Collect items
    const items = [];
    const descriptions = formData.getAll('itemDescription[]');
    const quantities = formData.getAll('itemQuantity[]');
    const costs = formData.getAll('itemCost[]');
    
    for (let i = 0; i < descriptions.length; i++) {
        if (descriptions[i] && quantities[i] && costs[i]) {
            items.push({
                description: descriptions[i],
                quantity: parseInt(quantities[i]),
                cost: parseFloat(costs[i])
            });
        }
    }
    
    if (items.length === 0) {
        showNotification('Please add at least one item', 'error');
        return;
    }
    
    // Close the modal first
    closeModal('printInvoiceModal');
    
    // Generate preview
    generatePrintInvoicePreview(vendorName, invoiceDate, items, formData.get('vendorLogo'), formData.get('notes'));
}

function generatePrintInvoicePreview(vendorName, invoiceDate, items, vendorLogo, notes) {
    // Calculate totals
    let subtotal = 0;
    items.forEach(item => {
        subtotal += item.quantity * item.cost;
    });
    
    // Create preview HTML
    const previewHTML = `
        <div class="print-invoice-header">
            <div>
                <h1 class="print-invoice-title">CyndyP Stitchcraft</h1>
                <p class="print-invoice-date">Invoice Date: ${new Date(invoiceDate).toLocaleDateString()}</p>
            </div>
            <div class="print-vendor-info">
                ${vendorLogo ? `<img src="${vendorLogo}" alt="${vendorName} Logo" class="print-vendor-logo">` : ''}
                <h2 class="print-vendor-name">${vendorName}</h2>
            </div>
        </div>
        
        <div class="print-invoice-items">
            <table>
                <thead>
                    <tr>
                        <th class="item-description">Description</th>
                        <th class="item-quantity">Qty</th>
                        <th class="item-cost">Unit Cost</th>
                        <th class="item-total">Total</th>
                    </tr>
                </thead>
                <tbody>
                    ${items.map(item => `
                        <tr>
                            <td class="item-description">${item.description}</td>
                            <td class="item-quantity">${item.quantity}</td>
                            <td class="item-cost">$${item.cost.toFixed(2)}</td>
                            <td class="item-total">$${(item.quantity * item.cost).toFixed(2)}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        </div>
        
        <div class="print-invoice-total">
            <div class="total-amount">Total: $${subtotal.toFixed(2)}</div>
        </div>
        
        ${notes ? `
            <div class="print-invoice-notes">
                <h4>Notes:</h4>
                <p>${notes}</p>
            </div>
        ` : ''}
        
        <div class="print-invoice-signature">
            <div>
                <div class="print-signature-line"></div>
                <div class="print-signature-label">CyndyP Stitchcraft Signature</div>
            </div>
            <div>
                <div class="print-signature-line"></div>
                <div class="print-signature-label">${vendorName} Signature</div>
            </div>
        </div>
    `;
    
    // Show preview
    const preview = document.getElementById('printInvoicePreview');
    if (!preview) {
        // Create preview element if it doesn't exist
        const previewElement = document.createElement('div');
        previewElement.id = 'printInvoicePreview';
        previewElement.className = 'print-invoice-preview';
        document.body.appendChild(previewElement);
    }
    
    document.getElementById('printInvoicePreview').innerHTML = previewHTML;
    document.getElementById('printInvoicePreview').style.display = 'block';
    
    // Scroll to preview
    document.getElementById('printInvoicePreview').scrollIntoView({ behavior: 'smooth' });
}

function printCustomInvoice() {
    const form = document.getElementById('printInvoiceForm');
    if (!form) {
        showNotification('Invoice form not found', 'error');
        return;
    }
    
    const formData = new FormData(form);
    
    // Validate required fields
    const vendorName = formData.get('vendorName');
    const invoiceDate = formData.get('invoiceDate');
    
    if (!vendorName || !invoiceDate) {
        showNotification('Please fill in all required fields', 'error');
        return;
    }
    
    // Collect items
    const items = [];
    const descriptions = formData.getAll('itemDescription[]');
    const quantities = formData.getAll('itemQuantity[]');
    const costs = formData.getAll('itemCost[]');
    
    for (let i = 0; i < descriptions.length; i++) {
        if (descriptions[i] && quantities[i] && costs[i]) {
            items.push({
                description: descriptions[i],
                quantity: parseInt(quantities[i]),
                cost: parseFloat(costs[i])
            });
        }
    }
    
    if (items.length === 0) {
        showNotification('Please add at least one item', 'error');
        return;
    }
    
    // Generate and print
    generatePrintInvoicePreview(vendorName, invoiceDate, items, formData.get('vendorLogo'), formData.get('notes'));
    
    // Wait a moment for the preview to render, then print
    setTimeout(() => {
        document.body.classList.add('printing-invoice');
        document.body.classList.remove('printing-logo-tags', 'printing-price-tags');
        window.print();
    }, 500);
}

// Add form submission handler for print invoice
document.addEventListener('DOMContentLoaded', function() {
    const printInvoiceForm = document.getElementById('printInvoiceForm');
    if (printInvoiceForm) {
        printInvoiceForm.addEventListener('submit', function(e) {
            e.preventDefault();
            printCustomInvoice();
        });
    }
    
    // Add form submission handler for price tags
    const priceTagForm = document.getElementById('priceTagForm');
    if (priceTagForm) {
        priceTagForm.addEventListener('submit', function(e) {
            e.preventDefault();
            generatePriceTags();
        });
    }
    
    const logoTagForm = document.getElementById('logoTagForm');
    if (logoTagForm) {
        logoTagForm.addEventListener('submit', function(e) {
            e.preventDefault();
            previewLogoTags(false);
        });
    }
    
    if (!window.__afterPrintLogoTagHook) {
        window.__afterPrintLogoTagHook = true;
        window.addEventListener('afterprint', () => {
            document.body.classList.remove('printing-logo-tags', 'printing-price-tags', 'printing-invoice');
            if (window.__printTitleBackup !== undefined) {
                document.title = window.__printTitleBackup;
                delete window.__printTitleBackup;
            }
        });
        window.addEventListener('beforeprint', () => {
            window.__printTitleBackup = document.title;
            const ltp = document.getElementById('logoTagPreview');
            const ptp = document.getElementById('priceTagPreview');
            const inv = document.getElementById('printInvoicePreview');

            [ptp, ltp].forEach((el) => {
                if (!el) return;
                el.style.removeProperty('padding');
                el.style.removeProperty('min-height');
                el.style.removeProperty('width');
                el.style.removeProperty('margin');
                el.style.removeProperty('background');
            });

            const logoVisible = ltp && window.getComputedStyle(ltp).display !== 'none' && (ltp.innerHTML || '').trim().length > 0;
            const priceVisible = ptp && window.getComputedStyle(ptp).display !== 'none' && (ptp.innerHTML || '').trim().length > 0;
            const invoiceVisible = inv && window.getComputedStyle(inv).display !== 'none' && (inv.innerHTML || '').trim().length > 0;
            const printingLogos = document.body.classList.contains('printing-logo-tags');

            document.body.classList.remove('printing-logo-tags', 'printing-price-tags', 'printing-invoice');

            if (printingLogos || (logoVisible && !priceVisible)) {
                document.body.classList.add('printing-logo-tags');
                document.title = 'StitchCraft-Logo-Hang-Tags';
            } else if (priceVisible) {
                document.body.classList.add('printing-price-tags');
                const mixed = ptp && ptp.querySelector('.logo-hang-tag') && ptp.querySelector('.price-tag:not(.logo-hang-tag)');
                document.title = mixed ? 'StitchCraft-Mixed-Tags' : 'StitchCraft-Price-Tags';
            } else if (invoiceVisible) {
                document.body.classList.add('printing-invoice');
            }
        });
    }
});

// Helper function to toggle vendor number field visibility in customer forms
function toggleVendorNumberField(formType) {
    const prefix = formType === 'edit' ? 'editCustomer' : 'customer';
    const checkbox = document.getElementById(`${prefix}RequiresVendorNumber`);
    const vendorNumberGroup = document.getElementById(`${prefix}VendorNumberGroup`);
    const vendorNumberInput = document.getElementById(`${prefix}VendorNumber`);
    
    if (checkbox && vendorNumberGroup) {
        if (checkbox.checked) {
            vendorNumberGroup.style.display = 'block';
            if (vendorNumberInput) {
                vendorNumberInput.required = true;
            }
        } else {
            vendorNumberGroup.style.display = 'none';
            if (vendorNumberInput) {
                vendorNumberInput.required = false;
                vendorNumberInput.value = '';
            }
        }
    }
}

// Helper function to check if a vendor requires a vendor number
function vendorRequiresVendorNumber(vendorName) {
    if (!vendorName) return false;
    const customer = customers.find(c => c.name === vendorName);
    return customer && customer.requiresVendorNumber === true;
}

// Helper function to get vendor number for a vendor
function getVendorNumber(vendorName) {
    if (!vendorName) return null;
    const customer = customers.find(c => c.name === vendorName);
    return customer && customer.requiresVendorNumber && customer.vendorNumber ? customer.vendorNumber : null;
}


// Price Tag Generation Functions
function openLogoTagModal() {
    const modal = document.getElementById('logoTagModal');
    if (!modal) {
        showNotification('Logo tag dialog not found', 'error');
        return;
    }
    // Ensure the dialog is a direct child of body (last painted) so fixed + z-index wins over header/nav.
    document.body.appendChild(modal);
    modal.style.removeProperty('display');
    modal.classList.add('logo-tag-modal-visible');
    modal.setAttribute('aria-hidden', 'false');
    debugLog('Logo tag modal opened');
}

/** Sync entry point for HTML `onclick` — catches errors and avoids async-handler quirks. */
function openLogoTagModalFromUI() {
    try {
        openLogoTagModal();
    } catch (err) {
        console.error('openLogoTagModal failed:', err);
        showNotification('Could not open logo tags. Try a hard refresh (Cmd+Shift+R).', 'error');
    }
}

const LOGO_TAG_QR_PATH = '/logos/qr-facebook.png';
/** Shown on price tag footer next to shop QR — change in one place for reprints. */
const PRICE_TAG_SOCIAL_HANDLE = '@cyndypstitchcraft';
/** 3×3 grid of 2.5in tags on US Letter. */
const TAGS_PER_LETTER_SHEET = 9;

const TAG_LAYOUTS = {
    standard: {
        key: 'standard',
        pageClass: 'tag-layout-standard',
        tagsPerSheet: 9,
        hint: '3×3 of 2.5″ square tags · 9 per US Letter sheet',
        jewelryCard: false,
        salesSign: false,
        separateLogoHangSheets: false
    },
    jewelry: {
        key: 'jewelry',
        pageClass: 'tag-layout-jewelry',
        tagsPerSheet: 6,
        hint: '3×2 jewelry cards · 2.5″ × 4″ · 6 per US Letter sheet',
        jewelryCard: true,
        salesSign: false,
        separateLogoHangSheets: true
    },
    salesSign: {
        key: 'salesSign',
        pageClass: 'tag-layout-sales-sign tag-layout-sales-sign-compact',
        tagsPerSheet: 6,
        hint: 'Sales signs · 4″ × 3″ · 6 per US Letter sheet (2×3)',
        jewelryCard: false,
        salesSign: true,
        separateLogoHangSheets: true
    },
    salesSignLarge: {
        key: 'salesSignLarge',
        pageClass: 'tag-layout-sales-sign tag-layout-sales-sign-large',
        tagsPerSheet: 2,
        hint: 'Large sales signs · 7.25″ × 4.25″ · 2 per US Letter sheet',
        jewelryCard: false,
        salesSign: true,
        separateLogoHangSheets: true
    },
    compactCard: {
        key: 'compactCard',
        pageClass: 'tag-layout-compact-card',
        tagsPerSheet: 15,
        hint: 'Compact cards · 2″ × 1.5″ · 15 per US Letter sheet (3×5)',
        jewelryCard: false,
        salesSign: false,
        twoSided: false,
        separateLogoHangSheets: true
    },
    miniHangTag: {
        key: 'miniHangTag',
        pageClass: 'tag-layout-mini-hang',
        tagsPerSheet: 20,
        hint: 'Mini hang tags · 1.5″ × 1.75″ one-sided · 20 per US Letter sheet',
        jewelryCard: false,
        salesSign: false,
        twoSided: false,
        separateLogoHangSheets: true
    },
    slimBookmark: {
        key: 'slimBookmark',
        pageClass: 'tag-layout-slim-bookmark',
        tagsPerSheet: 28,
        hint: 'Slim bookmark tags · 1⅛″ × 2.5″ one-sided · 28 per US Letter sheet',
        jewelryCard: false,
        salesSign: false,
        twoSided: false,
        separateLogoHangSheets: true
    }
};

const TAG_LAYOUT_HELP = {
    standard: 'Square hang tags for bins and shelves.',
    jewelry: 'Taller cards with pin space at the top for brooches and necklaces.',
    salesSign: 'Medium shelf signs — several per page, with bold name and price.',
    salesSignLarge: 'Extra-large signs when you want maximum impact (2 per page).',
    compactCard: 'Small one-sided cards — logos, text, QR, and vendor # on one face.',
    miniHangTag: 'Small one-sided hang tags for brooches and petite items.',
    slimBookmark: 'Narrow one-sided tags for bookmarks — all info on a single face.'
};

function getSelectedPriceTagLayout() {
    const key = document.getElementById('priceTagLayout')?.value || 'standard';
    return TAG_LAYOUTS[key] || TAG_LAYOUTS.standard;
}

function syncPriceTagLayoutHelp() {
    const layoutHelp = document.getElementById('priceTagLayoutHelp');
    const layout = getSelectedPriceTagLayout();
    if (layoutHelp) {
        layoutHelp.textContent = TAG_LAYOUT_HELP[layout.key] || TAG_LAYOUT_HELP.standard;
    }
    syncPriceTagLogoHangHelp();
}

function syncPriceTagLogoHangHelp() {
    const help = document.getElementById('priceTagLogoHangHelp');
    const layout = getSelectedPriceTagLayout();
    if (!help) return;
    if (layout.separateLogoHangSheets) {
        help.textContent =
            'Logo-only hang tags print on separate square sheets after your signs (0 = none).';
    } else {
        help.textContent =
            'Optional extras, e.g. 8 logo hang tags fill a page with 1 price tag. Use 0 for tags/signs only.';
    }
}

/** Format custom price lines; add $ when user enters plain numbers (5 → $5, 2 for 10 → 2 for $10). */
function normalizePriceTagDisplayLine(raw) {
    const text = (raw || '').trim();
    if (!text) return text;

    const forBundle = text.match(/^(\d+)\s+for\s+(.+)$/i);
    if (forBundle) {
        const qty = forBundle[1];
        let pricePart = forBundle[2].trim();
        if (!pricePart.startsWith('$') && /^\d+(\.\d{1,2})?$/.test(pricePart)) {
            const n = parseFloat(pricePart);
            if (Number.isFinite(n)) {
                pricePart = pricePart.includes('.') ? `$${n.toFixed(2)}` : `$${n}`;
            }
        }
        return `${qty} for ${pricePart}`;
    }

    if (text.startsWith('$')) {
        return text;
    }

    if (/^\d+(\.\d{1,2})?$/.test(text)) {
        const n = parseFloat(text);
        if (Number.isFinite(n)) {
            return text.includes('.') ? `$${n.toFixed(2)}` : `$${n}`;
        }
    }

    return text;
}

/** One printable price tag cell for the chosen layout. */
function formatPriceTagPriceLine(item) {
    if (item && item.priceDisplay != null && String(item.priceDisplay).trim() !== '') {
        return SecurityManager.escapeHtml(normalizePriceTagDisplayLine(item.priceDisplay));
    }
    return `$${(parseFloat(item?.price) || 0).toFixed(2)}`;
}

function buildPriceTagCellHTML(layout, parts) {
    const {
        headerClass,
        vendorLogoHTML,
        myLogoHTML,
        itemName,
        priceLine,
        vendorNumberHTML,
        side = 'front'
    } = parts;

    const safeName = SecurityManager.escapeHtml(itemName);
    const safePriceLine = priceLine;
    const social = SecurityManager.escapeHtml(PRICE_TAG_SOCIAL_HANDLE);
    const qrImg = `<img src="${LOGO_TAG_QR_PATH}" alt="Facebook QR" class="price-tag-qr">`;
    const qrFooterHTML = `
                        ${qrImg}
                        <span class="price-tag-social">${social}</span>`;

    if (layout.key === 'compactCard') {
        return `
                <div class="price-tag price-tag-compact-card">
                    <div class="${headerClass} price-tag-compact-header">
                        ${vendorLogoHTML}
                        ${myLogoHTML}
                    </div>
                    <div class="price-tag-compact-main">
                        <div class="price-tag-compact-copy">
                            <div class="price-tag-compact-title">${safeName}</div>
                            <div class="price-tag-compact-price">${safePriceLine}</div>
                            ${vendorNumberHTML}
                            <span class="price-tag-social price-tag-compact-social">${social}</span>
                        </div>
                        <div class="price-tag-compact-qr">
                            ${qrImg}
                        </div>
                    </div>
                </div>`;
    }

    if (layout.key === 'miniHangTag') {
        return `
                <div class="price-tag price-tag-mini-hang price-tag-mini-one">
                    <div class="price-tag-hang-hole" aria-hidden="true" title="Punch hole"></div>
                    <div class="${headerClass} price-tag-mini-logos">
                        ${vendorLogoHTML}
                        ${myLogoHTML}
                    </div>
                    <div class="price-tag-mini-body">
                        <div class="price-tag-mini-title">${safeName}</div>
                        <div class="price-tag-mini-price">${safePriceLine}</div>
                        ${vendorNumberHTML}
                    </div>
                    <div class="price-tag-mini-footer">
                        ${qrImg}
                        <span class="price-tag-social">${social}</span>
                    </div>
                </div>`;
    }

    if (layout.key === 'slimBookmark') {
        return `
                <div class="price-tag price-tag-slim-bookmark price-tag-slim-one">
                    <div class="price-tag-hang-hole" aria-hidden="true" title="Punch hole"></div>
                    <div class="price-tag-bookmark-ornament" aria-hidden="true"></div>
                    <div class="price-tag-slim-logos">
                        ${vendorLogoHTML ? `<div class="price-tag-slim-vendor-logo">${vendorLogoHTML}</div>` : ''}
                        ${myLogoHTML ? `<div class="price-tag-slim-my-logo">${myLogoHTML}</div>` : ''}
                    </div>
                    <div class="price-tag-slim-body">
                        <div class="price-tag-slim-title">${safeName}</div>
                        <div class="price-tag-slim-price">${safePriceLine}</div>
                        ${vendorNumberHTML}
                    </div>
                    <div class="price-tag-slim-footer">
                        ${qrImg}
                        <span class="price-tag-social">${social}</span>
                    </div>
                </div>`;
    }

    if (layout.salesSign) {
        return `
                <div class="price-tag price-tag-sales-sign">
                    <div class="${headerClass} price-tag-sales-sign-header">
                        ${vendorLogoHTML}
                        ${myLogoHTML}
                    </div>
                    <div class="price-tag-sales-sign-hero">
                        <div class="price-tag-sales-sign-title">${safeName}</div>
                        <div class="price-tag-sales-sign-price">${safePriceLine}</div>
                        ${vendorNumberHTML}
                    </div>
                    <div class="price-tag-sales-sign-foot">
                        <span class="price-tag-social">${SecurityManager.escapeHtml(PRICE_TAG_SOCIAL_HANDLE)}</span>
                        <img src="${LOGO_TAG_QR_PATH}" alt="Facebook QR" class="price-tag-qr">
                    </div>
                </div>`;
    }

    const tagClass = layout.jewelryCard ? 'price-tag price-tag-jewelry-card' : 'price-tag';
    const pinZoneHTML = layout.jewelryCard
        ? '<div class="price-tag-pin-zone" aria-hidden="true"></div>'
        : '';

    return `
                <div class="${tagClass}">
                    <div class="${headerClass}">
                        ${vendorLogoHTML}
                        ${myLogoHTML}
                    </div>
                    ${pinZoneHTML}
                    <div class="price-tag-body">
                        <div class="price-tag-item-name">${safeName}</div>
                        <div class="price-tag-price">${safePriceLine}</div>
                        ${vendorNumberHTML}
                    </div>
                    <div class="price-tag-footer">
                        ${qrFooterHTML}
                    </div>
                </div>`;
}

function brandLogoImgTag(className, altText) {
    const alt = SecurityManager.escapeHtml(altText || 'Cyndy P Stitch Craft');
    const cls = SecurityManager.escapeHtml(className || '');
    return `<img src="${BRAND_LOGO_PATH}" alt="${alt}" class="${cls}" onerror="this.onerror=null;this.src='${BRAND_LOGO_FALLBACK}'">`;
}

async function resolveLogoForLogoTags() {
    const found = await findMyLogo();
    if (found) return found;
    return BRAND_LOGO_FALLBACK;
}

/** Build one logo hang tag cell (shared by logo-only and mixed sheets). */
function buildLogoHangTagHTML(n, logoCached, qrCached) {
    return `
            <div class="price-tag logo-hang-tag" role="group" aria-label="Logo hang tag ${n}">
                <div class="logo-hang-tag-brand-row">
                    <img src="${SecurityManager.escapeHtml(logoCached)}" alt="Your brand logo" class="logo-hang-tag-brand-img">
                </div>
                <div class="price-tag-footer">
                    <img src="${SecurityManager.escapeHtml(qrCached)}" alt="Facebook QR" class="price-tag-qr">
                    <span class="price-tag-social">Find us on Facebook</span>
                </div>
            </div>`;
}

function collectLogoHangTagFragments(count, logoPath, qrPath) {
    const logoUrl = logoPath.startsWith('http') || logoPath.startsWith('/') ? logoPath : `/${logoPath}`;
    const sep = logoUrl.includes('?') ? '&' : '?';
    const logoCached = `${logoUrl}${sep}t=${Date.now()}`;
    const qrSep = qrPath.includes('?') ? '&' : '?';
    const qrCached = `${qrPath}${qrSep}t=${Date.now()}`;

    const tagFragments = [];
    for (let i = 0; i < count; i++) {
        tagFragments.push(buildLogoHangTagHTML(i + 1, logoCached, qrCached));
    }
    return tagFragments;
}

/** Chunk tag HTML fragments into US Letter sheets for the given layout. */
function chunkTagFragmentsIntoPages(tagFragments, layout = TAG_LAYOUTS.standard, options = {}) {
    const perPage = layout.tagsPerSheet || TAGS_PER_LETTER_SHEET;
    const pageClass = layout.pageClass || TAG_LAYOUTS.standard.pageClass;
    const sectionLabel = options.sectionLabel;
    let pages = [];
    for (let i = 0; i < tagFragments.length; i += perPage) {
        const pageTags = tagFragments.slice(i, i + perPage).join('');
        pages.push(`
            <div class="price-tags-page ${pageClass}">
                <div class="price-tags-grid">
                    ${pageTags}
                </div>
            </div>`);
    }
    if (!pages.length && sectionLabel) {
        return '';
    }
  if (sectionLabel && pages.length) {
        const header = `
            <div class="price-tag-sheet-section no-print" role="note">
                <h3>${SecurityManager.escapeHtml(sectionLabel)}</h3>
            </div>`;
        return header + pages.join('');
    }
    return pages.join('');
}

function buildLogoTagsSheetHTML(count, logoPath, qrPath) {
    const tagFragments = collectLogoHangTagFragments(count, logoPath, qrPath);
    const pagesHTML = chunkTagFragmentsIntoPages(tagFragments);

    return `
        <div class="logo-tags-container">
            <div class="logo-tags-toolbar no-print">
                <div>
                    <h2>Logo hang tags</h2>
                    <span class="sheet-hint">3×3 of 2.5in tags · 9 per US Letter sheet</span>
                </div>
                <div>
                    <button type="button" class="btn btn-outline" onclick="closeLogoTagPreview()">Close preview</button>
                    <button type="button" class="btn btn-primary" onclick="document.body.classList.add('printing-logo-tags'); document.body.classList.remove('printing-price-tags','printing-invoice'); window.print();">
                        <i class="fas fa-print"></i> Print
                    </button>
                </div>
            </div>
            ${pagesHTML}
        </div>`;
}

function closeLogoTagPreview() {
    const el = document.getElementById('logoTagPreview');
    if (el) {
        el.style.display = 'none';
        el.innerHTML = '';
    }
    document.body.classList.remove('printing-logo-tags', 'printing-price-tags');
}

async function previewLogoTags(alsoPrint) {
    const countRaw = parseInt(document.getElementById('logoTagCount')?.value, 10);
    const maxTags = 120;
    const count = Math.min(maxTags, Math.max(1, Number.isNaN(countRaw) ? TAGS_PER_LETTER_SHEET : countRaw));
    showLoadingSpinner('Building logo tags...', 'logo-tags');
    try {
        const logoPath = await resolveLogoForLogoTags();
        const html = buildLogoTagsSheetHTML(count, logoPath, LOGO_TAG_QR_PATH);
        const preview = document.getElementById('logoTagPreview');
        const ptp = document.getElementById('priceTagPreview');
        if (ptp) {
            ptp.style.display = 'none';
        }
        if (!preview) {
            showNotification('Preview area not found', 'error');
            return;
        }
        preview.innerHTML = html;
        preview.style.display = 'block';
        preview.style.visibility = 'visible';
        closeModal('logoTagModal');
        requestAnimationFrame(() => {
            preview.scrollIntoView({ behavior: 'smooth', block: 'start', inline: 'nearest' });
        });
        showNotification(`Preview ready — ${count} tag(s). Use Print when you are ready.`, 'success');
        if (alsoPrint) {
            setTimeout(() => {
                document.body.classList.add('printing-logo-tags');
                document.body.classList.remove('printing-price-tags', 'printing-invoice');
                window.print();
            }, 400);
        }
    } catch (err) {
        console.error('Logo tags error:', err);
        showNotification('Could not build logo tags', 'error');
    } finally {
        hideLoadingSpinner('logo-tags');
    }
}

function setPriceTagSourceMode(source) {
    const selectedRadio = document.getElementById('priceTagSourceSelected');
    const customRadio = document.getElementById('priceTagSourceCustom');
    if (source === 'custom' && customRadio) {
        customRadio.checked = true;
    } else if (selectedRadio) {
        selectedRadio.checked = true;
    }
    syncPriceTagSourceUI();
}

function getPriceTagSourceFromForm() {
    return document.getElementById('priceTagSourceCustom')?.checked ? 'custom' : 'selected';
}

function createCustomSignRowElement() {
    const row = document.createElement('div');
    row.className = 'custom-sign-row';
    row.innerHTML = `
        <div class="custom-sign-fields">
            <div class="form-group custom-sign-field-sign">
                <label>Sign text</label>
                <input type="text" class="custom-sign-label" maxlength="120" placeholder="e.g., All Bookmarks" autocomplete="off">
            </div>
            <div class="form-group custom-sign-field-price">
                <label>Price line</label>
                <input type="text" class="custom-sign-price" maxlength="60" placeholder="$5 or 3 for $15" autocomplete="off">
            </div>
            <div class="form-group custom-sign-field-copies">
                <label>Copies</label>
                <input type="number" class="custom-sign-copies" min="1" max="120" value="1" title="How many of this exact sign">
            </div>
        </div>
        <button type="button" class="btn btn-outline btn-sm custom-sign-remove" title="Remove this sign" aria-label="Remove sign row">&times;</button>
    `;
    const removeBtn = row.querySelector('.custom-sign-remove');
    if (removeBtn) {
        removeBtn.addEventListener('click', () => {
            const list = document.getElementById('priceTagCustomSignList');
            const rows = list?.querySelectorAll('.custom-sign-row') || [];
            if (rows.length <= 1) {
                showNotification('Keep at least one sign row', 'warning');
                return;
            }
            row.remove();
        });
    }
    return row;
}

function resetCustomSignList() {
    const list = document.getElementById('priceTagCustomSignList');
    if (!list) return;
    list.innerHTML = '';
    list.appendChild(createCustomSignRowElement());
}

function ensureCustomSignList(minRows = 1) {
    const list = document.getElementById('priceTagCustomSignList');
    if (!list) return;
    const existing = list.querySelectorAll('.custom-sign-row').length;
    for (let i = existing; i < minRows; i++) {
        list.appendChild(createCustomSignRowElement());
    }
}

function addCustomSignRow() {
    const list = document.getElementById('priceTagCustomSignList');
    if (!list) return;
    const maxRows = 40;
    if (list.querySelectorAll('.custom-sign-row').length >= maxRows) {
        showNotification(`Maximum ${maxRows} different signs per run`, 'warning');
        return;
    }
    list.appendChild(createCustomSignRowElement());
    list.lastElementChild?.querySelector('.custom-sign-label')?.focus();
}

function buildCustomSignItemsFromForm(shopCustomer) {
    const rows = document.querySelectorAll('#priceTagCustomSignList .custom-sign-row');
    const items = [];
    rows.forEach(row => {
        const label = row.querySelector('.custom-sign-label')?.value?.trim();
        const priceText = row.querySelector('.custom-sign-price')?.value?.trim();
        const copyRaw = parseInt(row.querySelector('.custom-sign-copies')?.value, 10);
        const copies = Math.min(120, Math.max(1, Number.isNaN(copyRaw) ? 1 : copyRaw));
        if (!label || !priceText) {
            return;
        }
        for (let i = 0; i < copies; i++) {
            items.push({
                description: label,
                name: label,
                priceDisplay: priceText,
                price: 0,
                quantity: 1,
                customer: shopCustomer
            });
        }
    });
    return items;
}

function syncPriceTagSourceUI() {
    const custom = document.getElementById('priceTagSourceCustom')?.checked;
    const selectedGroup = document.getElementById('priceTagSelectedItemsGroup');
    const customGroup = document.getElementById('priceTagCustomSignGroup');
    if (selectedGroup) {
        selectedGroup.style.display = custom ? 'none' : '';
    }
    if (customGroup) {
        customGroup.style.display = custom ? '' : 'none';
    }
    if (custom) {
        ensureCustomSignList(1);
    }
}

function openCustomSignModal() {
    openPriceTagModal({ customSign: true });
}

async function openPriceTagModal(options = {}) {
    const selectedItems = getSelectedCompletedItems();
    const useCustom = options.customSign === true || selectedItems.length === 0;

  if (!useCustom && selectedItems.length > 0) {
        await updateVendorFromSelectedItems();
    }
    
    // Populate selected items list
    const itemsList = document.getElementById('priceTagSelectedItems');
    if (itemsList) {
        itemsList.innerHTML = '';
        if (selectedItems.length === 0) {
            itemsList.innerHTML = '<p class="text-muted">No items checked. Use custom sign, or select items on the Completed tab.</p>';
        } else {
            selectedItems.forEach(item => {
                const itemDiv = document.createElement('div');
                itemDiv.className = 'price-tag-item-entry';
                itemDiv.innerHTML = `
                <strong>${SecurityManager.escapeHtml(item.description || item.name || 'Untitled')}</strong>
                <span>Qty: ${item.quantity || 1} × $${(item.price || 0).toFixed(2)} = $${((item.quantity || 1) * (item.price || 0)).toFixed(2)}</span>
            `;
                itemsList.appendChild(itemDiv);
            });
        }
    }

    setPriceTagSourceMode(useCustom ? 'custom' : 'selected');

    const addSignBtn = document.getElementById('btnAddCustomSignRow');
    if (addSignBtn && !addSignBtn.dataset.listenerAdded) {
        addSignBtn.addEventListener('click', addCustomSignRow);
        addSignBtn.dataset.listenerAdded = 'true';
    }

    if (options.customSign) {
        resetCustomSignList();
        const layoutSelect = document.getElementById('priceTagLayout');
        if (layoutSelect) {
            layoutSelect.value = 'salesSign';
        }
    } else if (useCustom) {
        ensureCustomSignList(1);
    }
    
    // Auto-load logos based on vendor name
    const vendorNameInput = document.getElementById('priceTagVendorName');
    if (vendorNameInput) {
        const vendorName = vendorNameInput.value.trim();
        if (vendorName) {
            // Load logos immediately when modal opens
            loadVendorLogos(vendorName).then(() => {
                console.log('✅ Logos loaded for vendor:', vendorName);
            });
        } else {
            // Even if vendor name is empty, try to load user's logo
            loadVendorLogos('');
        }
    }
    
    // Add event listener to auto-load logos and vendor number when vendor name changes
    if (vendorNameInput && !vendorNameInput.dataset.listenerAdded) {
        vendorNameInput.addEventListener('input', function() {
            const name = this.value.trim();
            // Always call loadVendorLogos, even if name is empty (to clear logo)
                loadVendorLogos(name);
        });
        vendorNameInput.dataset.listenerAdded = 'true';
    }
    
    const layoutSelect = document.getElementById('priceTagLayout');
    if (layoutSelect && !layoutSelect.dataset.listenerAdded) {
        layoutSelect.addEventListener('change', syncPriceTagLayoutHelp);
        layoutSelect.dataset.listenerAdded = 'true';
    }
    syncPriceTagLayoutHelp();

    const sourceSelected = document.getElementById('priceTagSourceSelected');
    const sourceCustom = document.getElementById('priceTagSourceCustom');
    if (sourceSelected && !sourceSelected.dataset.listenerAdded) {
        sourceSelected.addEventListener('change', syncPriceTagSourceUI);
        sourceSelected.dataset.listenerAdded = 'true';
    }
    if (sourceCustom && !sourceCustom.dataset.listenerAdded) {
        sourceCustom.addEventListener('change', syncPriceTagSourceUI);
        sourceCustom.dataset.listenerAdded = 'true';
    }
    syncPriceTagSourceUI();

    // Show modal
    const modal = document.getElementById('priceTagModal');
    if (modal) {
        modal.style.display = 'block';
    }
}

// Function to normalize vendor name for file lookup
function normalizeVendorName(name) {
    return name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')  // Replace non-alphanumeric with hyphens
        .replace(/^-+|-+$/g, '');     // Remove leading/trailing hyphens
}

// Function to find vendor logo file
async function findVendorLogo(vendorName) {
    if (!vendorName) return null;
    
    const normalizedName = normalizeVendorName(vendorName);
    const extensions = ['png', 'jpg', 'jpeg', 'svg', 'gif', 'webp'];
    const basePaths = ['/logos/vendors/'];
    
    // Try each base path
    for (const basePath of basePaths) {
    // Try each extension
    for (const ext of extensions) {
        const logoPath = `${basePath}${normalizedName}.${ext}`;
            console.log(`🔍 Checking vendor logo: ${logoPath}`);
        const exists = await checkFileExists(logoPath);
        if (exists) {
                console.log(`✅ Found vendor logo at: ${logoPath}`);
            return logoPath;
        }
    }
    
    // Also try with original name (with spaces/special chars replaced)
    const altName = vendorName.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
    for (const ext of extensions) {
        const logoPath = `${basePath}${altName}.${ext}`;
            console.log(`🔍 Checking vendor logo (alt): ${logoPath}`);
        const exists = await checkFileExists(logoPath);
        if (exists) {
                console.log(`✅ Found vendor logo at: ${logoPath}`);
            return logoPath;
            }
        }
    }
    
    console.log(`❌ Vendor logo not found for: ${vendorName}`);
    return null;
}

// Function to check if a file exists (with timeout to avoid too many requests)
function checkFileExists(url) {
    return new Promise((resolve) => {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 3000);

        fetch(url + '?t=' + Date.now(), {
            method: 'GET',
            signal: controller.signal,
            cache: 'no-cache'
        })
            .then((response) => {
                clearTimeout(timeoutId);
                const exists = response.ok && response.status === 200;
                if (exists) {
                    console.log(`✅ File exists: ${url}`);
                }
                resolve(exists);
            })
            .catch(() => {
                clearTimeout(timeoutId);
                const headController = new AbortController();
                const headTimeout = setTimeout(() => headController.abort(), 1500);

                fetch(url + '?t=' + Date.now(), {
                    method: 'HEAD',
                    signal: headController.signal,
                    cache: 'no-cache'
                })
                    .then((response) => {
                        clearTimeout(headTimeout);
                        const exists = response.ok;
                        if (exists) {
                            console.log(`✅ File exists (HEAD): ${url}`);
                        }
                        resolve(exists);
                    })
                    .catch(() => {
                        clearTimeout(headTimeout);
                        console.log(`❌ File not found: ${url}`);
                        resolve(false);
                    });
            });
    });
}

/** Wait for price-tag images so print does not run before logos paint. */
function waitForPriceTagImages(container, timeoutMs = 10000) {
    if (!container) return Promise.resolve();
    const imgs = [...container.querySelectorAll('img')];
    if (imgs.length === 0) return Promise.resolve();

    const waitOne = (img) => {
        if (img.complete && img.naturalWidth > 0) return Promise.resolve();
        return new Promise((resolve) => {
            const done = () => resolve();
            img.addEventListener('load', done, { once: true });
            img.addEventListener('error', done, { once: true });
        });
    };

    return Promise.race([
        Promise.all(imgs.map(waitOne)),
        new Promise((resolve) => setTimeout(resolve, timeoutMs))
    ]);
}

function vendorLogoMapLookup(vendorLogoMap, vendorName) {
    if (!vendorName || !vendorLogoMap) return undefined;
    if (vendorLogoMap[vendorName] !== undefined) {
        return vendorLogoMap[vendorName];
    }
    const target = normalizeVendorName(vendorName);
    if (!target) return undefined;
    for (const [key, path] of Object.entries(vendorLogoMap)) {
        if (normalizeVendorName(key) === target) {
            return path;
        }
    }
    return undefined;
}

/** Known shop logos — used if network existence checks time out. */
function defaultVendorLogoPath(vendorName) {
    if (!vendorName) return null;
    const norm = normalizeVendorName(vendorName);
    if (norm === 'flippin-happy' || (norm.includes('flippin') && norm.includes('happy'))) {
        return '/logos/vendors/flippin-happy.png';
    }
    return null;
}

// Function to find user's logo
async function findMyLogo() {
    const extensions = ['png', 'jpg', 'jpeg', 'svg', 'gif', 'webp'];
    const basePath = '/logos/';

    for (const ext of extensions) {
        const logoPath = `${basePath}my-logo.${ext}`;
        console.log(`🔍 Checking my logo: ${logoPath}`);
        const exists = await checkFileExists(logoPath);
        if (exists) {
            console.log(`✅ Found my logo at: ${logoPath}`);
            return logoPath;
        }
    }

    const stitchcraftPath = `${basePath}stitchcraft-logo.svg`;
    console.log(`🔍 Checking bundled logo: ${stitchcraftPath}`);
    const stitchExists = await checkFileExists(stitchcraftPath);
    if (stitchExists) {
        console.log(`✅ Found logo at: ${stitchcraftPath}`);
        return stitchcraftPath;
    }

    console.log('❌ My logo not found');
    return null;
}

// Function to check and load vendor logo if it exists
async function checkAndLoadVendorLogo(vendorName) {
    if (!vendorName || !vendorName.trim()) {
        // Clear vendor logo if vendor name is empty
        const vendorLogoInput = document.getElementById('priceTagVendorLogo');
        if (vendorLogoInput) {
            vendorLogoInput.value = '';
            vendorLogoInput.placeholder = 'Auto-loaded from /public/logos/vendors/';
        }
        return;
    }

    const vendorLogoInput = document.getElementById('priceTagVendorLogo');
    if (!vendorLogoInput) return;

    let logoPath = await findVendorLogo(vendorName);
    if (!logoPath) {
        logoPath = defaultVendorLogoPath(vendorName);
    }
    if (logoPath) {
        vendorLogoInput.value = logoPath;
        console.log(`✅ Using vendor logo path: ${logoPath}`);
    } else {
        vendorLogoInput.value = '';
        vendorLogoInput.placeholder = 'Logo not found - enter URL manually';
        console.log(`⚠️ Vendor logo not found for: ${vendorName}`);
    }
}

// Function to load vendor logos automatically
async function loadVendorLogos(vendorName) {
    // Do NOT auto-fill the "Your Logo URL" field; leave it blank by default
    // so the user explicitly opts in by typing or pasting a path/URL.
    const myLogoInput = document.getElementById('priceTagMyLogo');
    if (myLogoInput && myLogoInput.value && myLogoInput.value.trim() === '/logos/my-logo.png') {
        // If an old auto-filled value is present from a previous version, clear it
        myLogoInput.value = '';
    }
    
    // Handle vendor logo - always update when vendor name changes
    await checkAndLoadVendorLogo(vendorName);
}

function getSelectedCompletedItems() {
    const selectedItems = [];
    const checkboxes = document.querySelectorAll('.completed-item-card-checkbox:checked');
    
    checkboxes.forEach(checkbox => {
        const actualIndex = parseInt(checkbox.dataset.actualIndex, 10);
        
        if (!Number.isNaN(actualIndex) && actualIndex >= 0 && actualIndex < inventory.length) {
            const item = inventory[actualIndex];
            if (item && item.status === 'completed' && !item.isGift) {
                selectedItems.push(item);
            }
        }
    });
    
    return selectedItems;
}

async function previewPriceTags() {
    await generatePriceTags(true);
}

async function printPriceTagsFromPreview() {
    const preview = document.getElementById('priceTagPreview');
    await waitForPriceTagImages(preview);
    document.body.classList.add('printing-price-tags');
    document.body.classList.remove('printing-logo-tags', 'printing-invoice');
    pendingTagsPrintedStamp = getPriceTagSourceFromForm() === 'selected'
        && getSelectedCompletedItems().length > 0;
    window.addEventListener('afterprint', stampTagsPrintedAfterPrint, { once: true });
    window.print();
}

async function generatePriceTags(previewOnly = false) {
    const form = document.getElementById('priceTagForm');
    if (!form) {
        showNotification('Price tag form not found', 'error');
        return;
    }
    
    document.body.classList.remove('printing-logo-tags', 'printing-price-tags', 'printing-invoice');
    const logoTagPrev = document.getElementById('logoTagPreview');
    if (logoTagPrev) {
        logoTagPrev.style.display = 'none';
        logoTagPrev.innerHTML = '';
    }
    
    const formData = new FormData(form);
    let vendorName = formData.get('vendorName');
    let vendorLogo = formData.get('vendorLogo');
    let myLogo = formData.get('myLogo');
    
    // Get vendor number from customer record (not from form)
    let vendorNumber = null;
    if (vendorName) {
        vendorNumber = getVendorNumber(vendorName);
        if (vendorNumber) {
            console.log(`✅ Using vendor number from customer record: ${vendorNumber}`);
        }
    }
    
    const tagSource = getPriceTagSourceFromForm();
    let selectedItemsForTags = [];

    if (tagSource === 'custom') {
        const shopCustomer = (formData.get('vendorName') || '').trim() || 'No Customer';
        selectedItemsForTags = buildCustomSignItemsFromForm(shopCustomer);
        if (selectedItemsForTags.length === 0) {
            showNotification('Add at least one sign with text and a price line', 'warning');
            return;
        }
        if (selectedItemsForTags.length > 120) {
            showNotification('Trimmed to 120 tags maximum per print run', 'warning');
            selectedItemsForTags = selectedItemsForTags.slice(0, 120);
        }
    } else {
        selectedItemsForTags = getSelectedCompletedItems();
        if (selectedItemsForTags.length === 0) {
            showNotification('Select completed items, or switch to custom sign', 'warning');
            return;
        }
    }
    
    // Show loading spinner while checking logos
    showLoadingSpinner('Checking logos for all vendors...', 'price-tags');
    
    // Check logos for all unique vendors in selected items
    const allVendors = [...new Set(selectedItemsForTags.map(item => item.customer).filter(c => c && c !== 'No Customer'))];
    const vendorLogoMap = {}; // Map vendor name to logo path (or null if no logo)
    
    async function resolveVendorLogoForTags(name) {
        if (!name) return null;
        let path = await findVendorLogo(name);
        if (!path) {
            path = defaultVendorLogoPath(name);
        }
        return path;
    }

    // Check logo for the main vendor name if provided
    if (vendorName && !vendorLogo) {
        console.log('🔍 Checking logo for main vendor:', vendorName);
        const vendorLogoPath = await resolveVendorLogoForTags(vendorName);
        if (vendorLogoPath) {
            vendorLogo = vendorLogoPath;
            vendorLogoMap[vendorName] = vendorLogoPath;
            console.log('✅ Found logo for main vendor:', vendorName);
        } else {
            vendorLogoMap[vendorName] = null;
            console.log('⚠️ No logo found for main vendor:', vendorName);
        }
    } else if (vendorLogo) {
        vendorLogoMap[vendorName] = vendorLogo;
    }
    
    // Check logos for all other vendors in selected items
    for (const vendor of allVendors) {
        if (vendorLogoMapLookup(vendorLogoMap, vendor) !== undefined) {
            continue;
        }
        if (vendor === vendorName && vendorLogo) {
            continue;
        }
        console.log('🔍 Checking logo for vendor:', vendor);
        const vendorLogoPath = await resolveVendorLogoForTags(vendor);
        if (vendorLogoPath) {
            vendorLogoMap[vendor] = vendorLogoPath;
            console.log('✅ Found logo for vendor:', vendor);
        } else {
            vendorLogoMap[vendor] = null;
            console.log('⚠️ No logo found for vendor:', vendor);
        }
    }
    
    // Check my logo
    if (!myLogo) {
        console.log('🔍 Checking my logo');
        myLogo = await findMyLogo();
        if (myLogo) {
            console.log('✅ Found my logo');
        } else {
            console.log('⚠️ My logo not found');
            myLogo = null;
        }
    }
    
    hideLoadingSpinner('price-tags');
    
    // Log final logo status
    console.log('📋 Final logo status:', { vendorLogo, myLogo, vendorLogoMap });

    const logoHangRaw = parseInt(formData.get('logoHangCount'), 10);
    const logoHangCount = Math.min(120, Math.max(0, Number.isNaN(logoHangRaw) ? 0 : logoHangRaw));
    let logoHangPath = null;
    if (logoHangCount > 0) {
        logoHangPath = await resolveLogoForLogoTags();
    }

    const layout = getSelectedPriceTagLayout();
        
    // Generate price tags HTML with logos (pass vendorLogoMap for item-specific logos)
    const priceTagsHTML = generatePriceTagsHTML(
        selectedItemsForTags,
        vendorName,
        null,
        vendorLogo,
        myLogo,
        vendorLogoMap,
        { logoHangCount, logoHangPath, logoHangQrPath: LOGO_TAG_QR_PATH, layout }
    );
    
    // Get preview element before closing modal
    const preview = document.getElementById('priceTagPreview');
    if (!preview) {
        console.error('❌ Preview element not found!');
        closeModal('priceTagModal');
        return;
    }
    
    console.log('📋 Setting preview HTML, length:', priceTagsHTML.length);
    
    // Clear any existing content first
    preview.innerHTML = '';
    
    // Set the HTML
    preview.innerHTML = priceTagsHTML;
    preview.style.display = 'block';
    preview.style.visibility = 'visible';
    preview.style.opacity = '1';
    preview.classList.add('price-tag-preview-visible');
    
    // Make sure parent containers are visible
    let parent = preview.parentElement;
    while (parent && parent !== document.body) {
        const computedStyle = window.getComputedStyle(parent);
        if (computedStyle.display === 'none') {
            parent.style.display = 'block';
        }
        parent = parent.parentElement;
        }
        
        // Close modal
        closeModal('priceTagModal');
        
    // Wait for DOM to update and content to render, then scroll to preview
    setTimeout(() => {
        // Force a reflow to ensure content is rendered
        void preview.offsetHeight;
        
        const bounds = preview.getBoundingClientRect();
        console.log('📋 Preview bounds after setting HTML:', bounds);
        console.log('📋 Preview innerHTML length:', preview.innerHTML.length);
        console.log('📋 Preview computed display:', window.getComputedStyle(preview).display);
        
        // If still zero height, the content might not be rendering
        if (bounds.height === 0 && preview.innerHTML.length > 0) {
            console.warn('⚠️ Preview has zero height but has content, checking children...');
            const children = preview.querySelectorAll('*');
            console.log('📋 Preview has', children.length, 'child elements');
            if (children.length > 0) {
                console.log('📋 First child bounds:', children[0].getBoundingClientRect());
            }
            
            // Try scrolling anyway - sometimes it helps trigger rendering
            preview.scrollIntoView({ behavior: 'smooth', block: 'start' });
            
            // Try again after a longer delay
            setTimeout(() => {
                const newBounds = preview.getBoundingClientRect();
                console.log('✅ Preview bounds after delay:', newBounds);
                if (newBounds.height > 0) {
                    preview.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
            }, 500);
        } else if (bounds.height > 0) {
            preview.scrollIntoView({ behavior: 'smooth', block: 'start' });
            console.log('✅ Preview is visible and scrolled into view');
        } else {
            console.error('❌ Preview has no content!');
        }
    }, 100);
        
        // If not preview only, wait for logos then print
        if (!previewOnly) {
            waitForPriceTagImages(preview).then(() => {
                document.body.classList.add('printing-price-tags');
                document.body.classList.remove('printing-logo-tags', 'printing-invoice');
                window.print();
            });
        }
}

function generatePriceTagsHTML(items, vendorName, vendorNumber, vendorLogo, myLogo, vendorLogoMap = {}, extras = {}) {
    console.log('🎨 Generating price tags HTML with logos:', { vendorLogo, myLogo, vendorLogoMap, extras });

    const layout = extras.layout || TAG_LAYOUTS.standard;
    
    // Helper function to get vendor logo for an item
    const getVendorLogoForItem = (item) => {
        const itemVendor = item.customer;
        if (itemVendor && itemVendor !== 'No Customer') {
            const mapped = vendorLogoMapLookup(vendorLogoMap, itemVendor);
            if (mapped !== undefined) {
                return mapped;
            }
            const fallback = defaultVendorLogoPath(itemVendor);
            if (fallback) {
                return fallback;
            }
        }

        if (vendorLogo && itemVendor === vendorName) {
            return vendorLogo;
        }
        if (vendorName) {
            const fallback = defaultVendorLogoPath(vendorName);
            if (fallback) {
                return fallback;
            }
        }

        return null;
    };
    
    // Helper function to check if logo exists (synchronous check - we'll verify in HTML)
    const createVendorLogoHTML = (logoPath, vendorNameForLogo) => {
        if (!logoPath) return '';
        
        const logoUrl = logoPath.startsWith('/') ? logoPath : '/' + logoPath;
        const logoUrlWithCache = logoUrl + '?t=' + Date.now();
        console.log(`🖼️ Creating vendor logo img tag with src: ${logoUrlWithCache} for vendor: ${vendorNameForLogo}`);
        return `<img src="${logoUrlWithCache}" alt="${vendorNameForLogo || 'Vendor'} Logo" class="price-tag-vendor-logo" style="display: block !important; height: auto; visibility: visible !important; opacity: 1 !important;" onerror="console.error('❌ Failed to load vendor logo:', this.src); this.style.display='none';" onload="console.log('✅ Vendor logo loaded successfully:', this.src);">`;
    };
    
    const tagFragments = [];
    const frontFragments = [];
    const backFragments = [];
    
    items.forEach(item => {
        const itemName = item.description || item.name || 'Untitled';
        const priceLine = formatPriceTagPriceLine(item);
        const quantity = item.quantity || 1;
        
        // Get vendor name for this specific item (use item's customer if no global vendor)
        const itemVendorName = vendorName || item.customer || 'Vendor';
        
        // Generate one tag per quantity — push each as its own array entry
        // so page chunking counts individual tags, not items
        for (let i = 0; i < quantity; i++) {
            const itemVendorLogo = getVendorLogoForItem(item);
            const vendorLogoHTML = createVendorLogoHTML(itemVendorLogo, itemVendorName);
            
            if (!itemVendorLogo) {
                console.log(`⚠️ No vendor logo available for item from: ${itemVendorName}`);
            }
            
            let myLogoHTML = '';
            if (myLogo) {
                const logoUrl = myLogo.startsWith('/') ? myLogo : '/' + myLogo;
                const logoUrlWithCache = logoUrl + '?t=' + Date.now();
                myLogoHTML = `<img src="${logoUrlWithCache}" alt="My Logo" class="price-tag-my-logo" style="display: block !important; height: auto; visibility: visible !important; opacity: 1 !important;" onerror="this.style.display='none';" onload="this.style.border='none';">`;
            }
            
            const headerClass = !itemVendorLogo ? 'price-tag-header no-vendor-logo' : 'price-tag-header';
            
            let itemVendorNumber = vendorNumber;
            if (!itemVendorNumber && itemVendorName) {
                itemVendorNumber = getVendorNumber(itemVendorName);
            }
            const vendorNumberHTML = (itemVendorNumber && vendorRequiresVendorNumber(itemVendorName))
                ? `<div class="price-tag-vendor-number">Vendor #${SecurityManager.escapeHtml(itemVendorNumber)}</div>`
                : '';

            const partBag = {
                headerClass,
                vendorLogoHTML,
                myLogoHTML,
                itemName,
                priceLine,
                vendorNumberHTML
            };

            if (layout.twoSided) {
                frontFragments.push(buildPriceTagCellHTML(layout, { ...partBag, side: 'front' }));
                backFragments.push(buildPriceTagCellHTML(layout, { ...partBag, side: 'back' }));
            } else {
                tagFragments.push(buildPriceTagCellHTML(layout, partBag));
            }
        }
    });

    const logoHangCount = Math.max(0, extras.logoHangCount || 0);
    let hangFragments = [];
    if (logoHangCount > 0 && extras.logoHangPath) {
        hangFragments = collectLogoHangTagFragments(
            logoHangCount,
            extras.logoHangPath,
            extras.logoHangQrPath || LOGO_TAG_QR_PATH
        );
    }

    const priceCount = layout.twoSided ? frontFragments.length : tagFragments.length;
    let pagesHTML = '';
    if (layout.twoSided) {
        pagesHTML += chunkTagFragmentsIntoPages(frontFragments, layout, {
            sectionLabel: 'Sheet 1 — print fronts'
        });
        pagesHTML += chunkTagFragmentsIntoPages(backFragments, layout, {
            sectionLabel: 'Flip paper — print backs'
        });
    } else {
        pagesHTML = chunkTagFragmentsIntoPages(tagFragments, layout);
    }
    if (hangFragments.length > 0) {
        pagesHTML += chunkTagFragmentsIntoPages(hangFragments, TAG_LAYOUTS.standard);
    }

    const facesPerSheet = layout.tagsPerSheet || TAGS_PER_LETTER_SHEET;
    const priceFaceSheets = Math.ceil(priceCount / facesPerSheet) || 0;
    const priceSheets = layout.twoSided ? priceFaceSheets * 2 : priceFaceSheets;
    const hangSheets = hangFragments.length ? Math.ceil(hangFragments.length / TAGS_PER_LETTER_SHEET) : 0;
    const sheetCount = Math.max(1, priceSheets + hangSheets);
    
    // Determine header title - use vendor name if provided, otherwise show "Multiple Vendors"
    let headerTitle = vendorName || (items.length > 0 && items[0].customer ? `${items.length} Items - Multiple Vendors` : 'Price Tags');
    if (logoHangCount > 0) {
        const hangNote = layout.separateLogoHangSheets ? ' (logo hang tags on standard sheets)' : '';
        headerTitle = `${priceCount} price + ${logoHangCount} logo hang · ${sheetCount} sheet${sheetCount === 1 ? '' : 's'}${hangNote}`;
    }
    
    return `
        <div class="price-tags-container ${layout.pageClass}">
            <div class="price-tags-header">
                <div>
                    <h2>${SecurityManager.escapeHtml(headerTitle)}</h2>
                    <span class="sheet-hint">${layout.hint}</span>
                </div>
                <div>
                <button class="btn btn-outline" onclick="document.getElementById('priceTagPreview').style.display='none'">
                    <i class="fas fa-times"></i> Close
                </button>
                <button class="btn btn-primary" onclick="printPriceTagsFromPreview()">
                    <i class="fas fa-print"></i> Print
                </button>
                </div>
            </div>
            ${pagesHTML}
        </div>
    `;
}

// Function to add a project to the invoice

// Sales Management
async function updateExistingSalesWithCommission() {
    const authed = await checkAuthentication();
    if (!authed) {
        showNotification('Log in before fixing shop sale totals.', 'warning');
        promptLoginRequired('Log in to update sales data', 'fix shop sale totals');
        return;
    }

    let updated = false;
    let updatedCount = 0;
    let shopFixedCount = 0;
    
    sales.forEach((sale) => {
        if (sale.commission === undefined || sale.commissionAmount === undefined || sale.netAmount === undefined) {
            sale.commission = 0;
            sale.commissionAmount = 0;
            if (sale.netAmount === undefined) {
                sale.netAmount = parseFloat(sale.salePrice ?? sale.price ?? 0) || 0;
            }
            if (sale.amountPaid === undefined) {
                sale.amountPaid = parseFloat(sale.listedPrice ?? sale.price ?? sale.netAmount ?? 0) || 0;
            }
            updated = true;
            updatedCount++;
        }

        if (isShopConsignmentSale(sale)) {
            if (sale.lineStoreCommission2026) {
                return;
            }
            const lineTotal = getSaleAmountTowardMonthlyTotal(sale);
            const hadLineCommission = (parseFloat(sale.commissionAmount) || 0) > 0
                || (parseFloat(sale.commission) || 0) > 0;
            const netMismatch = Math.abs((parseFloat(sale.netAmount ?? sale.salePrice) || 0) - lineTotal) > 0.02;
            if (hadLineCommission || netMismatch) {
                sale.commission = 0;
                sale.commissionAmount = 0;
                sale.amountPaid = lineTotal;
                sale.netAmount = lineTotal;
                sale.salePrice = lineTotal;
                const listed = parseFloat(sale.listedPrice) || 0;
                if (listed > 0 && sale.vendorDiscountAmount === undefined) {
                    sale.vendorDiscountAmount = Math.max(0, listed - lineTotal);
                }
                updated = true;
                shopFixedCount++;
            }
        }
    });
    
    if (updated) {
        await saveDataToAPI();
        console.log(`Updated ${updatedCount} sales with commission fields; fixed ${shopFixedCount} shop sales for monthly commission model`);
        
        if (isLocalhost()) {
            const msg = shopFixedCount > 0
                ? `Updated ${updatedCount} sale(s). ${shopFixedCount} shop sale(s) now use monthly commission (line totals after vendor discount only).`
                : `Updated ${updatedCount} sales with commission fields.`;
            showNotification(msg, 'success');
        }
        
        loadSalesTable();
        if (typeof loadSalesCards === 'function') loadSalesCards();
    } else if (isLocalhost()) {
        showNotification('All sales already match the monthly shop commission model.', 'info');
    }
}

/** One-time style fix: 2026 shop rows store 10% store commission on each completed sale line. */
function applyStoreCommissionFieldsTo2026ShopSale(sale) {
    const parts = getSaleDateParts(sale.dateSold);
    if (!parts || parts.year !== 2026 || !isShopConsignmentSale(sale)) {
        return false;
    }
    const rate = SHOP_VENDOR_AUTO_COMMISSION_PERCENT;
    const lineBase = getSaleAmountTowardMonthlyTotal(sale);
    const commissionAmount = lineBase * (rate / 100);
    const netAmount = Math.max(0, lineBase - commissionAmount);

    sale.commission = rate;
    sale.commissionAmount = commissionAmount;
    sale.amountPaid = lineBase;
    sale.netAmount = netAmount;
    sale.salePrice = netAmount;
    sale.lineStoreCommission2026 = true;
    return true;
}

async function apply2026ShopStoreCommissionOnSales() {
    const authed = await checkAuthentication();
    if (!authed) {
        showNotification('Log in before updating 2026 sales.', 'warning');
        promptLoginRequired('Log in to update 2026 sales', 'apply 2026 store commission');
        return;
    }

    const toUpdate = sales.filter(s => {
        const parts = getSaleDateParts(s.dateSold);
        return parts?.year === 2026 && isShopConsignmentSale(s);
    }).length;

    if (toUpdate === 0) {
        showNotification('No 2026 shop sales found.', 'info');
        return;
    }

    const ok = confirm(
        `Apply ${SHOP_VENDOR_AUTO_COMMISSION_PERCENT}% store commission on ${toUpdate} shop sale(s) dated in 2026?\n\n` +
        'Each line will show commission and net after store cut (register amount is unchanged). Other years are not changed.'
    );
    if (!ok) return;

    let count = 0;
    sales.forEach((sale) => {
        if (applyStoreCommissionFieldsTo2026ShopSale(sale)) {
            count++;
        }
    });

    if (count === 0) {
        showNotification('No 2026 shop sales were updated.', 'info');
        return;
    }

    await saveDataToAPI();
    showNotification(`Updated ${count} shop sale(s) in 2026 with ${SHOP_VENDOR_AUTO_COMMISSION_PERCENT}% store commission.`, 'success');
    loadSalesTable();
    if (typeof loadSalesCards === 'function') loadSalesCards();
}

function loadSalesTable() {
    const tbody = document.getElementById('salesTableBody');
    if (!tbody) {
        if (typeof loadSalesCards === 'function') loadSalesCards();
        return;
    }
    populateSalesYearFilter();
    tbody.innerHTML = '';
    
    if (sales.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8" class="text-center text-muted">
                    <i class="fas fa-shopping-cart"></i><br>
                    No sales recorded yet. <a href="#" onclick="openAddSaleModal()">Record your first sale</a>
                </td>
            </tr>
        `;
        return;
    }
    
    const matchingSales = sales.filter(saleMatchesSalesTabFilters);
    if (matchingSales.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8" class="text-center text-muted">
                    No sales match the current filters.
                </td>
            </tr>
        `;
        return;
    }
    
    matchingSales.forEach((sale) => {
        const index = sales.indexOf(sale);
        if (index === -1) return;
        const row = document.createElement('tr');
        
        // Create item name without type badge
        const itemDisplay = sale.itemName;
        
        // Show description for custom items
        const descriptionDisplay = sale.saleType === 'custom' && sale.description ? 
            `<br><small class="text-muted">${sale.description}</small>` : '';
        
        // Show notes if available
        const notesDisplay = sale.notes ? 
            `<br><small class="text-muted"><i class="fas fa-sticky-note"></i> ${sale.notes}</small>` : '';
        
        // Calculate discount info for display
        const listedPrice = sale.listedPrice || sale.price || sale.netAmount || 0;
        const salePrice = sale.netAmount || sale.salePrice || sale.price || 0;
        const discount = listedPrice - salePrice;
        const discountPercent = listedPrice > 0 ? ((discount / listedPrice) * 100).toFixed(1) : 0;
        
        // Create price display
        let priceDisplay = `$${salePrice.toFixed(2)}`;
        if (listedPrice !== salePrice) {
            if (discount > 0) {
                priceDisplay = `
                    <div class="price-info">
                        <span class="sale-price">$${salePrice.toFixed(2)}</span>
                        <span class="original-price">$${listedPrice.toFixed(2)}</span>
                        <span class="discount-badge discount">${discountPercent}% off</span>
                    </div>
                `;
            } else if (discount < 0) {
                priceDisplay = `
                    <div class="price-info">
                        <span class="sale-price">$${salePrice.toFixed(2)}</span>
                        <span class="original-price">$${listedPrice.toFixed(2)}</span>
                        <span class="discount-badge markup">+${Math.abs(discountPercent)}% markup</span>
                    </div>
                `;
            }
        }
        
        // Commission and net amount display
        const commissionDisplay = sale.commission ? `${sale.commission}%` : '-';
        const commissionAmountDisplay = sale.commissionAmount ? `$${sale.commissionAmount.toFixed(2)}` : '-';
        const vendorDiscountDisplay = sale.vendorDiscount ? `${sale.vendorDiscount.toFixed ? sale.vendorDiscount.toFixed(1) : sale.vendorDiscount}%<br><small>$${(sale.vendorDiscountAmount || 0).toFixed(2)}</small>` : '-';
        const netAmountDisplay = sale.netAmount ? `$${parseFloat(sale.netAmount).toFixed(2)}` : '-';
        const listPriceDisplay = `$${listedPrice.toFixed(2)}`;
        
        row.innerHTML = `
            <td>
                <strong>${itemDisplay}</strong>
                ${descriptionDisplay}
                ${notesDisplay}
            </td>
            <td><strong>${sale.customer}</strong></td>
            <td>${listPriceDisplay}</td>
            <td>${netAmountDisplay}</td>
            <td>${commissionDisplay}</td>
            <td>${commissionAmountDisplay}</td>
            <td>${vendorDiscountDisplay}</td>
            <td>
                <div class="action-buttons">
                    <button class="btn btn-success btn-sm" onclick="dataManager.exportInvoicePDF(${index})" title="Export Invoice">
                        <i class="fas fa-file-pdf"></i>
                    </button>
                    <button class="btn btn-primary btn-sm" onclick="editSale(${index})" title="Edit Sale">
                        <i class="fas fa-edit"></i>
                    </button>
                    <button class="btn btn-danger btn-sm" onclick="deleteSale(${index})" title="Delete Sale">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </td>
        `;
        tbody.appendChild(row);
    });
    
    // Desktop table loaded
}

async function openAddSaleModal(prefill = null) {
    // Require authentication
    if (!await requireAuthentication('add a sale')) {
        return;
    }
    
    const modal = document.getElementById('addSaleModal');
    const form = document.getElementById('addSaleForm');
    
    populateItemSelect('saleItem');
    
    if (form) {
        form.reset();
        const saleDateInput = document.getElementById('saleDate');
        if (saleDateInput) {
            saleDateInput.value = getLocalISODate();
        }
        const saleSourceIndexField = document.getElementById('saleSourceIndex');
        if (saleSourceIndexField) saleSourceIndexField.value = '';
        document.getElementById('saleVendorDiscount').value = '';
        document.getElementById('saleCommission').value = '';
        document.getElementById('salePrice').value = '';
        document.getElementById('saleType').value = '';
        toggleSaleItemType();
    }
    
    if (prefill) {
        const {
            itemIndex,
            listedPrice,
            customer,
            notes,
            saleChannel,
            vendorDiscount = 0
        } = prefill;
        
        const saleTypeSelect = document.getElementById('saleType');
        if (saleTypeSelect) {
            saleTypeSelect.value = 'inventory';
            toggleSaleItemType();
        }
        
        const saleSourceIndexField = document.getElementById('saleSourceIndex');
        if (saleSourceIndexField && itemIndex !== undefined && itemIndex !== null) {
            saleSourceIndexField.value = itemIndex;
        }
        
        const saleItemSelect = document.getElementById('saleItem');
        if (saleItemSelect && itemIndex !== undefined && itemIndex !== null) {
            saleItemSelect.value = String(itemIndex);
        }
        
        if (listedPrice !== undefined && listedPrice !== null) {
            const listedPriceField = document.getElementById('listedPrice');
            if (listedPriceField) listedPriceField.value = parseFloat(listedPrice).toFixed(2);
        }
        
        const saleCustomerField = document.getElementById('saleCustomer');
        if (saleCustomerField && customer !== undefined) {
            saleCustomerField.value = customer;
        }
        
        const saleNotesField = document.getElementById('saleNotes');
        if (saleNotesField && notes) {
            saleNotesField.value = notes;
        }
        
        const saleChannelField = document.getElementById('saleChannel');
        if (saleChannelField) {
            if (saleChannel) {
                saleChannelField.checked = saleChannel !== 'individual';
            } else if (prefill.location) {
                saleChannelField.checked = true;
            }
        }
        
        const vendorDiscountField = document.getElementById('saleVendorDiscount');
        if (vendorDiscountField) {
            vendorDiscountField.value = vendorDiscount || '';
        }
        
        calculateSalePriceFromCommission();
        calculateDiscount();
    } else {
        calculateDiscount();
    }
    
    if (modal) {
        // Ensure modal is fully visible and positioned correctly
        modal.setAttribute('style', 'display: block !important; visibility: visible !important; opacity: 1 !important; position: fixed !important; top: 0 !important; left: 0 !important; width: 100vw !important; height: 100vh !important; z-index: 9999 !important; background-color: rgba(0,0,0,0.5) !important;');
        modal.classList.add('show');
        modal.classList.remove('hide');
        
        // Focus on first input after a short delay
        setTimeout(() => {
            const firstInput = modal.querySelector('input[type="text"], input[type="number"], select');
            if (firstInput) {
                firstInput.focus();
            }
        }, 100);
        
        console.log('Add Sale modal opened');
    } else {
        console.error('Add Sale modal not found');
    }
}

function calculateEditDiscount() {
    const listedPrice = parseFloat(document.getElementById('editListedPrice').value) || 0;
    const salePrice = parseFloat(document.getElementById('editSalePrice').value) || 0;
    const commission = parseFloat(document.getElementById('editSaleCommission').value) || 0;
    const vendorDiscountPercent = parseFloat(document.getElementById('editSaleVendorDiscount').value) || 0;
    const discountInfo = document.getElementById('editDiscountInfo');
    const discountAmount = document.getElementById('editDiscountAmount');
    const discountPercentage = document.getElementById('editDiscountPercentage');
    const vendorInfo = document.getElementById('editVendorDiscountInfo');
    const vendorAmountEl = document.getElementById('editVendorDiscountAmount');
    const vendorPercentEl = document.getElementById('editVendorDiscountPercentage');
    
    if (!listedPrice || !discountInfo || !discountAmount || !discountPercentage) return;
    
    const vendorDiscountAmount = listedPrice * (vendorDiscountPercent / 100);
    const commissionBase = listedPrice - vendorDiscountAmount;
    const commissionAmount = commissionBase * (commission / 100);
    const actualDiscount = listedPrice - (salePrice + commissionAmount);
    const actualDiscountPercent = listedPrice > 0 ? ((actualDiscount / listedPrice) * 100).toFixed(1) : 0;
    
    if (actualDiscount !== 0) {
        discountAmount.textContent = `$${actualDiscount.toFixed(2)}`;
        discountPercentage.textContent = `${actualDiscountPercent}%`;
        discountInfo.style.display = 'block';
    } else {
        discountInfo.style.display = 'none';
    }
    
    if (vendorInfo && vendorAmountEl && vendorPercentEl) {
        if (vendorDiscountPercent > 0) {
            vendorAmountEl.textContent = `$${vendorDiscountAmount.toFixed(2)}`;
            vendorPercentEl.textContent = `${vendorDiscountPercent.toFixed(1)}% vendor discount`;
            vendorInfo.style.display = 'block';
        } else {
            vendorInfo.style.display = 'none';
        }
    }
}

function calculateEditNetAmount() {
    const salePrice = parseFloat(document.getElementById('editSalePrice').value) || 0;
    const commission = parseFloat(document.getElementById('editSaleCommission').value) || 0;
    const listedPrice = parseFloat(document.getElementById('editListedPrice').value) || 0;
    const netAmountInfo = document.getElementById('editNetAmountInfo');
    const netAmount = document.getElementById('editNetAmount');
    
    if (salePrice > 0) {
        // salePrice is now the net amount (what you receive)
        netAmount.textContent = salePrice.toFixed(2);
        netAmountInfo.style.display = 'block';
    } else {
        netAmountInfo.style.display = 'none';
    }
}

function calculateSalePriceFromCommission() {
    const listedPrice = parseFloat(document.getElementById('listedPrice').value) || 0;
    const commission = parseFloat(document.getElementById('saleCommission').value) || 0;
    const vendorDiscountPercent = parseFloat(document.getElementById('saleVendorDiscount').value) || 0;
    const salePriceField = document.getElementById('salePrice');
    const autoCalculateInfo = document.getElementById('autoCalculateInfo');
    const shopSale = isShopSaleFormActive('add');
    
    if (listedPrice > 0 && (shopSale ? vendorDiscountPercent > 0 : (commission > 0 || vendorDiscountPercent > 0))) {
        const vendorDiscountAmount = listedPrice * (vendorDiscountPercent / 100);
        const commissionBase = listedPrice - vendorDiscountAmount;
        const netPrice = shopSale
            ? commissionBase
            : commissionBase - commissionBase * (commission / 100);
        salePriceField.value = netPrice.toFixed(2);
        
        // Show auto-calculate indicator
        autoCalculateInfo.style.display = 'block';
        
        // Trigger discount calculation
        calculateDiscount();
    } else if (listedPrice > 0 && shopSale) {
        salePriceField.value = listedPrice.toFixed(2);
        autoCalculateInfo.style.display = 'none';
        calculateDiscount();
    } else {
        // Hide auto-calculate indicator
        autoCalculateInfo.style.display = 'none';
    }
}

function calculateEditSalePriceFromCommission() {
    const listedPrice = parseFloat(document.getElementById('editListedPrice').value) || 0;
    const commission = parseFloat(document.getElementById('editSaleCommission').value) || 0;
    const vendorDiscountPercent = parseFloat(document.getElementById('editSaleVendorDiscount').value) || 0;
    const salePriceField = document.getElementById('editSalePrice');
    const autoCalculateInfo = document.getElementById('editAutoCalculateInfo');
    const shopSale = isShopSaleFormActive('edit');
    
    if (listedPrice > 0 && (shopSale ? vendorDiscountPercent > 0 : (commission > 0 || vendorDiscountPercent > 0))) {
        const vendorDiscountAmount = listedPrice * (vendorDiscountPercent / 100);
        const commissionBase = listedPrice - vendorDiscountAmount;
        const netPrice = shopSale
            ? commissionBase
            : commissionBase - commissionBase * (commission / 100);
        salePriceField.value = netPrice.toFixed(2);
        
        // Show auto-calculate indicator
        autoCalculateInfo.style.display = 'block';
        
        // Trigger discount and net amount calculations
        calculateEditDiscount();
        calculateEditNetAmount();
    } else if (listedPrice > 0 && shopSale) {
        salePriceField.value = listedPrice.toFixed(2);
        autoCalculateInfo.style.display = 'none';
        calculateEditDiscount();
        calculateEditNetAmount();
    } else {
        // Hide auto-calculate indicator
        autoCalculateInfo.style.display = 'none';
    }
}

function toggleSaleItemType() {
    const saleType = document.getElementById('saleType').value;
    const inventoryFields = document.getElementById('inventorySaleFields');
    const customFields = document.getElementById('customSaleFields');
    const saleItemSelect = document.getElementById('saleItem');
    
    if (saleType === 'inventory') {
        inventoryFields.style.display = 'block';
        customFields.style.display = 'none';
        saleItemSelect.required = false;
        document.getElementById('customItemName').required = false;
        populateItemSelect('saleItem');
    } else if (saleType === 'custom') {
        inventoryFields.style.display = 'none';
        customFields.style.display = 'block';
        saleItemSelect.required = false;
        document.getElementById('customItemName').required = true;
    } else {
        inventoryFields.style.display = 'none';
        customFields.style.display = 'none';
        saleItemSelect.required = false;
        document.getElementById('customItemName').required = false;
    }
}

function syncEditSaleItemNameFromDropdown() {
    const select = document.getElementById('editSaleItem');
    const nameField = document.getElementById('editSaleItemName');
    if (!select || !nameField || !select.value) return;
    const parsedIndex = parseInt(select.value, 10);
    if (Number.isNaN(parsedIndex) || !inventory[parsedIndex]) return;
    const fromItem = getInventoryItemDisplayName(inventory[parsedIndex], '');
    if (fromItem && !nameField.value.trim()) nameField.value = fromItem;
}

function syncSaleItemNameFromDropdown() {
    const select = document.getElementById('saleItem');
    const nameField = document.getElementById('saleItemName');
    if (!select || !nameField || !select.value) return;
    const parsedIndex = parseInt(select.value, 10);
    if (Number.isNaN(parsedIndex) || !inventory[parsedIndex]) return;
    const fromItem = getInventoryItemDisplayName(inventory[parsedIndex], '');
    if (fromItem && !nameField.value.trim()) nameField.value = fromItem;
}

function toggleEditSaleItemType(selectedIndex = null) {
    const saleType = document.getElementById('editSaleType').value;
    const inventoryFields = document.getElementById('editInventorySaleFields');
    const customFields = document.getElementById('editCustomSaleFields');
    const saleItemSelect = document.getElementById('editSaleItem');
    
    if (saleType === 'inventory') {
        if (inventoryFields) inventoryFields.style.display = 'block';
        if (customFields) customFields.style.display = 'none';
        saleItemSelect.required = false;
        const options = { includeSold: true };
        const editIdxEl = document.getElementById('editSaleIndex');
        const editIdx = editIdxEl && editIdxEl.value !== '' ? parseInt(editIdxEl.value, 10) : NaN;
        if (!Number.isNaN(editIdx) && sales[editIdx]?.id) {
            options.linkedSaleId = sales[editIdx].id;
        }
        if (selectedIndex !== null && selectedIndex !== undefined) {
            options.selectedIndex = selectedIndex;
        } else if (saleItemSelect && saleItemSelect.dataset.selectedIndex !== undefined) {
            options.selectedIndex = saleItemSelect.dataset.selectedIndex;
        }
        populateItemSelect('editSaleItem', options);
        if (saleItemSelect) {
            if (options.selectedIndex !== undefined) {
                saleItemSelect.dataset.selectedIndex = options.selectedIndex;
            } else {
                delete saleItemSelect.dataset.selectedIndex;
            }
        }
    } else if (saleType === 'custom') {
        if (inventoryFields) inventoryFields.style.display = 'none';
        if (customFields) customFields.style.display = 'block';
        saleItemSelect.required = false;
        if (saleItemSelect) {
            delete saleItemSelect.dataset.selectedIndex;
        }
    } else {
        if (inventoryFields) inventoryFields.style.display = 'none';
        if (customFields) customFields.style.display = 'none';
        saleItemSelect.required = false;
        if (saleItemSelect) {
            delete saleItemSelect.dataset.selectedIndex;
        }
    }
}

function calculateDiscount() {
    const listedPrice = parseFloat(document.getElementById('listedPrice').value) || 0;
    const salePrice = parseFloat(document.getElementById('salePrice').value) || 0;
    const commission = parseFloat(document.getElementById('saleCommission').value) || 0;
    const vendorDiscountPercent = parseFloat(document.getElementById('saleVendorDiscount').value) || 0;
    
    const discountInfo = document.getElementById('discountInfo');
    const discountAmount = document.getElementById('discountAmount');
    const discountPercentage = document.getElementById('discountPercentage');
    const vendorInfo = document.getElementById('vendorDiscountInfo');
    const vendorAmountEl = document.getElementById('vendorDiscountAmount');
    const vendorPercentEl = document.getElementById('vendorDiscountPercentage');
    
    if (!discountInfo || !discountAmount || !discountPercentage) return;
    
    if (listedPrice > 0) {
        const vendorDiscountAmount = listedPrice * (vendorDiscountPercent / 100);
        const commissionBase = listedPrice - vendorDiscountAmount;
        const commissionAmount = commissionBase * (commission / 100);
        const actualDiscount = listedPrice - (salePrice + commissionAmount);
        const actualDiscountPercent = listedPrice > 0 ? ((actualDiscount / listedPrice) * 100).toFixed(1) : 0;
        
        if (actualDiscount > 0) {
            discountAmount.textContent = `Discount: $${actualDiscount.toFixed(2)}`;
            discountPercentage.textContent = `${actualDiscountPercent}% off`;
            discountInfo.style.display = 'block';
            discountInfo.className = 'discount-info discount-applied';
        } else if (actualDiscount < 0) {
            discountAmount.textContent = `Markup: $${Math.abs(actualDiscount).toFixed(2)}`;
            discountPercentage.textContent = `${Math.abs(actualDiscountPercent)}% markup`;
            discountInfo.style.display = 'block';
            discountInfo.className = 'discount-info markup-applied';
        } else {
            discountAmount.textContent = 'No discount';
            discountPercentage.textContent = 'Full price';
            discountInfo.style.display = 'block';
            discountInfo.className = 'discount-info no-discount';
        }
        
        if (vendorInfo && vendorAmountEl && vendorPercentEl) {
            if (vendorDiscountPercent > 0) {
                vendorAmountEl.textContent = `Vendor discount: $${vendorDiscountAmount.toFixed(2)}`;
                vendorPercentEl.textContent = `${vendorDiscountPercent.toFixed(1)}% vendor discount`;
                vendorInfo.style.display = 'block';
            } else {
                vendorInfo.style.display = 'none';
            }
        }
    } else {
        discountInfo.style.display = 'none';
        if (vendorInfo) vendorInfo.style.display = 'none';
    }
}

async function handleAddSale(e) {
    e.preventDefault();
    
    const saleType = document.getElementById('saleType').value;
    const saleChannel = document.getElementById('saleChannel').checked ? 'shop' : 'individual';
    const saleSourceIndexField = document.getElementById('saleSourceIndex');
    const sourceIndex = saleSourceIndexField ? saleSourceIndexField.value : '';
    const listedPrice = parseFloat(document.getElementById('listedPrice').value) || 0;
    let salePrice = parseFloat(document.getElementById('salePrice').value) || 0;
    const customer = document.getElementById('saleCustomer').value || 'No Customer/Location';
    const dateSold = document.getElementById('saleDate').value;
    const notes = document.getElementById('saleNotes').value;
    const commission = parseFloat(document.getElementById('saleCommission').value) || 0;
    const vendorDiscountPercent = parseFloat(document.getElementById('saleVendorDiscount').value) || 0;
    const financials = computeSaleFinancials({
        listedPrice,
        vendorDiscountPercent,
        commissionPercent: commission,
        saleChannel,
        customer,
        salePriceInput: salePrice
    });
    if (!salePrice && listedPrice > 0) {
        salePrice = financials.salePrice;
        const salePriceField = document.getElementById('salePrice');
        if (salePriceField) salePriceField.value = salePrice.toFixed(2);
    }
    const {
        vendorDiscountAmount,
        amountPaid: commissionBase,
        commissionAmount,
        netAmount,
        discountValue,
        discountPercentValue
    } = financials;
    const commissionResolved = financials.commission;
    
    // All fields are now optional - no validation required
    let newSale;
    
    let linkedItemIndex = null;
    let linkedItem = null;
    
    if (saleType === 'inventory') {
        // Handle inventory item sale
        let selectedItemIndex = document.getElementById('saleItem').value;
        if (!selectedItemIndex && sourceIndex !== '') {
            selectedItemIndex = sourceIndex;
        }
        if (selectedItemIndex !== '' && selectedItemIndex !== null && selectedItemIndex !== undefined) {
            const parsedIndex = parseInt(selectedItemIndex);
            if (!Number.isNaN(parsedIndex) && parsedIndex >= 0 && parsedIndex < inventory.length) {
                linkedItemIndex = parsedIndex;
                linkedItem = inventory[parsedIndex];
            }
        }
        
        const manualItemName = document.getElementById('saleItemName')?.value.trim() || '';

        // Item selection is now optional
        if (!linkedItem) {
            // Create a generic sale without specific inventory item
        newSale = {
            itemName: manualItemName || 'Inventory Item (Not Specified)',
            customer: customer,
            location: '',
            listedPrice: listedPrice,
                salePrice: salePrice,
            commission: commissionResolved,
            commissionAmount: commissionAmount,
            netAmount: netAmount,
                discount: discountValue,
                discountPercent: discountPercentValue,
                vendorDiscount: vendorDiscountPercent,
                vendorDiscountAmount: vendorDiscountAmount,
                amountPaid: commissionBase,
            dateSold: dateSold,
            itemIndex: null,
            saleType: 'inventory',
            saleChannel: saleChannel || 'individual',
            notes: notes
        };
        } else {
            if (linkedItem.type === 'project' && linkedItem.isGift) {
                showNotification('This project is marked as a gift and cannot be sold.', 'error');
                return;
            }
            newSale = {
                itemName: manualItemName || getInventoryItemDisplayName(linkedItem, 'Inventory Item'),
                customer: customer,
                location: linkedItem.location,
                listedPrice: listedPrice,
                salePrice: salePrice,
                commission: commissionResolved,
                commissionAmount: commissionAmount,
                netAmount: netAmount,
                discount: discountValue,
                discountPercent: discountPercentValue,
                vendorDiscount: vendorDiscountPercent,
                vendorDiscountAmount: vendorDiscountAmount,
                amountPaid: commissionBase,
                dateSold: dateSold,
                itemIndex: linkedItemIndex,
                saleType: 'inventory',
                saleChannel: saleChannel || 'individual',
                notes: notes
            };
            
            // Update item status to sold
            linkedItem.status = 'sold';
        }
        
    } else if (saleType === 'custom') {
        // Handle custom item sale
        const itemName = document.getElementById('customItemName').value.trim() || 'Custom Item';
        const description = document.getElementById('customItemDescription').value.trim();
        
        newSale = {
            itemName: itemName,
            customer: customer,
            location: '',
            listedPrice: listedPrice,
            salePrice: salePrice,
            commission: commissionResolved,
            commissionAmount: commissionAmount,
            netAmount: netAmount,
            discount: discountValue,
            discountPercent: discountPercentValue,
            vendorDiscount: vendorDiscountPercent,
            vendorDiscountAmount: vendorDiscountAmount,
            amountPaid: commissionBase,
            dateSold: dateSold,
            itemIndex: null, // No inventory item
            saleType: 'custom',
            saleChannel: saleChannel || 'individual',
            description: description,
            notes: notes
        };
    } else {
        // No sale type selected - create a generic sale
        newSale = {
            itemName: 'General Sale',
            customer: customer,
            location: '',
            listedPrice: listedPrice,
            salePrice: salePrice,
            commission: commissionResolved,
            commissionAmount: commissionAmount,
            netAmount: netAmount,
            discount: discountValue,
            discountPercent: discountPercentValue,
            vendorDiscount: vendorDiscountPercent,
            vendorDiscountAmount: vendorDiscountAmount,
            amountPaid: commissionBase,
            dateSold: dateSold,
            itemIndex: null,
            saleType: 'general',
            saleChannel: saleChannel || 'individual',
            notes: notes
        };
    }
    
    newSale.id = generateSaleId();
    sales.push(newSale);
    
    if (linkedItem) {
        linkedItem.saleId = newSale.id;
    }
    
    await saveData();
    loadSalesCards();
    loadMobileSalesCards();
    loadSalesTable();
    loadInventoryTable();
    
    hideLoadingSpinner('add-sale');
    
    closeModal('addSaleModal');
    if (saleSourceIndexField) saleSourceIndexField.value = '';
    
    showNotification('Sale recorded successfully!', 'success');
}

// Utility Functions
function populateCustomerSelect(selectId) {
    const select = document.getElementById(selectId);
    
    if (!select) {
        console.warn(`populateCustomerSelect: Element with id '${selectId}' not found`);
        return;
    }
    
    const currentValue = select.value; // Save current value
    console.log(`populateCustomerSelect(${selectId}): currentValue = "${currentValue}"`);
    console.log(`Available customers:`, customers.map(c => c.name));
    
    // Use appropriate default option text based on context (filter vs form)
    const isFilter = selectId.includes('Filter');
    const defaultOptionText = isFilter ? 'All Customers' : 'Select Customer';
    select.innerHTML = `<option value="">${defaultOptionText}</option>`;
    const defaultShop = getDefaultShopCustomer();
    if (defaultShop && !isFilter && !customers.some(c => c.name === defaultShop)) {
        const defaultOpt = document.createElement('option');
        defaultOpt.value = defaultShop;
        defaultOpt.textContent = defaultShop;
        select.appendChild(defaultOpt);
    }
    customers.forEach(customer => {
        const option = document.createElement('option');
        option.value = customer.name;
        option.textContent = customer.name;
        select.appendChild(option);
    });
    
    // Restore the previous value if it exists
    if (currentValue) {
        // Try to find an exact match first
        const exactMatch = Array.from(select.options).find(option => option.value === currentValue);
        if (exactMatch) {
            select.value = currentValue;
            console.log(`Restored value to: "${select.value}"`);
        } else {
            // Try case-insensitive match
            const caseInsensitiveMatch = Array.from(select.options).find(option => 
                option.value.toLowerCase() === currentValue.toLowerCase()
            );
            if (caseInsensitiveMatch) {
                select.value = caseInsensitiveMatch.value;
                console.log(`Restored value (case-insensitive) to: "${select.value}"`);
            } else {
                console.log(`Could not find match for: "${currentValue}"`);
                console.log(`Available options:`, Array.from(select.options).map(opt => `"${opt.value}"`));
            }
        }
    } else {
        console.log(`No current value to restore`);
    }
}

function populateItemSelect(selectId, options = {}) {
    const select = document.getElementById(selectId);
    select.innerHTML = '<option value="">Select Item</option>';
    
    const includeSold = options.includeSold || false;
    const selectedIndex = options.selectedIndex !== undefined ? parseInt(options.selectedIndex) : null;
    const linkedSaleId = options.linkedSaleId || null;
    
    inventory.forEach((item, index) => {
        const linkedToThisSale = linkedSaleId && item.saleId === linkedSaleId;
        if (item.status !== 'sold' || includeSold || index === selectedIndex || linkedToThisSale) {
            if (item.type === 'project' && item.isGift && index !== selectedIndex && !linkedToThisSale) {
                return;
            }
            const option = document.createElement('option');
            option.value = index;
            const customerDisplay = item.customer || 'No Customer';
            option.textContent = `${getInventoryItemDisplayName(item, 'Untitled')} - ${customerDisplay} (${item.status})`;
            if (index === selectedIndex) {
                option.selected = true;
            }
            select.appendChild(option);
        }
    });
}

function updateLocationFilters() {
    const locations = [...new Set([
        ...inventory.map(item => item.location),
        ...customers.map(customer => customer.location)
    ].filter(loc => loc && String(loc).trim() && String(loc).toLowerCase() !== 'not specified'))];

    const locationFilter = document.getElementById('locationFilter');
    if (!locationFilter) return;
    const currentValue = locationFilter.value;
    locationFilter.innerHTML = '<option value="">All Locations</option>';
    locations.forEach(location => {
        const option = document.createElement('option');
        option.value = location;
        option.textContent = location;
        locationFilter.appendChild(option);
    });
    if ([...locationFilter.options].some(o => o.value === currentValue)) {
        locationFilter.value = currentValue;
    }
}

function isReportShopCustomerName(name) {
    const n = String(name || '').trim();
    if (!n) return false;
    const lower = n.toLowerCase();
    return lower !== 'not specified'
        && lower !== 'no customer'
        && lower !== 'no customer/location'
        && !lower.startsWith('no customer');
}

function collectReportShopCustomerNames() {
    const names = new Set();
    (inventory || []).forEach(item => {
        if (isReportShopCustomerName(item.customer)) names.add(String(item.customer).trim());
    });
    (sales || []).forEach(sale => {
        if (isReportShopCustomerName(sale.customer)) names.add(String(sale.customer).trim());
    });
    (customers || []).forEach(c => {
        const label = c.name || c.customer;
        if (isReportShopCustomerName(label)) names.add(String(label).trim());
    });
    return [...names].sort((a, b) => a.localeCompare(b));
}

function updateCustomerFilters() {
    const customerNames = [...new Set(inventory.map(item => item.customer).filter(customer => customer))];
    
    // Update projects tab customer filter
    const customerFilter = document.getElementById('customerFilter');
    if (customerFilter) {
        const currentValue = customerFilter.value;
        customerFilter.innerHTML = '<option value="">All Customers</option>';
        customerNames.forEach(customer => {
            const option = document.createElement('option');
            option.value = customer;
            option.textContent = customer;
            customerFilter.appendChild(option);
        });
        customerFilter.value = currentValue;
    }
    
    // Update WIP tab customer filter
    const wipCustomerFilter = document.getElementById('wipCustomerFilter');
    if (wipCustomerFilter) {
        const currentValue = wipCustomerFilter.value;
        wipCustomerFilter.innerHTML = '<option value="">All Customers</option>';
        customerNames.forEach(customer => {
            const option = document.createElement('option');
            option.value = customer;
            option.textContent = customer;
            wipCustomerFilter.appendChild(option);
        });
        wipCustomerFilter.value = currentValue;
    }
    
    // Update Sales tab customer filter
    const salesCustomerFilter = document.getElementById('salesCustomerFilter');
    if (salesCustomerFilter) {
        const currentValue = salesCustomerFilter.value;
        salesCustomerFilter.innerHTML = '<option value="">All Customers</option>';
        customerNames.forEach(customer => {
            const option = document.createElement('option');
            option.value = customer;
            option.textContent = customer;
            salesCustomerFilter.appendChild(option);
        });
        salesCustomerFilter.value = currentValue;
    }
    
    if (typeof populateSalesYearFilter === 'function') {
        populateSalesYearFilter();
    }
}

// Clear all filters on the projects tab
function clearProjectsFilters() {
    // Clear search input
    const searchInput = document.getElementById('searchItems');
    if (searchInput) {
        searchInput.value = '';
    }
    
    // Clear all select filters
    const filters = [
        'statusFilter',
        'customerFilter',
        'locationFilter',
        'priorityFilter',
        'dateRangeFilter'
    ];
    
    filters.forEach(filterId => {
        const filterElement = document.getElementById(filterId);
        if (filterElement) {
            filterElement.value = '';
        }
    });
    
    // Clear saved filter state
    if (filterState['projects']) {
        filterState['projects'] = {};
    }
    
    // Re-apply filters (which will now show all items)
    filterItems();

    // Also reload cards view if it's active
    if (typeof loadProjectsCards === 'function') {
        loadProjectsCards();
    }

    showNotification('Filters cleared', 'success');
}

// Clear all filters on the inventory tab
function clearInventoryFilters() {
    const searchInput = document.getElementById('inventorySearch');
    if (searchInput) {
        searchInput.value = '';
    }
    
    const filters = [
        'inventoryStatusFilter',
        'inventoryCategoryFilter',
        'inventoryLocationFilter'
    ];
    
    filters.forEach(filterId => {
        const filterElement = document.getElementById(filterId);
        if (filterElement) {
            filterElement.value = '';
        }
    });
    
    // Re-apply filters
    filterInventory();
    
    showNotification('Filters cleared', 'success');
}

// Clear all filters on the WIP tab
function clearWIPFilters() {
    const searchInput = document.getElementById('wipSearch');
    if (searchInput) {
        searchInput.value = '';
    }
    
    const filters = [
        'wipStatusFilter',
        'wipCustomerFilter',
        'wipPriorityFilter'
    ];
    
    filters.forEach(filterId => {
        const filterElement = document.getElementById(filterId);
        if (filterElement) {
            filterElement.value = '';
        }
    });
    
    // Clear saved filter state
    if (filterState['wip']) {
        filterState['wip'] = {};
    }
    
    // Re-apply filters
    filterWIP();
    
    showNotification('Filters cleared', 'success');
}

// Clear all filters on the sales tab
function clearSalesFilters() {
    const searchInput = document.getElementById('salesSearch');
    if (searchInput) {
        searchInput.value = '';
    }
    
    const customerFilter = document.getElementById('salesCustomerFilter');
    if (customerFilter) {
        customerFilter.value = '';
    }
    
    const yearFilter = document.getElementById('salesYearFilter');
    if (yearFilter) {
        yearFilter.value = '';
    }

    const quarterFilter = document.getElementById('salesQuarterFilter');
    if (quarterFilter) {
        quarterFilter.value = '';
    }

    const monthFilter = document.getElementById('salesMonthFilter');
    if (monthFilter) {
        monthFilter.value = '';
    }
    
    // Re-apply filters by reloading sales cards
    loadSalesCards();
    if (typeof loadSalesTable === 'function') {
        loadSalesTable();
    }
    if (typeof loadMobileSalesCards === 'function') {
        loadMobileSalesCards();
    }
    
    showNotification('Filters cleared', 'success');
}


// Clear all filters on the reports tab
function clearReportsFilters() {
    const locationFilter = document.getElementById('reportLocationFilter');
    if (locationFilter) {
        locationFilter.value = '';
    }
    
    const statusFilter = document.getElementById('reportStatusFilter');
    if (statusFilter) {
        statusFilter.value = '';
    }
    
    const dateFilter = document.getElementById('reportDateFilter');
    if (dateFilter) {
        dateFilter.value = '';
    }
    
    const startDate = document.getElementById('reportStartDate');
    if (startDate) {
        startDate.value = '';
    }
    
    const endDate = document.getElementById('reportEndDate');
    if (endDate) {
        endDate.value = '';
    }

    const reportYear = document.getElementById('reportYearFilter');
    if (reportYear) reportYear.value = '';
    const reportMonth = document.getElementById('reportMonthFilter');
    if (reportMonth) reportMonth.value = '';
    
    lastReportsGenerator = null;
    const reportContent = document.getElementById('reportContent');
    if (reportContent) {
        reportContent.innerHTML = `
            <div class="welcome-message">
                <i class="fas fa-chart-line"></i>
                <h3>Welcome to Reports & Analytics</h3>
                <p>Set a date range and click <strong>Apply</strong>, then choose a quick report. Use <strong>Sales Report</strong> for sales by month (e.g. October).</p>
            </div>`;
    }
    updateReportsDashboardFromFilters();
    showNotification('Filters cleared', 'success');
}

function filterItems() {
    // For now, just reload the table with current filters
    // The grouping will handle the filtering logic
    loadInventoryTable();
    
    // Apply filters by hiding/showing customer groups
    const searchTerm = document.getElementById('searchItems').value.toLowerCase();
    const statusFilter = document.getElementById('statusFilter').value;
    const customerFilter = document.getElementById('customerFilter').value;
    const locationFilter = document.getElementById('locationFilter').value;
    const priorityFilter = document.getElementById('priorityFilter').value;
    const dateRangeFilter = document.getElementById('dateRangeFilter').value;
    
    // Get all customer headers and groups
    const customerHeaders = document.querySelectorAll('.customer-header');
    const customerGroups = document.querySelectorAll('.customer-group');
    
    const now = new Date();
    
    customerHeaders.forEach((header, index) => {
        const group = customerGroups[index];
        if (!group) return; // Skip if group doesn't exist
        const customerName = header.querySelector('strong').textContent;
        const projectRows = group.querySelectorAll('.project-row');
        
        let hasVisibleProjects = false;
        
        projectRows.forEach(projectRow => {
            const projectName = projectRow.querySelector('.project-name strong')?.textContent.toLowerCase() || '';
            const status = projectRow.querySelector('.status-badge')?.textContent || '';
            const notes = projectRow.querySelector('.project-notes')?.textContent.toLowerCase() || '';
            
            // Get priority from data attribute (preferred) or element
            let priority = projectRow.dataset.priority || 'medium';
            if (!priority || priority === '') {
                const priorityElement = projectRow.querySelector('.priority');
                priority = priorityElement ? priorityElement.textContent.toLowerCase() : 'medium';
            } else {
                priority = priority.toLowerCase();
            }
            
            // Get date from data attribute (preferred) or element
            let itemDate = null;
            if (projectRow.dataset.dueDate) {
                itemDate = new Date(projectRow.dataset.dueDate);
            } else if (projectRow.dataset.dateAdded) {
                itemDate = new Date(projectRow.dataset.dateAdded);
            } else {
                // Fallback to element text
                const dueDateElement = projectRow.querySelector('.due-date') || projectRow.querySelector('[data-due-date]');
                if (dueDateElement) {
                    const dateText = dueDateElement.textContent || dueDateElement.dataset.dueDate;
                    if (dateText && dateText !== 'Not set' && dateText !== 'No due date') {
                        try {
                            itemDate = new Date(dateText);
                        } catch (e) {
                            // Invalid date, leave as null
                        }
                    }
                }
            }
            
            // Apply filters
            const matchesSearch = projectName.includes(searchTerm) || 
                                customerName.toLowerCase().includes(searchTerm) ||
                                notes.includes(searchTerm);
            const matchesStatus = !statusFilter || status === statusFilter;
            const matchesCustomer = !customerFilter || customerName === customerFilter;
            const matchesLocation = !locationFilter || true; // Location filtering would need to be added to project data
            const matchesPriority = !priorityFilter || priority === priorityFilter.toLowerCase();
            
            // Date range filter
            let matchesDateRange = true;
            if (dateRangeFilter && itemDate) {
                switch (dateRangeFilter) {
                    case 'today':
                        matchesDateRange = itemDate.toDateString() === now.toDateString();
                        break;
                    case 'week':
                        const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
                        matchesDateRange = itemDate >= weekAgo;
                        break;
                    case 'month':
                        const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
                        matchesDateRange = itemDate >= monthAgo;
                        break;
                    case 'quarter':
                        const quarterAgo = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
                        matchesDateRange = itemDate >= quarterAgo;
                        break;
                    case 'year':
                        const yearAgo = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
                        matchesDateRange = itemDate >= yearAgo;
                        break;
                }
            } else if (dateRangeFilter && !itemDate) {
                matchesDateRange = false; // No date means it doesn't match any date range
            }
            
            if (matchesSearch && matchesStatus && matchesCustomer && matchesLocation && matchesPriority && matchesDateRange) {
                projectRow.style.display = 'flex';
                hasVisibleProjects = true;
            } else {
                projectRow.style.display = 'none';
            }
        });
        
        // Show/hide customer group based on whether it has visible projects
        if (hasVisibleProjects) {
            header.style.display = 'table-row';
            group.style.display = 'table-row';
        } else {
            header.style.display = 'none';
            group.style.display = 'none';
        }
    });
}

// Action Functions
function getProjectTotalPrice(item) {
    const quantity = parseFloat(item.quantity) || 1;
    const pricePerUnit = parseFloat(item.price) || 0;
    return pricePerUnit * quantity;
}

function getInventoryItemDisplayName(item, fallback = 'Inventory Item') {
    if (!item) return fallback;
    const label = (item.description || item.name || '').trim();
    return label || fallback;
}

/** Default shop commission rate on Monthly Shop Statement (applied to month total, not per line). */
/** Keep in sync with lib/shop-commission.js (Node / Keera email). */
const SHOP_VENDOR_AUTO_COMMISSION_PERCENT = 10;
/** Vendor-to-vendor discount when a vendor buys your item in the shop (per sale line). */
const V2V_VENDOR_DISCOUNT_PERCENT = 10;

function isShopConsignmentCustomer(customerRaw) {
    const n = (customerRaw || '').toLowerCase();
    return n.includes('flippin') || n.includes('first avenue');
}

function isShopConsignmentSale(sale) {
    if (!sale) return false;
    if (sale.saleChannel === 'shop') return true;
    if (sale.saleChannel === 'individual') return false;
    const n = (sale.customer || '').toLowerCase();
    return n.includes('shop') || n.includes('flippin') || n.includes('vendor') || n.includes('first avenue');
}

/** Amount that counts toward monthly shop sales (listed price minus per-line vendor discount). */
function getSaleAmountTowardMonthlyTotal(sale) {
    const listed = parseFloat(sale?.listedPrice);
    const paid = parseFloat(sale?.amountPaid);
    if (Number.isFinite(listed) && listed > 0) {
        let vendorDiscountAmount = parseFloat(sale.vendorDiscountAmount);
        if (!Number.isFinite(vendorDiscountAmount)) {
            const vendorDiscountPercent = parseFloat(sale.vendorDiscount) || 0;
            vendorDiscountAmount = listed * (vendorDiscountPercent / 100);
        }
        const defaultRegister = Math.max(0, listed - vendorDiscountAmount);
        if (Number.isFinite(paid) && paid >= 0 && Math.abs(paid - defaultRegister) > 0.009) {
            return paid;
        }
        return defaultRegister;
    }
    if (Number.isFinite(paid) && paid > 0) return paid;
    return parseFloat(sale?.salePrice || sale?.netAmount || sale?.price || 0) || 0;
}

/** Revenue/analytics amount for a sale row (shop = register total; direct = net to seller). */
function getSaleRevenueAmount(sale) {
    if (!sale) return 0;
    if (isShopConsignmentSale(sale)) {
        return getSaleAmountTowardMonthlyTotal(sale);
    }
    return parseFloat(sale.netAmount ?? sale.salePrice ?? sale.price ?? 0) || 0;
}

function ensureInventoryStableId(item, index) {
    if (!item || item._id) return item?._id;
    if (typeof newClientRecordId === 'function') {
        item._id = newClientRecordId(index);
    } else {
        item._id = `item-${Date.now()}-${index}`;
    }
    return item._id;
}

function isShopSaleFormActive(formPrefix) {
    const isEdit = formPrefix === 'edit';
    const channelEl = document.getElementById(isEdit ? 'editSaleChannel' : 'saleChannel');
    const customerEl = document.getElementById(isEdit ? 'editSaleCustomer' : 'saleCustomer');
    if (channelEl?.checked) return true;
    return isShopConsignmentCustomer(customerEl?.value);
}

/**
 * Shop consignment: store commission is monthly only; lines store amount after vendor discount.
 * Other sales: optional per-line commission reduces net to seller.
 */
function computeSaleFinancials({
    listedPrice,
    vendorDiscountPercent,
    commissionPercent,
    saleChannel,
    customer,
    salePriceInput
}) {
    const vendorDiscountAmount = listedPrice * ((parseFloat(vendorDiscountPercent) || 0) / 100);
    const amountAfterVendorDiscount = Math.max(0, listedPrice - vendorDiscountAmount);
    const isShop = saleChannel === 'shop' || isShopConsignmentCustomer(customer);

    if (isShop) {
        let salePrice = parseFloat(salePriceInput);
        if (!Number.isFinite(salePrice) || salePrice <= 0) {
            salePrice = amountAfterVendorDiscount;
        }
        const discountValue = listedPrice - salePrice;
        const discountPercentValue = listedPrice > 0
            ? ((discountValue / listedPrice) * 100).toFixed(1)
            : 0;
        return {
            vendorDiscountAmount,
            amountPaid: amountAfterVendorDiscount,
            salePrice,
            netAmount: salePrice,
            commission: 0,
            commissionAmount: 0,
            discountValue,
            discountPercentValue
        };
    }

    const commission = parseFloat(commissionPercent) || 0;
    let commissionAmount = amountAfterVendorDiscount * (commission / 100);
    if (commissionAmount < 0) commissionAmount = 0;
    let salePrice = parseFloat(salePriceInput);
    if ((!Number.isFinite(salePrice) || salePrice <= 0) && listedPrice > 0) {
        salePrice = amountAfterVendorDiscount - commissionAmount;
        if (salePrice < 0) salePrice = 0;
    }
    if (!Number.isFinite(salePrice)) salePrice = 0;
    const discountValue = listedPrice - (salePrice + commissionAmount);
    const discountPercentValue = listedPrice > 0
        ? ((discountValue / listedPrice) * 100).toFixed(1)
        : 0;
    return {
        vendorDiscountAmount,
        amountPaid: amountAfterVendorDiscount,
        salePrice,
        netAmount: salePrice,
        commission,
        commissionAmount,
        discountValue,
        discountPercentValue
    };
}

function getAutoCommissionPercentForShopCustomer(customerRaw) {
    if (isShopConsignmentCustomer(customerRaw)) {
        return SHOP_VENDOR_AUTO_COMMISSION_PERCENT;
    }
    return 0;
}

/** Disable "sold" in project status dropdowns when item is a gift; finished gifts use Gift status. */
function isProjectGift(item) {
    return !!(item && item.type === 'project' && (item.isGift || item.status === 'gift'));
}

function resolveGiftProjectStatus(status, isGift) {
    const markedGift = !!isGift || status === 'gift';
    if (!markedGift) {
        return { status: status || 'pending', isGift: false };
    }
    if (status === 'pending' || status === 'in-progress') {
        return { status, isGift: true };
    }
    return { status: 'gift', isGift: true };
}

function ensureGiftStatusOption(sel) {
    if (!sel || sel.querySelector('option[value="gift"]')) return;
    const giftOpt = document.createElement('option');
    giftOpt.value = 'gift';
    giftOpt.textContent = 'Gift';
    const soldOpt = sel.querySelector('option[value="sold"]');
    if (soldOpt) sel.insertBefore(giftOpt, soldOpt);
    else sel.appendChild(giftOpt);
}

function applyGiftRestrictionsToProjectStatusSelect(statusSelectId, isGift) {
    const sel = document.getElementById(statusSelectId);
    if (!sel) return;
    ensureGiftStatusOption(sel);
    const soldOpt = sel.querySelector('option[value="sold"]');
    if (soldOpt) soldOpt.disabled = !!isGift;
    if (isGift && (sel.value === 'sold' || sel.value === 'completed')) sel.value = 'gift';
    if (!isGift && sel.value === 'gift') sel.value = 'completed';
}

function syncGiftStatusFromSelect(statusSelectId, checkboxId) {
    const sel = document.getElementById(statusSelectId);
    const cb = document.getElementById(checkboxId);
    if (!sel) return;
    if (sel.value === 'gift') {
        if (cb) cb.checked = true;
        applyGiftRestrictionsToProjectStatusSelect(statusSelectId, true);
        return;
    }
    applyGiftRestrictionsToProjectStatusSelect(statusSelectId, !!(cb && cb.checked));
}

function wireProjectGiftCheckboxes() {
    const pairs = [
        ['itemIsGift', 'itemProjectStatus'],
        ['editProjectIsGift', 'editProjectStatus'],
        ['projectIsGift', 'projectStatus']
    ];
    pairs.forEach(([checkboxId, selectId]) => {
        const cb = document.getElementById(checkboxId);
        const sel = document.getElementById(selectId);
        if (cb && cb.dataset.giftWired !== '1') {
            cb.dataset.giftWired = '1';
            cb.addEventListener('change', () => applyGiftRestrictionsToProjectStatusSelect(selectId, cb.checked));
        }
        if (sel && sel.dataset.giftStatusWired !== '1') {
            sel.dataset.giftStatusWired = '1';
            sel.addEventListener('change', () => syncGiftStatusFromSelect(selectId, checkboxId));
        }
    });
}

function getLocalISODate(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

function toggleProjectSaleDateField(prefix) {
    const statusEl = document.getElementById(`${prefix}Status`);
    const group = document.getElementById(`${prefix}SaleDateGroup`);
    const input = document.getElementById(`${prefix}SaleDate`);
    if (!statusEl || !group) return;
    const isSold = statusEl.value === 'sold';
    group.style.display = isSold ? 'block' : 'none';
    if (isSold && input && !input.value) {
        input.value = getLocalISODate();
    }
}

function createOrUpdateSaleFromProject(index, dateSold, saleOptions = {}) {
    const item = inventory[index];
    if (!item) return;
    if (item.type === 'project' && item.isGift) return;

    if (!item.customer && getDefaultShopCustomer()) {
        item.customer = getDefaultShopCustomer();
    }
    
    ensureInventoryStableId(item, index);

    const existingSaleId = item.saleId;
    let saleRecord = existingSaleId ? sales.find(sale => sale.id === existingSaleId) : null;
    if (!saleRecord && item._id) {
        saleRecord = sales.find(sale => sale.inventoryItemId === item._id) || null;
    }
    
    const saleId = existingSaleId || saleRecord?.id || generateSaleId();
    const listedPrice = getProjectTotalPrice(item);
    const vendorDiscountPercent = Math.max(0, parseFloat(saleOptions.vendorDiscountPercent) || 0);
    const vendorDiscountAmount = listedPrice * (vendorDiscountPercent / 100);
    const commissionBase = Math.max(0, listedPrice - vendorDiscountAmount);
    let registerOverride = saleOptions.registerAmount;
    if (registerOverride != null && registerOverride !== '') {
        registerOverride = parseFloat(registerOverride);
        if (!Number.isFinite(registerOverride) || registerOverride < 0) registerOverride = null;
    } else {
        registerOverride = null;
    }
    const registerTotal = registerOverride != null ? registerOverride : commissionBase;
    const netAmount = registerTotal;
    const amountPaid = registerTotal;
    const commissionPercent = 0;
    const commissionAmount = 0;
    const discountValue = Math.max(0, listedPrice - registerTotal);
    const discountPercentValue = listedPrice > 0 ? ((discountValue / listedPrice) * 100).toFixed(1) : 0;
    const saleDate = dateSold || saleRecord?.dateSold || getLocalISODate();
    const customerName = (item.customer || '').toLowerCase();
    const isShopSale = customerName.includes('shop') || customerName.includes('flippin') || customerName.includes('vendor') || customerName.includes('first avenue');
    
    const saleData = {
        id: saleId,
        saleSource: 'project',
        itemIndex: index,
        inventoryItemId: item._id || null,
        saleType: 'inventory',
        itemName: getInventoryItemDisplayName(item, 'Project Sale'),
        customer: item.customer || 'No Customer/Location',
        location: item.location || '',
        quantity: item.quantity || 1,
        listedPrice,
        salePrice: netAmount,
        netAmount,
        commission: commissionPercent,
        commissionAmount,
        vendorDiscount: vendorDiscountPercent,
        vendorDiscountAmount,
        discount: discountValue,
        discountPercent: discountPercentValue,
        amountPaid,
        saleChannel: isShopSale ? 'shop' : 'individual',
        dateSold: saleDate,
        notes: registerOverride != null
            ? `Auto-generated from project sale. Sales bin / discounted register amount ($${registerTotal.toFixed(2)}). Shop commission is on the monthly statement.`
            : vendorDiscountPercent > 0
                ? `Auto-generated from project sale. V2V vendor discount (${vendorDiscountPercent}%). Shop commission is on the monthly statement.`
                : 'Auto-generated from project sale. Edit to adjust vendor discount; shop commission is on the monthly statement.'
    };
    
    if (saleRecord) {
        saleRecord.itemName = saleData.itemName;
        saleRecord.customer = saleData.customer;
        saleRecord.location = saleData.location;
        saleRecord.listedPrice = saleData.listedPrice;
        saleRecord.itemIndex = index;
        saleRecord.saleSource = 'project';
        saleRecord.saleType = saleRecord.saleType || 'inventory';
        saleRecord.saleChannel = saleData.saleChannel;
        saleRecord.dateSold = dateSold || saleRecord.dateSold || saleData.dateSold;
        saleRecord.salePrice = saleData.salePrice;
        saleRecord.netAmount = saleData.netAmount;
        saleRecord.amountPaid = saleData.amountPaid;
        saleRecord.commission = saleData.commission;
        saleRecord.commissionAmount = saleData.commissionAmount;
        saleRecord.vendorDiscount = saleData.vendorDiscount;
        saleRecord.vendorDiscountAmount = saleData.vendorDiscountAmount;
        saleRecord.discount = saleData.discount;
        saleRecord.discountPercent = saleData.discountPercent;
        if (!saleRecord.notes || saleRecord.notes.includes('Auto-generated')) {
            saleRecord.notes = saleData.notes;
        }
    } else {
        sales.push(saleData);
    }
    
    item.saleId = saleId;
    item.dateSold = saleDate;
}

function refreshSalesViews() {
    saveCurrentFilters('sales');
    const hasSalesCards = document.getElementById('salesCards');
    const hasMobileSales = document.getElementById('mobileSalesCards');
    const hasSalesTable = document.getElementById('salesTableBody');
    
    if (typeof loadSalesCards === 'function' && hasSalesCards) {
        loadSalesCards();
    }
    if (typeof loadMobileSalesCards === 'function' && hasMobileSales) {
        loadMobileSalesCards();
    }
    if (typeof loadSalesTable === 'function' && hasSalesTable) {
        loadSalesTable();
    }
}

async function quickStatusChange(index, newStatus) {
    const item = inventory[index];
    const statusNames = {
        'pending': 'Pending',
        'in-progress': 'In Progress',
        'completed': 'Completed',
        'gift': 'Gift',
        'sold': 'Sold'
    };
    
    if (newStatus === 'sold') {
        openMarkAsSoldModal(index);
        return;
    }

    if (item && item.isGift && newStatus === 'completed') {
        newStatus = 'gift';
    }
    if (item && item.isGift && newStatus === 'sold') {
        showNotification('Gift projects cannot be marked as sold.', 'error');
        return;
    }
    
    // Store expanded customer groups before updating
    const expandedCustomers = getCurrentlyExpandedCustomerGroups();
    
    inventory[index].status = newStatus;
    if (newStatus === 'gift') inventory[index].isGift = true;
    if (newStatus === 'completed' && !inventory[index].isGift && !inventory[index].dateCompleted) {
        inventory[index].dateCompleted = new Date().toISOString();
    }
    await saveData();
    loadInventoryTable();
    if (typeof loadWIPTab === 'function') loadWIPTab();
    if (typeof loadCompletedItemsTable === 'function' && (newStatus === 'completed' || newStatus === 'gift')) {
        loadCompletedItemsTable();
    }
    if (typeof loadProjectsCards === 'function') {
        loadProjectsCards();
    }
    refreshSalesViews();
    
    // Restore expanded customer groups after reload
    restoreExpandedCustomerGroups(expandedCustomers);
    
    showNotification(`Item status changed to ${statusNames[newStatus]}!`, 'success');
}

function markAsCompleted(index) {
    const item = inventory[index];
    const doneStatus = item && item.isGift ? 'gift' : 'completed';
    const confirmMsg = doneStatus === 'gift'
        ? 'Mark this item as a gift?'
        : 'Mark this item as completed?';
    if (confirm(confirmMsg)) {
        // Store expanded customer groups before updating
        const expandedCustomers = getCurrentlyExpandedCustomerGroups();
        
        inventory[index].status = doneStatus;
        if (doneStatus === 'gift') inventory[index].isGift = true;
        inventory[index].dateCompleted = new Date().toISOString();
        saveData();
        loadInventoryTable();
        loadWIPTab();
        
        // Restore expanded customer groups after reload
        restoreExpandedCustomerGroups(expandedCustomers);
        
        showNotification(doneStatus === 'gift' ? 'Item marked as a gift!' : 'Item marked as completed!', 'success');
    }
}

async function markAsSold(index) {
    openMarkAsSoldModal(index);
}

let pendingMarkAsSoldIndex = null;
let pendingMarkAsSoldV2v = false;

function isMarkAsSoldV2vActive() {
    const btn = document.getElementById('markAsSoldV2vBtn');
    return !!(btn && btn.classList.contains('active'));
}

function getMarkAsSoldRegisterTotal(listedPrice, v2vActive) {
    const listed = parseFloat(listedPrice) || 0;
    if (!v2vActive) return listed;
    const discount = listed * (V2V_VENDOR_DISCOUNT_PERCENT / 100);
    return Math.max(0, listed - discount);
}

function resolveMarkAsSoldRegisterTotal(listedPrice, v2vActive, registerOverride) {
    if (registerOverride != null && Number.isFinite(registerOverride) && registerOverride >= 0) {
        return registerOverride;
    }
    return getMarkAsSoldRegisterTotal(listedPrice, v2vActive);
}

function saleRegisterDiffersFromDefault(sale, listedPrice) {
    if (!sale) return false;
    const listed = parseFloat(listedPrice) || parseFloat(sale.listedPrice) || 0;
    if (listed <= 0) return false;
    const paid = parseFloat(sale.amountPaid ?? sale.salePrice ?? sale.netAmount);
    if (!Number.isFinite(paid)) return false;
    const v2v = (parseFloat(sale.vendorDiscount) || 0) > 0;
    const defaultReg = getMarkAsSoldRegisterTotal(listed, v2v);
    return Math.abs(paid - defaultReg) > 0.009;
}

function isMarkAsSoldBinActive() {
    return !!document.getElementById('markAsSoldBinCheck')?.checked;
}

function getMarkAsSoldBinRegisterAmount() {
    if (!isMarkAsSoldBinActive()) return null;
    const val = parseFloat(document.getElementById('markAsSoldRegisterAmount')?.value);
    return Number.isFinite(val) && val >= 0 ? val : null;
}

function isEditCompletedItemBinActive() {
    return !!document.getElementById('editCompletedItemBinCheck')?.checked;
}

function getEditCompletedItemBinRegisterAmount() {
    if (!isEditCompletedItemBinActive()) return null;
    const val = parseFloat(document.getElementById('editCompletedItemRegisterAmount')?.value);
    return Number.isFinite(val) && val >= 0 ? val : null;
}

function setMarkAsSoldV2vActive(active) {
    const btn = document.getElementById('markAsSoldV2vBtn');
    if (btn) btn.classList.toggle('active', !!active);
    pendingMarkAsSoldV2v = !!active;
}

function setEditCompletedItemV2vActive(active) {
    const btn = document.getElementById('editCompletedItemV2vBtn');
    if (btn) btn.classList.toggle('active', !!active);
}

function setMarkAsSoldBinUi(active, amount) {
    const check = document.getElementById('markAsSoldBinCheck');
    const group = document.getElementById('markAsSoldBinAmountGroup');
    const input = document.getElementById('markAsSoldRegisterAmount');
    if (check) check.checked = !!active;
    if (group) group.hidden = !active;
    if (input && amount != null && Number.isFinite(amount)) {
        input.value = amount.toFixed(2);
    } else if (input && !active) {
        input.value = '';
    }
}

function setEditCompletedItemBinUi(active, amount) {
    const check = document.getElementById('editCompletedItemBinCheck');
    const group = document.getElementById('editCompletedItemBinAmountGroup');
    const input = document.getElementById('editCompletedItemRegisterAmount');
    if (check) check.checked = !!active;
    if (group) group.hidden = !active;
    if (input && amount != null && Number.isFinite(amount)) {
        input.value = amount.toFixed(2);
    } else if (input && !active) {
        input.value = '';
    }
}

function toggleMarkAsSoldBinDiscount() {
    const active = isMarkAsSoldBinActive();
    const group = document.getElementById('markAsSoldBinAmountGroup');
    if (group) group.hidden = !active;
    if (active) {
        setMarkAsSoldV2vActive(false);
    }
    updateMarkAsSoldModalPricing();
}

function toggleEditCompletedItemBinDiscount() {
    const active = isEditCompletedItemBinActive();
    const group = document.getElementById('editCompletedItemBinAmountGroup');
    if (group) group.hidden = !active;
    if (active) {
        setEditCompletedItemV2vActive(false);
    }
    updateEditCompletedItemPricing();
}

/** Cached index.html may lag behind script.js — inject sales-bin fields when missing. */
function ensureSalesBinDiscountUi() {
    const markSoldModal = document.getElementById('markAsSoldModal');
    if (markSoldModal && !document.getElementById('markAsSoldBinCheck')) {
        const saleDateGroup = document.getElementById('markAsSoldDate')?.closest('.form-group');
        if (saleDateGroup) {
            const wrapper = document.createElement('div');
            wrapper.className = 'form-group mark-sold-bin-group';
            wrapper.style.textAlign = 'left';
            wrapper.style.marginTop = '1rem';
            wrapper.innerHTML = `
                <label class="mark-sold-bin-toggle" for="markAsSoldBinCheck">
                    <input type="checkbox" id="markAsSoldBinCheck" onchange="toggleMarkAsSoldBinDiscount()">
                    Sales bin / discounted price
                </label>
                <small class="form-help">Sold below tag price (e.g. clearance bin). Separate from V2V — enter what the register rang up.</small>
                <div id="markAsSoldBinAmountGroup" class="mark-sold-bin-amount" hidden>
                    <label for="markAsSoldRegisterAmount">Amount received</label>
                    <input type="number" id="markAsSoldRegisterAmount" step="0.01" min="0" placeholder="e.g. 4.00" oninput="updateMarkAsSoldModalPricing()">
                </div>`;
            saleDateGroup.parentNode.insertBefore(wrapper, saleDateGroup);
        }
    }

    const editV2vGroup = document.getElementById('editCompletedItemV2vGroup');
    if (editV2vGroup && !document.getElementById('editCompletedItemBinCheck')) {
        const pricingBlock = document.getElementById('editCompletedItemPricing');
        const wrapper = document.createElement('div');
        wrapper.className = 'mark-sold-bin-group';
        wrapper.style.marginTop = '0.75rem';
        wrapper.innerHTML = `
            <label class="mark-sold-bin-toggle" for="editCompletedItemBinCheck">
                <input type="checkbox" id="editCompletedItemBinCheck" onchange="toggleEditCompletedItemBinDiscount()">
                Sales bin / discounted price
            </label>
            <small class="form-help">Below tag price (clearance bin, etc.). Separate from V2V.</small>
            <div id="editCompletedItemBinAmountGroup" class="mark-sold-bin-amount" hidden>
                <label for="editCompletedItemRegisterAmount">Amount received</label>
                <input type="number" id="editCompletedItemRegisterAmount" step="0.01" min="0" placeholder="e.g. 4.00" oninput="updateEditCompletedItemPricing()">
            </div>`;
        if (pricingBlock) {
            editV2vGroup.insertBefore(wrapper, pricingBlock);
        } else {
            editV2vGroup.appendChild(wrapper);
        }
    }
}

function refreshStaleAppShellIfNeeded() {
    const meta = document.querySelector('meta[name="version"]');
    if (!meta) return;
    const localVersion = meta.getAttribute('content') || '';
    fetch('/version.json', { cache: 'no-store' })
        .then((r) => r.json())
        .then((data) => {
            if (!data?.version || data.version === localVersion) return;
            const reloadKey = `html-refresh-${data.version}`;
            if (sessionStorage.getItem(reloadKey)) return;
            sessionStorage.setItem(reloadKey, '1');
            const url = new URL(window.location.href);
            url.searchParams.set('html-v', data.version);
            url.searchParams.set('t', String(Date.now()));
            window.location.replace(url.toString());
        })
        .catch(() => {});
}

function findSaleForInventoryItem(item, index) {
    if (!item) return null;
    if (item.saleId) {
        const byId = sales.find(s => s.id === item.saleId);
        if (byId) return byId;
    }
    if (item._id) {
        const byItemId = sales.find(s => s.inventoryItemId === item._id);
        if (byItemId) return byItemId;
    }
    if (index != null && index >= 0) {
        return sales.find(s => s.itemIndex === index) || null;
    }
    return null;
}

function getCompletedItemListedTotalFromForm() {
    const qty = parseFloat(document.getElementById('editCompletedItemQuantity')?.value) || 0;
    const price = parseFloat(document.getElementById('editCompletedItemPrice')?.value) || 0;
    return qty * price;
}

function isEditCompletedItemV2vActive() {
    const btn = document.getElementById('editCompletedItemV2vBtn');
    return !!(btn && btn.classList.contains('active'));
}

function updateEditCompletedItemPricing() {
    const listedEl = document.getElementById('editCompletedItemListedTotal');
    const registerEl = document.getElementById('editCompletedItemRegisterTotal');
    if (!listedEl || !registerEl) return;
    const listed = getCompletedItemListedTotalFromForm();
    const v2v = isEditCompletedItemV2vActive();
    const bin = isEditCompletedItemBinActive();
    const binAmount = getEditCompletedItemBinRegisterAmount();
    const register = resolveMarkAsSoldRegisterTotal(listed, v2v, bin ? binAmount : null);
    listedEl.textContent = `$${listed.toFixed(2)}`;
    let registerLabel = `$${Number.isFinite(register) ? register.toFixed(2) : '—'}`;
    if (bin && binAmount != null) {
        registerLabel += ' (sales bin)';
    } else if (v2v) {
        registerLabel += ` (V2V ${V2V_VENDOR_DISCOUNT_PERCENT}% off)`;
    }
    registerEl.textContent = registerLabel;
}

function toggleEditCompletedItemV2vDiscount() {
    const btn = document.getElementById('editCompletedItemV2vBtn');
    if (!btn) return;
    btn.classList.toggle('active');
    if (btn.classList.contains('active')) {
        setEditCompletedItemBinUi(false);
    }
    updateEditCompletedItemPricing();
}

function toggleEditCompletedItemSaleFields() {
    const status = document.getElementById('editCompletedItemStatus')?.value;
    const saleGroup = document.getElementById('editCompletedItemSaleDateGroup');
    const v2vGroup = document.getElementById('editCompletedItemV2vGroup');
    const isGift = status === 'gift';
    const isSold = status === 'sold';
    if (saleGroup) saleGroup.style.display = isSold ? 'block' : 'none';
    if (v2vGroup) v2vGroup.style.display = isGift ? 'none' : 'block';
    if (isSold) {
        const saleDate = document.getElementById('editCompletedItemSaleDate');
        if (saleDate && !saleDate.value) {
            saleDate.value = getLocalISODate();
        }
    }
}

function updateMarkAsSoldModalPricing() {
    const index = pendingMarkAsSoldIndex;
    const item = index != null ? inventory[index] : null;
    const listedEl = document.getElementById('markAsSoldListedTotal');
    const registerEl = document.getElementById('markAsSoldRegisterTotal');
    if (!item || !listedEl || !registerEl) return;

    const listed = getProjectTotalPrice(item);
    const v2v = isMarkAsSoldV2vActive();
    const bin = isMarkAsSoldBinActive();
    const binAmount = getMarkAsSoldBinRegisterAmount();
    const register = resolveMarkAsSoldRegisterTotal(listed, v2v, bin ? binAmount : null);
    listedEl.textContent = `$${listed.toFixed(2)}`;
    let registerLabel = `$${Number.isFinite(register) ? register.toFixed(2) : '—'}`;
    if (bin && binAmount != null) {
        registerLabel += ' (sales bin)';
    } else if (v2v) {
        registerLabel += ` (V2V ${V2V_VENDOR_DISCOUNT_PERCENT}% off)`;
    }
    registerEl.textContent = registerLabel;
}

function toggleMarkAsSoldV2vDiscount() {
    const btn = document.getElementById('markAsSoldV2vBtn');
    if (!btn) return;
    btn.classList.toggle('active');
    pendingMarkAsSoldV2v = btn.classList.contains('active');
    if (pendingMarkAsSoldV2v) {
        setMarkAsSoldBinUi(false);
    }
    updateMarkAsSoldModalPricing();
}

function openMarkAsSoldModal(index) {
    ensureSalesBinDiscountUi();
    const item = inventory[index];
    if (!item) {
        showNotification('Item not found', 'error');
        return;
    }
    if (item.type === 'project' && item.isGift) {
        showNotification('Gift projects cannot be marked as sold.', 'error');
        return;
    }

    pendingMarkAsSoldIndex = index;
    pendingMarkAsSoldV2v = false;
    const linkedSale = findSaleForInventoryItem(item, index);
    const listed = getProjectTotalPrice(item);
    const preferV2v = !!item.v2vDiscountOnSale
        || (linkedSale && parseFloat(linkedSale.vendorDiscount) > 0);
    const customRegister = linkedSale && saleRegisterDiffersFromDefault(linkedSale, listed)
        ? parseFloat(linkedSale.amountPaid ?? linkedSale.salePrice ?? linkedSale.netAmount)
        : null;
    const useBin = customRegister != null && !preferV2v;
    setMarkAsSoldV2vActive(preferV2v && !useBin);
    setMarkAsSoldBinUi(useBin, useBin ? customRegister : null);

    const nameEl = document.getElementById('markAsSoldItemName');
    if (nameEl) {
        const label = item.description || item.name || 'this item';
        nameEl.textContent = `Record the sale date for “${label}”.`;
    }
    updateMarkAsSoldModalPricing();
    const dateInput = document.getElementById('markAsSoldDate');
    if (dateInput) {
        dateInput.value = getLocalISODate();
    }
    const modal = document.getElementById('markAsSoldModal');
    if (modal) {
        modal.style.display = 'block';
        document.body.classList.add('modal-open');
    }
}

async function confirmMarkAsSold() {
    const index = pendingMarkAsSoldIndex;
    const dateSold = document.getElementById('markAsSoldDate')?.value;
    const v2vApplied = isMarkAsSoldV2vActive();
    const binApplied = isMarkAsSoldBinActive();
    const binAmount = getMarkAsSoldBinRegisterAmount();
    if (index === null || index === undefined) {
        closeModal('markAsSoldModal');
        return;
    }
    if (!dateSold) {
        showNotification('Please enter the sale date', 'error');
        return;
    }
    if (binApplied && binAmount == null) {
        showNotification('Enter the amount received for this discounted sale', 'error');
        return;
    }
    pendingMarkAsSoldIndex = null;
    pendingMarkAsSoldV2v = false;
    setMarkAsSoldBinUi(false);
    closeModal('markAsSoldModal');
    await completeMarkAsSold(index, dateSold, {
        vendorDiscountPercent: v2vApplied ? V2V_VENDOR_DISCOUNT_PERCENT : 0,
        registerAmount: binApplied ? binAmount : undefined
    });
}

async function completeMarkAsSold(index, dateSold, saleOptions = {}) {
    const item = inventory[index];
    if (!item) {
        showNotification('Item not found', 'error');
        return;
    }
    if (item.type === 'project' && item.isGift) {
        showNotification('Gift projects cannot be marked as sold.', 'error');
        return;
    }

    const expandedCustomers = getCurrentlyExpandedCustomerGroups();
    const vendorDiscountPercent = Math.max(0, parseFloat(saleOptions.vendorDiscountPercent) || 0);

    inventory[index].status = 'sold';
    if (item.type === 'inventory') {
        const onHand = Math.max(0, parseFloat(item.quantity) || 0);
        const soldUnits = Math.max(1, parseFloat(item.quantitySold) || 1);
        item.quantity = Math.max(0, onHand - soldUnits);
        if (item.quantity === 0) {
            item.status = 'out-of-stock';
        }
    }
    item.v2vDiscountOnSale = vendorDiscountPercent > 0;
    if (vendorDiscountPercent > 0) {
        item.lastSaleVendorDiscountPercent = vendorDiscountPercent;
    }
    createOrUpdateSaleFromProject(index, dateSold, saleOptions);
    const syncChanges = syncChangesForInventoryIndex(index, true);
    await saveData(syncChanges.length ? { syncChanges } : {});
    loadInventoryTable();
    if (typeof loadProjectsCards === 'function') {
        loadProjectsCards();
    }
    loadCompletedItemsTable();
    refreshSalesViews();
    updateInvoiceSelection();

    restoreExpandedCustomerGroups(expandedCustomers);

    const listed = getProjectTotalPrice(item);
    const binAmount = saleOptions.registerAmount != null ? parseFloat(saleOptions.registerAmount) : null;
    const register = resolveMarkAsSoldRegisterTotal(listed, vendorDiscountPercent > 0, binAmount);
    let saleNote = '';
    if (binAmount != null && Number.isFinite(register)) {
        saleNote = ` Sales bin price — $${register.toFixed(2)} toward monthly sales.`;
    } else if (vendorDiscountPercent > 0) {
        saleNote = ` V2V discount applied — $${register.toFixed(2)} toward monthly sales.`;
    }
    showNotification(`Item marked as sold!${saleNote}`, 'success');
}

// Test function removed - no longer needed

// Custom confirmation modal functions
let pendingConfirmAction = null;

function showConfirmModal(title, message, onConfirm) {
    // Check if we're on mobile
    if (isMobile()) {
        // Use mobile-friendly confirmation
        showMobileConfirmation(title, message, onConfirm);
        return;
    }
    
    // Try to find the modal element
    let modal = document.getElementById('confirmModal');
    
    // If not found, fallback to browser confirm (simpler and works fine for internal use)
    if (!modal) {
        const result = confirm(message);
        if (result && onConfirm) {
            onConfirm();
        }
        return;
    }
    
    // Modal found, show custom modal
    displayConfirmModal(modal, title, message, onConfirm);
}

function displayConfirmModal(modal, title, message, onConfirm) {
    document.getElementById('confirmTitle').textContent = title;
    document.getElementById('confirmMessage').textContent = message;
    pendingConfirmAction = onConfirm;
    modal.style.display = 'block';
    
    // Add body class for modal styling
    document.body.classList.add('modal-open');
    console.log('✅ Custom confirmation modal displayed');
}

function confirmAction() {
    if (pendingConfirmAction) {
        pendingConfirmAction();
        pendingConfirmAction = null;
    }
    closeConfirmModal();
}

function cancelConfirm() {
    pendingConfirmAction = null;
    closeConfirmModal();
}

function closeConfirmModal() {
    document.getElementById('confirmModal').style.display = 'none';
    document.body.classList.remove('modal-open');
}

async function deleteItem(itemIdOrIndex) {
    // Require authentication
    if (!await requireAuthentication('delete this item')) {
        return;
    }
    
    console.log('🗑️ Delete item function called with ID/Index:', itemIdOrIndex);
    
    // Check if parameter is valid
    if (itemIdOrIndex === undefined || itemIdOrIndex === null) {
        console.error('❌ Invalid parameter provided to deleteItem:', itemIdOrIndex);
        showNotification('Error: Invalid item parameter', 'error');
        return;
    }
    
    console.log('✅ Parameter is valid, showing confirmation modal...');
    
    // Use custom confirmation modal instead of browser confirm
    showConfirmModal(
        'Delete Item',
        'Are you sure you want to delete this item? This action cannot be undone.',
        async () => {
            console.log('👤 User confirmed deletion');
            await proceedWithDeletion(itemIdOrIndex);
        }
    );
}

async function proceedWithDeletion(itemIdOrIndex) {
    // Show loading spinner
    showLoadingSpinner('Deleting item...', 'delete');
    
    // Store expanded customer groups before deleting
    const expandedCustomers = getCurrentlyExpandedCustomerGroups();
    
    // Handle both ID and index parameters
    let itemRemoved = false;
    if (typeof itemIdOrIndex === 'string' || typeof itemIdOrIndex === 'number' && itemIdOrIndex > 1000) {
        // It's an ID (string or large number)
        const beforeCount = inventory.length;
        inventory = inventory.filter(item => item.id !== itemIdOrIndex);
        itemRemoved = inventory.length < beforeCount;
    } else {
        // It's an index (small number)
        const index = parseInt(itemIdOrIndex);
        if (index >= 0 && index < inventory.length) {
            inventory.splice(index, 1);
            itemRemoved = true;
        }
    }
    
    if (itemRemoved) {
        
        // Try to save data, but don't let localStorage errors prevent deletion
        try {
            await saveData();
            hideLoadingSpinner('delete');
            showNotification('Item deleted successfully', 'success');
        } catch (error) {
            console.error('Save failed but item deleted:', error);
            hideLoadingSpinner('delete');
            showError('Item deleted but failed to save', error, () => {
                saveData();
            });
            // Still reload the tables even if save failed
            loadInventoryTable();
            loadInventoryItemsTable();
            if (typeof loadWIPTab === 'function') loadWIPTab();
            return;
        }
        
        loadInventoryTable();
        loadInventoryItemsTable(); // Also reload inventory items table
        if (typeof loadWIPTab === 'function') loadWIPTab();
        
        // Expanded customer groups will be restored automatically by loadInventoryTable()
        
        console.log('✅ Item deleted successfully');
    } else {
        hideLoadingSpinner('delete');
        console.error('❌ Invalid index for deletion:', itemIdOrIndex);
        showError('Invalid item', new Error('The item could not be found or has already been deleted'));
    }
}

async function copyItem(index) {
    // Require authentication
    if (!await requireAuthentication('copy this item')) {
        return;
    }
    
    try {
        console.log('copyItem called with index:', index); // Debug log
        
        if (!inventory || index < 0 || index >= inventory.length) {
            console.error('Invalid index or inventory array:', index, inventory);
            showNotification('Error: Invalid item to copy', 'error');
            return;
        }
        
        const originalItem = inventory[index];
        console.log('Original item to copy:', originalItem); // Debug log
        
        if (!originalItem) {
            console.error('No item found at index:', index);
            showNotification('Error: Item not found', 'error');
            return;
        }
        
        if (originalItem.status === 'completed') {
            window.copyMode = null;
            const form = document.getElementById('addCompletedItemForm');
            if (form) {
                form.reset();
            }
            populateCustomerSelect('addCompletedItemCustomer');
            const setVal = (id, value) => {
                const el = document.getElementById(id);
                if (el) el.value = value != null ? String(value) : '';
            };
            setVal('addCompletedItemDescription', originalItem.description || originalItem.name || '');
            setVal('addCompletedItemQuantity', originalItem.quantity || 1);
            setVal('addCompletedItemPrice', (originalItem.price != null ? originalItem.price : 0));
            setVal('addCompletedItemCustomer', originalItem.customer || '');
            setVal('addCompletedItemInvoicedDate', originalItem.invoicedDate || '');
            const giftEl = document.getElementById('addCompletedItemIsGift');
            if (giftEl) {
                giftEl.checked = !!originalItem.isGift;
            }
            calculateAddCompletedItemTotal();
            const modal = document.getElementById('addCompletedItemModal');
            if (modal) {
                modal.style.display = 'block';
            }
            return;
        }
        
        // Create a copy with reset status and without MongoDB _id
        const { _id, ...itemWithoutId } = originalItem;
        const copiedItem = {
            ...itemWithoutId,
            name: originalItem.name, // Keep original name
            type: originalItem.type || 'inventory', // Ensure type is preserved
            status: originalItem.type === 'inventory' ? 'available' : 'pending', // Use appropriate status based on type
            dateAdded: new Date().toISOString(),
            dueDate: null, // Clear due date for copy
            notes: originalItem.notes || '', // Keep original notes without copy notation
            customer: '' // Clear customer so user can assign to correct one
        };
        
        // Store the original customer for later reference
        const originalCustomer = originalItem.customer || 'No Customer';
        
        // Open the add project modal with the copied item data for editing
        openAddProjectModal(copiedItem);
        
        // Set up a flag to track that we're in copy mode
        window.copyMode = {
            originalCustomer: originalCustomer,
            isActive: true
        };
        
    } catch (error) {
        console.error('Error in copyItem function:', error);
        showNotification('Error copying item: ' + error.message, 'error');
    }
}

// Copy from last added item (for add modal)
async function copyFromLastItem() {
    if (inventory.length === 0) {
        showNotification('No items to copy from', 'error');
        return;
    }
    
    const lastItem = inventory[inventory.length - 1];
    
    // Populate the add form with last item's data
    document.getElementById('itemDescription').value = lastItem.description || lastItem.name || '';
    document.getElementById('itemLocation').value = lastItem.location || '';
    document.getElementById('itemQuantity').value = lastItem.quantity || 1;
    document.getElementById('itemPrice').value = lastItem.price || 0;
    document.getElementById('itemType').value = lastItem.type || 'inventory';
    // Set status based on item type
    if (lastItem.type === 'project') {
        document.getElementById('itemProjectStatus').value = lastItem.status || 'pending';
    } else {
        document.getElementById('itemStatus').value = lastItem.status || 'available';
    }
    document.getElementById('itemCategory').value = lastItem.category || '';
    document.getElementById('itemNotes').value = lastItem.notes || '';
    document.getElementById('itemSupplier').value = lastItem.supplier || '';
    document.getElementById('itemReorderPoint').value = lastItem.reorderPoint || 0;
    
    // Set project-specific fields
    document.getElementById('itemCustomer').value = lastItem.customer || '';
    document.getElementById('itemDueDate').value = lastItem.dueDate || '';
    document.getElementById('itemPriority').value = lastItem.priority || 'medium';
    document.getElementById('itemTags').value = lastItem.tags || '';
    document.getElementById('itemPatternLink').value = lastItem.patternLink || '';
    const addGift = document.getElementById('itemIsGift');
    if (addGift) {
        addGift.checked = !!lastItem.isGift;
        if (lastItem.type === 'project') {
            applyGiftRestrictionsToProjectStatusSelect('itemProjectStatus', addGift.checked);
        }
    }
    
    // Update status options and modal title
    updateStatusOptions();
    
    // Calculate total value
    calculateTotalValue();
    
    showNotification('Form populated with last item data', 'success');
}

// Copy current item being edited (for edit modal)
async function copyCurrentItem() {
    const index = parseInt(document.getElementById('editItemIndex').value);
    
    if (isNaN(index) || index < 0 || index >= inventory.length) {
        showNotification('Error: Invalid item to copy', 'error');
        return;
    }
    
    const currentItem = inventory[index];
    
    // Store expanded customer groups before copying
    const expandedCustomers = getCurrentlyExpandedCustomerGroups();
    
    // Create a copy with reset status
    const copiedItem = {
        ...currentItem,
        name: currentItem.name, // Keep original name
        type: currentItem.type || 'inventory', // Ensure type is preserved
        status: currentItem.type === 'inventory' ? 'available' : 'pending', // Use appropriate status based on type
        dateAdded: new Date().toISOString(),
        dueDate: null, // Clear due date for copy
        notes: currentItem.notes || '' // Keep original notes without copy notation
    };
    
    // If copying to the same customer, ensure that customer stays expanded
    const customerName = copiedItem.customer || 'No Customer';
    if (!expandedCustomers.includes(customerName)) {
        expandedCustomers.push(customerName);
        saveExpandedCustomerGroups(expandedCustomers);
    }
    
    // Add to inventory
    inventory.push(copiedItem);
    
    // Save data
    await saveData();
    
    // Refresh both tables
    loadInventoryTable(); // Projects table
    loadInventoryItemsTable(); // Inventory items table
    
    // Close the edit modal
    closeModal('editItemModal');
    
    // Show success message
    showNotification('Item copied successfully!', 'success');
}

async function editCustomer(index) {
    // Require authentication
    if (!await requireAuthentication('edit this customer')) {
        return;
    }
    
    const customer = customers[index];
    if (!customer) return;
    
    // Populate the edit form with customer data
    document.getElementById('editCustomerName').value = customer.name || '';
    document.getElementById('editCustomerContact').value = customer.contact || '';
    document.getElementById('editCustomerLocation').value = customer.location || '';
    document.getElementById('editCustomerStatus').value = customer.status || 'active';
    const requiresVendorNumber = customer.requiresVendorNumber || false;
    document.getElementById('editCustomerRequiresVendorNumber').checked = requiresVendorNumber;
    document.getElementById('editCustomerVendorNumber').value = customer.vendorNumber || '';
    // Show/hide vendor number field based on checkbox
    toggleVendorNumberField('edit');
    
    // Store the index for the update function
    document.getElementById('editCustomerForm').dataset.customerIndex = index;
    
    // Show the edit modal
    document.getElementById('editCustomerModal').style.display = 'block';
}

function viewCustomerProjects(customerName) {
    // Filter inventory to show only this customer's projects
    const customerProjects = inventory.filter(item => item.customer === customerName);
    
    if (customerProjects.length === 0) {
        showNotification(`${customerName} has no projects yet`, 'info');
        return;
    }
    
    // Switch to inventory tab and filter by customer
    switchTab('inventory');
    
    // Set the customer filter
    const customerFilter = document.getElementById('customerFilter');
    if (customerFilter) {
        customerFilter.value = customerName;
        filterItems(); // Apply the filter
    }
    
    showNotification(`Showing ${customerProjects.length} projects for ${customerName}`, 'success');
}

function createProjectForCustomer(customerName) {
    // Switch to inventory tab
    switchTab('inventory');
    
    // Open the add project modal
    openAddItemModal();
    
    // Set the customer field
    setTimeout(() => {
        const customerSelect = document.getElementById('itemCustomer');
        if (customerSelect) {
            customerSelect.value = customerName;
        }
    }, 100);
    
    showNotification(`Creating new project for ${customerName}`, 'info');
}

async function deleteCustomer(customerIdOrIndex) {
    // Require authentication
    if (!await requireAuthentication('delete this customer')) {
        return;
    }
    
    showConfirmModal(
        'Delete Customer',
        'Are you sure you want to delete this customer? This will also delete all associated items.',
        () => {
        showLoadingSpinner('Deleting customer...', 'delete-customer');
        let customerName;
        let customerRemoved = false;
        
        // Handle both ID and index parameters
        if (typeof customerIdOrIndex === 'string' || typeof customerIdOrIndex === 'number' && customerIdOrIndex > 1000) {
            // It's an ID (string or large number)
            const customer = customers.find(c => c.id === customerIdOrIndex);
            if (customer) {
                customerName = customer.name;
                customers = customers.filter(c => c.id !== customerIdOrIndex);
                customerRemoved = true;
            }
        } else {
            // It's an index (small number)
            const index = parseInt(customerIdOrIndex);
            if (index >= 0 && index < customers.length) {
                customerName = customers[index].name;
                customers.splice(index, 1);
                customerRemoved = true;
            }
        }
        
        if (customerRemoved && customerName) {
            inventory = inventory.filter(item => item.customer !== customerName);
            sales = sales.filter(sale => sale.customer !== customerName);
            saveData();
            loadCustomersTable();
            loadInventoryTable();
            loadSalesTable();
            hideLoadingSpinner('delete-customer');
            showNotification('Customer and associated data deleted!', 'success');
        }
    }
    );
}

function printCustomerList() {
    // Create a new window for printing
    // Use a data URL or about:blank to avoid popup blockers
    const printWindow = window.open('about:blank', '_blank', 'width=800,height=600');
    
    if (!printWindow) {
        showNotification('Popup blocked. Please allow popups for this site and try again.', 'error');
        return;
    }
    
    // Get current date
    const today = new Date().toLocaleDateString();
    
    // Create print content
    let printContent = `
        <!DOCTYPE html>
        <html>
        <head>
            <title>Customer List - ${today}</title>
            <style>
                body { 
                    font-family: 'Georgia', 'Times New Roman', serif; 
                    margin: 20px; 
                    color: #2C3E2D;
                }
                .header { 
                    text-align: center; 
                    margin-bottom: 30px; 
                    border-bottom: 3px solid #6B8E5A; 
                    padding-bottom: 20px;
                }
                .header h1 { 
                    color: #6B8E5A; 
                    margin: 0; 
                    font-size: 2rem;
                }
                .header p { 
                    color: #8B7355; 
                    margin: 5px 0 0 0; 
                    font-size: 1.1rem;
                }
                table { 
                    width: 100%; 
                    border-collapse: collapse; 
                    margin-top: 20px;
                    box-shadow: 0 4px 15px rgba(0,0,0,0.1);
                }
                th { 
                    background: linear-gradient(135deg, #6B8E5A 0%, #8B7355 100%); 
                    color: white; 
                    padding: 15px; 
                    text-align: left; 
                    font-weight: 600;
                    text-transform: uppercase;
                    letter-spacing: 0.5px;
                }
                td { 
                    padding: 12px 15px; 
                    border-bottom: 1px solid #E6E6FA; 
                }
                tr:nth-child(even) { 
                    background-color: #F8F8FF; 
                }
                tr:hover { 
                    background-color: #E6E6FA; 
                }
                .footer { 
                    margin-top: 30px; 
                    text-align: center; 
                    color: #666; 
                    font-size: 0.9rem;
                }
                @media print {
                    body { margin: 0; }
                    .no-print { display: none; }
                }
            </style>
        </head>
        <body>
            <div class="header">
                <h1>Customer List</h1>
                <p>Professional Craft Management</p>
                <p>Generated on ${today}</p>
            </div>
            
            <table>
                <thead>
                    <tr>
                        <th>Name</th>
                        <th>Contact</th>
                        <th>Location</th>
                        <th>Items</th>
                        <th>Total Spent</th>
                    </tr>
                </thead>
                <tbody>
    `;
    
    // Add customer data with calculated stats
    customers.forEach(customer => {
        const customerItems = inventory.filter(item => item.customer === customer.name);
        const customerSales = sales.filter(sale => sale.customer === customer.name);
        const totalSpent = customerSales.reduce((sum, sale) => sum + parseFloat(sale.netAmount ?? sale.salePrice ?? sale.price ?? 0), 0);
        
        printContent += `
            <tr>
                <td><strong>${customer.name}</strong></td>
                <td>${customer.contact || ''}</td>
                <td>${customer.location}</td>
                <td>${customerItems.length}</td>
                <td>$${totalSpent.toFixed(2)}</td>
            </tr>
        `;
    });
    
    printContent += `
                </tbody>
            </table>
            
            <div class="footer">
                <p>Total Customers: ${customers.length}</p>
                <p>Generated by Embroidery Inventory Manager</p>
            </div>
        </body>
        </html>
    `;
    
    // Write content and print
    // Use SecurityManager helper for safe document writing
    SecurityManager.writeToWindow(printWindow, printContent);
    
    // Wait a moment for content to render, then print
    setTimeout(() => {
    printWindow.focus();
    printWindow.print();
        // Don't close immediately - let user see the print dialog
        // Window will close after print dialog is dismissed
    }, 250);
    
    showNotification('Customer list sent to printer!', 'success');
}

function exportCustomerList() {
    // Create CSV content
    let csvContent = "Name,Contact,Location,Items,Total Spent\n";
    
    customers.forEach(customer => {
        const customerItems = inventory.filter(item => item.customer === customer.name);
        const customerSales = sales.filter(sale => sale.customer === customer.name);
        const totalSpent = customerSales.reduce((sum, sale) => sum + parseFloat(sale.netAmount ?? sale.salePrice ?? sale.price ?? 0), 0);
        
        csvContent += `"${customer.name}","${customer.contact || ''}","${customer.location}","${customerItems.length}","${totalSpent.toFixed(2)}"\n`;
    });
    
    // Create and download file
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `customers_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
    
    showNotification('Customer list exported as CSV!', 'success');
}

async function editSale(index) {
    // Require authentication
    if (!await requireAuthentication('edit this sale')) {
        return;
    }
    
    const sale = sales[index];
    if (!sale) return;

    let resolvedSaleType = sale.saleType || '';
    if (!resolvedSaleType && (sale.saleSource === 'project' || sale.itemIndex != null)) {
        resolvedSaleType = 'inventory';
    }
    
    // Populate the edit form
    document.getElementById('editSaleIndex').value = index;
    document.getElementById('editSaleType').value = resolvedSaleType;
    const editItemNameField = document.getElementById('editSaleItemName');
    if (editItemNameField) {
        editItemNameField.value = sale.itemName || sale.description || '';
    }
    document.getElementById('editSaleChannel').checked = sale.saleChannel === 'shop';
    document.getElementById('editListedPrice').value = sale.listedPrice || 0;
    document.getElementById('editSalePrice').value = sale.netAmount || sale.salePrice || sale.price || 0;
    document.getElementById('editSaleCustomer').value = sale.customer || '';
    document.getElementById('editSaleDate').value = sale.dateSold || '';
    document.getElementById('editSaleCommission').value = sale.commission || 0;
    document.getElementById('editSaleNotes').value = sale.notes || '';
    const vendorField = document.getElementById('editSaleVendorDiscount');
    if (vendorField) {
        vendorField.value = sale.vendorDiscount || sale.vendorDiscountPercent || 0;
    }
    const saleItemSelect = document.getElementById('editSaleItem');
    if (saleItemSelect && sale.itemIndex !== undefined && sale.itemIndex !== null) {
        saleItemSelect.dataset.selectedIndex = sale.itemIndex;
    } else if (saleItemSelect) {
        delete saleItemSelect.dataset.selectedIndex;
    }
    
    // Handle sale type specific fields
    toggleEditSaleItemType(sale.itemIndex);
    
    if (resolvedSaleType === 'inventory' && sale.itemIndex !== null && sale.itemIndex !== undefined) {
        const editItemSelect = document.getElementById('editSaleItem');
        if (editItemSelect) editItemSelect.value = sale.itemIndex;
    } else if (resolvedSaleType === 'custom') {
        document.getElementById('editCustomItemName').value = sale.itemName || '';
        document.getElementById('editCustomItemDescription').value = sale.description || '';
    }
    
    // Calculate and display discount and net amount
    calculateEditSalePriceFromCommission();
    calculateEditDiscount();
    calculateEditNetAmount();
    
    // Show the edit modal
    document.getElementById('editSaleModal').style.display = 'block';
}

async function handleEditSale(e) {
    e.preventDefault();
    
    showLoadingSpinner('Updating sale...', 'edit-sale');
    
    const index = parseInt(document.getElementById('editSaleIndex').value);
    const saleType = document.getElementById('editSaleType').value;
    const saleChannel = document.getElementById('editSaleChannel').checked ? 'shop' : 'individual';
    const listedPrice = parseFloat(document.getElementById('editListedPrice').value) || 0;
    let salePrice = parseFloat(document.getElementById('editSalePrice').value) || 0;
    const customer = document.getElementById('editSaleCustomer').value || 'No Customer/Location';
    const dateSold = document.getElementById('editSaleDate').value;
    const notes = document.getElementById('editSaleNotes').value;
    const commission = parseFloat(document.getElementById('editSaleCommission').value) || 0;
    const vendorDiscountPercent = parseFloat(document.getElementById('editSaleVendorDiscount').value) || 0;
    const financials = computeSaleFinancials({
        listedPrice,
        vendorDiscountPercent,
        commissionPercent: commission,
        saleChannel,
        customer,
        salePriceInput: salePrice
    });
    if (!salePrice && listedPrice > 0) {
        salePrice = financials.salePrice;
        const salePriceField = document.getElementById('editSalePrice');
        if (salePriceField) salePriceField.value = salePrice.toFixed(2);
    }
    const {
        vendorDiscountAmount,
        amountPaid: commissionBase,
        commissionAmount,
        netAmount,
        discountValue,
        discountPercentValue
    } = financials;
    
    if (isNaN(index) || index < 0 || index >= sales.length) {
        hideLoadingSpinner('edit-sale');
        showNotification('Invalid sale record', 'error');
        return;
    }
    
    const previousItemIndex = sales[index].itemIndex !== undefined && sales[index].itemIndex !== null ? parseInt(sales[index].itemIndex) : null;
    
    if (saleType === 'inventory') {
        const selectedItemIndex = document.getElementById('editSaleItem')?.value;
        if (selectedItemIndex) {
            const parsedIdx = parseInt(selectedItemIndex, 10);
            const cand = !Number.isNaN(parsedIdx) ? inventory[parsedIdx] : null;
            if (cand && cand.type === 'project' && cand.isGift) {
                hideLoadingSpinner('edit-sale');
                showNotification('Cannot link a sale to a gift project.', 'error');
                return;
            }
        }
    }
    
    // Update the sale record
    sales[index] = {
        ...sales[index],
        saleType: saleType,
        saleChannel: saleChannel || 'individual',
        listedPrice: listedPrice,
        salePrice: salePrice,
        customer: customer,
        dateSold: dateSold,
        notes: notes,
        commission: financials.commission,
        commissionAmount: commissionAmount,
        netAmount: netAmount,
        discount: discountValue,
        discountPercent: discountPercentValue,
        vendorDiscount: vendorDiscountPercent,
        vendorDiscountAmount: vendorDiscountAmount,
        amountPaid: commissionBase
    };
    if (!sales[index].id) {
        sales[index].id = generateSaleId();
    }
    
    const manualItemName = document.getElementById('editSaleItemName')?.value.trim() || '';

    // Handle sale type specific fields
    if (saleType === 'inventory') {
        const selectedItemIndex = document.getElementById('editSaleItem').value;
        if (selectedItemIndex) {
            const parsedIndex = parseInt(selectedItemIndex);
            sales[index].itemIndex = !Number.isNaN(parsedIndex) ? parsedIndex : null;
            const linked = !Number.isNaN(parsedIndex) ? inventory[parsedIndex] : null;
            sales[index].location = linked?.location || sales[index].location || '';
        }
        const linked = sales[index].itemIndex != null ? inventory[sales[index].itemIndex] : null;
        const linkedName = getInventoryItemDisplayName(linked, '');
        sales[index].itemName = manualItemName || linkedName || sales[index].itemName || 'Inventory Item';
    } else if (saleType === 'custom') {
        const customName = document.getElementById('editCustomItemName').value.trim();
        const description = document.getElementById('editCustomItemDescription').value.trim();
        sales[index].itemName = manualItemName || customName || 'Custom Item';
        sales[index].description = description;
        sales[index].itemIndex = null;
    } else if (manualItemName) {
        sales[index].itemName = manualItemName;
    }
    
    const newItemIndex = sales[index].itemIndex !== undefined && sales[index].itemIndex !== null ? parseInt(sales[index].itemIndex) : null;
    if (!Number.isNaN(newItemIndex) && newItemIndex !== null && inventory[newItemIndex]) {
        inventory[newItemIndex].saleId = sales[index].id;
        inventory[newItemIndex].status = 'sold';
    }
    if (previousItemIndex !== null && previousItemIndex !== newItemIndex) {
        const previousItem = inventory[previousItemIndex];
        if (previousItem && previousItem.saleId === sales[index].id) {
            delete previousItem.saleId;
            if (previousItem.status === 'sold') {
                previousItem.status = 'completed';
            }
        }
    }
    
    await saveData();
    const hasSalesTable = document.getElementById('salesTableBody');
    const hasSalesCards = document.getElementById('salesCards');
    const hasMobileSales = document.getElementById('mobileSalesCards');
    
    if (typeof loadSalesTable === 'function' && hasSalesTable) {
    loadSalesTable();
    }
    if (typeof loadSalesCards === 'function' && hasSalesCards) {
    loadSalesCards();
    }
    if (typeof loadMobileSalesCards === 'function' && hasMobileSales) {
    loadMobileSalesCards();
    }
    hideLoadingSpinner('edit-sale');
    
    closeModal('editSaleModal');
    
    showNotification('Sale updated successfully!', 'success');
}

async function deleteSale(saleIdOrIndex) {
    // Require authentication
    if (!await requireAuthentication('delete this sale')) {
        return;
    }
    
    showConfirmModal(
        'Delete Sale',
        'Are you sure you want to delete this sale record?',
        () => {
        showLoadingSpinner('Deleting sale...', 'delete-sale');
        let removedSale = null;
        if (typeof saleIdOrIndex === 'string' || typeof saleIdOrIndex === 'number' && saleIdOrIndex > 1000) {
            const saleIndex = sales.findIndex(sale => sale.id === saleIdOrIndex);
            if (saleIndex > -1) {
                removedSale = sales.splice(saleIndex, 1)[0];
            }
        } else {
            const index = parseInt(saleIdOrIndex);
            if (index >= 0 && index < sales.length) {
                removedSale = sales.splice(index, 1)[0];
            }
        }
        
        if (removedSale && removedSale.itemIndex !== undefined && removedSale.itemIndex !== null) {
            const linkedItem = inventory[removedSale.itemIndex];
            if (linkedItem && linkedItem.saleId === removedSale.id) {
                delete linkedItem.saleId;
                if (linkedItem.status === 'sold') {
                    linkedItem.status = 'completed';
                }
            }
        }
        
        saveData();
        loadSalesTable();
        loadSalesCards();
        loadMobileSalesCards();
        loadInventoryTable();
        hideLoadingSpinner('delete-sale');
        showNotification('Sale record deleted!', 'success');
    }
    );
}

// Enhanced Reports System
let lastReportsGenerator = null;
let reportFilterHandlersBound = false;

function markReportRun(generatorFn) {
    lastReportsGenerator = generatorFn;
}

function bindReportFilterHandlersOnce() {
    if (reportFilterHandlersBound) return;
    reportFilterHandlersBound = true;
    const preset = document.getElementById('reportDateFilter');
    const start = document.getElementById('reportStartDate');
    const end = document.getElementById('reportEndDate');
    const yearSel = document.getElementById('reportYearFilter');
    const monthSel = document.getElementById('reportMonthFilter');
    if (preset) {
        preset.addEventListener('change', () => {
            if (preset.value && start) start.value = '';
            if (preset.value && end) end.value = '';
            if (preset.value && yearSel) yearSel.value = '';
            if (preset.value && monthSel) monthSel.value = '';
        });
    }
    const clearPresetOnCustom = () => {
        if (preset && (start?.value || end?.value)) preset.value = '';
    };
    if (start) start.addEventListener('change', clearPresetOnCustom);
    if (end) end.addEventListener('change', clearPresetOnCustom);
    const onMonthYearChange = () => {
        if (preset) preset.value = '';
        syncReportDatesFromMonthYear();
    };
    if (yearSel) yearSel.addEventListener('change', onMonthYearChange);
    if (monthSel) monthSel.addEventListener('change', onMonthYearChange);
}

function inferReportYearForMonth(monthNum) {
    const m = Number(monthNum);
    if (!m || m < 1 || m > 12) return new Date().getFullYear();
    const years = (sales || [])
        .map(s => getSaleDateParts(s.dateSold))
        .filter(p => p && p.month === m)
        .map(p => p.year);
    if (years.length) return Math.max(...years);
    return new Date().getFullYear();
}

function syncReportDatesFromMonthYear() {
    const yearSel = document.getElementById('reportYearFilter');
    const monthSel = document.getElementById('reportMonthFilter');
    const start = document.getElementById('reportStartDate');
    const end = document.getElementById('reportEndDate');
    let y = yearSel?.value;
    const m = monthSel?.value;
    if (!m || !start || !end) return;
    if (!y && yearSel) {
        y = String(inferReportYearForMonth(m));
        yearSel.value = y;
    }
    const lastDay = new Date(Number(y), Number(m), 0).getDate();
    start.value = `${y}-${String(m).padStart(2, '0')}-01`;
    end.value = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

function ensureReportFiltersReadyForRun() {
    const preset = document.getElementById('reportDateFilter');
    if (preset?.value === 'month') {
        const now = new Date();
        const monthName = REPORT_MONTH_NAMES[now.getMonth()];
        showNotification(
            `“This Month” is ${monthName} ${now.getFullYear()} only — not October. Use Year + Month, or Clear filters.`,
            'warning'
        );
    }
    syncReportDatesFromMonthYear();
}

function setDefaultReportPeriodIfEmpty() {
    const y = document.getElementById('reportYearFilter');
    const m = document.getElementById('reportMonthFilter');
    const preset = document.getElementById('reportDateFilter');
    const start = document.getElementById('reportStartDate');
    const end = document.getElementById('reportEndDate');
    const hasRange = (start?.value && end?.value) || preset?.value || y?.value || m?.value;
    if (hasRange) return;
    const now = new Date();
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    if (y) y.value = String(prev.getFullYear());
    if (m) m.value = String(prev.getMonth() + 1);
    syncReportDatesFromMonthYear();
}

function populateReportYearFilter() {
    const yearSel = document.getElementById('reportYearFilter');
    if (!yearSel) return;
    const prev = yearSel.value;
    const years = [...new Set((sales || []).map(s => getSaleCalendarYear(s.dateSold)).filter(y => y != null))]
        .sort((a, b) => b - a);
    const currentYear = new Date().getFullYear();
    if (!years.includes(currentYear)) years.unshift(currentYear);
    yearSel.innerHTML = '<option value="">Any year</option>';
    years.forEach(y => {
        const opt = document.createElement('option');
        opt.value = String(y);
        opt.textContent = String(y);
        yearSel.appendChild(opt);
    });
    if (prev && [...yearSel.options].some(o => o.value === prev)) {
        yearSel.value = prev;
    }
}

function parseLocalDateYmd(ymd) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || '').trim());
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function formatYmdLocal(date) {
    if (!date || Number.isNaN(date.getTime())) return '';
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function endOfLocalDay(date) {
    const d = new Date(date.getTime());
    d.setHours(23, 59, 59, 999);
    return d;
}

function reportPresetLabel(dateFilter) {
    const labels = {
        today: 'Today',
        week: 'Last 7 days',
        month: 'This month',
        quarter: 'This quarter',
        year: 'This year'
    };
    return labels[dateFilter] || dateFilter;
}

const REPORT_MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function resolveReportPeriodBounds(filters) {
    if (!filters) return null;
    if (filters.startDate || filters.endDate) {
        const start = filters.startDate
            ? parseLocalDateYmd(filters.startDate)
            : parseLocalDateYmd('2000-01-01');
        const end = filters.endDate
            ? endOfLocalDay(parseLocalDateYmd(filters.endDate))
            : endOfLocalDay(new Date(2099, 11, 31));
        if (start && end && start <= end) {
            const label = filters.startDate && filters.endDate
                ? `${filters.startDate} to ${filters.endDate}`
                : filters.startDate
                    ? `From ${filters.startDate}`
                    : `Through ${filters.endDate}`;
            return { start, end, label, source: 'custom' };
        }
    }
    if (filters.reportYear && filters.reportMonth) {
        const y = Number(filters.reportYear);
        const m = Number(filters.reportMonth);
        if (y > 0 && m >= 1 && m <= 12) {
            const start = new Date(y, m - 1, 1);
            const end = endOfLocalDay(new Date(y, m, 0));
            return {
                start,
                end,
                label: `${REPORT_MONTH_NAMES[m - 1]} ${y}`,
                source: 'month-year'
            };
        }
    }
    if (filters.dateFilter) {
        const now = new Date();
        let start;
        let end = endOfLocalDay(now);
        switch (filters.dateFilter) {
            case 'today':
                start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
                break;
            case 'week':
                start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
                break;
            case 'month':
                start = new Date(now.getFullYear(), now.getMonth(), 1);
                break;
            case 'quarter': {
                const quarter = Math.floor(now.getMonth() / 3);
                start = new Date(now.getFullYear(), quarter * 3, 1);
                break;
            }
            case 'year':
                start = new Date(now.getFullYear(), 0, 1);
                break;
            default:
                return null;
        }
        return { start, end, label: reportPresetLabel(filters.dateFilter), source: 'preset' };
    }
    return null;
}

function inventoryDateInBounds(dateAdded, bounds) {
    if (!bounds) return true;
    if (!dateAdded) return false;
    const d = new Date(dateAdded);
    if (Number.isNaN(d.getTime())) return false;
    return d >= bounds.start && d <= bounds.end;
}

function saleDateInBounds(dateSold, bounds) {
    if (!bounds) return true;
    const raw = String(dateSold || '').trim();
    if (!raw) return false;
    const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
    const saleDay = iso
        ? parseLocalDateYmd(`${iso[1]}-${iso[2]}-${iso[3]}`)
        : new Date(raw);
    if (!saleDay || Number.isNaN(saleDay.getTime())) return false;
    return saleDay >= bounds.start && saleDay <= bounds.end;
}

function getFilteredSales(filters) {
    let list = Array.isArray(sales) ? [...sales] : [];
    const shop = filters?.shopOrCustomer || filters?.location;
    if (shop) {
        list = list.filter(sale => (sale.customer || '').trim() === shop);
    }
    const bounds = resolveReportPeriodBounds(filters);
    if (bounds) {
        list = list.filter(sale => saleDateInBounds(sale.dateSold, bounds));
    }
    return list;
}

function getFilteredProjects(filters) {
    let filteredItems = [...inventory];
    const shop = filters?.shopOrCustomer || filters?.location;
    if (shop) {
        filteredItems = filteredItems.filter(item => (item.customer || '').trim() === shop);
    }
    if (filters?.status) {
        filteredItems = filteredItems.filter(item => item.status === filters.status);
    }
    const bounds = resolveReportPeriodBounds(filters);
    if (bounds) {
        filteredItems = filteredItems.filter(item => inventoryDateInBounds(item.dateAdded, bounds));
    }
    return filteredItems;
}

function updateReportFilterStatus(filters, filteredData) {
    const el = document.getElementById('reportFilterStatus');
    if (!el) return;
    const bounds = resolveReportPeriodBounds(filters);
    if (!bounds) {
        el.textContent = `All time · ${filteredData.salesCount} sale${filteredData.salesCount === 1 ? '' : 's'} · ${filteredData.projectCount} project${filteredData.projectCount === 1 ? '' : 's'}`;
        return;
    }
    el.textContent = `${bounds.label} · ${filteredData.salesCount} sale${filteredData.salesCount === 1 ? '' : 's'} (by sale date) · ${filteredData.projectCount} project${filteredData.projectCount === 1 ? '' : 's'} added in range`;
}

function applyReportsFilters() {
    ensureReportFiltersReadyForRun();
    updateReportsDashboardFromFilters();
    const filters = getReportFilters();
    const count = getFilteredSales(filters).length;
    const run = typeof lastReportsGenerator === 'function'
        ? lastReportsGenerator
        : generateSalesReport;
    run();
    showNotification(
        `Report updated · ${count} sale${count === 1 ? '' : 's'} in period`,
        count > 0 ? 'success' : 'warning'
    );
}

function loadReportsDashboard() {
    bindReportFilterHandlersOnce();
    updateReportFilters();
    setDefaultReportPeriodIfEmpty();
    updateReportsDashboardFromFilters();
    const welcome = document.querySelector('#reportContent .welcome-message');
    if (welcome && getFilteredSales(getReportFilters()).length > 0) {
        generateSalesReport();
    }
}

function updateReportsDashboardFromFilters() {
    const filters = getReportFilters();
    const filteredData = getFilteredData(filters);
    updateDashboardStatsFromFiltered(filteredData);
    updateReportFilterStatus(filters, filteredData);
}

function updateDashboardStats() {
    updateReportsDashboardFromFilters();
}

function updateDashboardStatsFromFiltered(filteredData) {
    const items = filteredData.items;
    const totalProjects = items.length;
    const completedProjects = filteredData.completedProjects;
    const activeCustomers = new Set(items.map(item => item.customer).filter(customer => customer)).size;
    const totalRevenue = filteredData.totalRevenue;
    
    // Calculate average project value
    const projectsWithValue = items.filter(item => item.price && item.price > 0);
    const avgProjectValue = projectsWithValue.length > 0 ?
        projectsWithValue.reduce((sum, item) => sum + parseFloat(item.price), 0) / projectsWithValue.length : 0;

    const completionRate = totalProjects > 0 ? (completedProjects / totalProjects * 100) : 0;

    updateConsignmentAgingStatCard();

    const totalProjectsEl = document.getElementById('totalProjects');
    if (!totalProjectsEl) return;
    totalProjectsEl.textContent = totalProjects;
    document.getElementById('totalRevenue').textContent = `$${totalRevenue.toFixed(2)}`;
    document.getElementById('completedProjects').textContent = completedProjects;
    document.getElementById('activeCustomers').textContent = activeCustomers;
    document.getElementById('avgProjectValue').textContent = `$${avgProjectValue.toFixed(2)}`;
    document.getElementById('completionRate').textContent = `${completionRate.toFixed(1)}%`;
}

function refreshReportsTabAfterDataLoad() {
    const activeTab = document.querySelector('.nav-btn.active')?.getAttribute('data-tab');
    if (activeTab !== 'reports') return;
    updateReportFilters();
    updateReportsDashboardFromFilters();
    if (typeof lastReportsGenerator === 'function') {
        lastReportsGenerator();
    }
}

function updateReportFilters() {
    populateReportYearFilter();
    const locationFilter = document.getElementById('reportLocationFilter');
    if (!locationFilter) return;
    const currentLocation = locationFilter.value;
    const shops = collectReportShopCustomerNames();

    locationFilter.innerHTML = '<option value="">All customers &amp; shops</option>';
    shops.forEach(name => {
        const option = document.createElement('option');
        option.value = name;
        option.textContent = name;
        locationFilter.appendChild(option);
    });
    const stillValid = !currentLocation || shops.includes(currentLocation);
    locationFilter.value = stillValid ? currentLocation : '';
    if (currentLocation && !stillValid) {
        updateReportsDashboardFromFilters();
    }
}

function generateTestReport() {
    if (!checkAuthentication()) {
        sessionStorage.setItem('requestedTab', 'reports');
        showAuthModal();
        return;
    }
    
    // Create test report with sample data
    const reportContent = document.getElementById('reportContent');
    
    reportContent.innerHTML = `
        <div class="report-header">
            <h2>📊 CyndyP Stitchcraft - Business Report</h2>
            <p class="report-date">Generated on: ${new Date().toLocaleDateString()}</p>
        </div>
        
        <div class="report-section">
            <h3>📈 Business Overview</h3>
            <div class="stats-grid">
                <div class="stat-card">
                    <h4>Total Projects</h4>
                    <div class="stat-number">47</div>
                    <div class="stat-change positive">+12% from last month</div>
                </div>
                <div class="stat-card">
                    <h4>Total Revenue</h4>
                    <div class="stat-number">$2,450.00</div>
                    <div class="stat-change positive">+18% from last month</div>
                </div>
                <div class="stat-card">
                    <h4>Completed Projects</h4>
                    <div class="stat-number">32</div>
                    <div class="stat-change positive">68% completion rate</div>
                </div>
                <div class="stat-card">
                    <h4>Active Customers</h4>
                    <div class="stat-number">28</div>
                    <div class="stat-change positive">+5 new this month</div>
                </div>
            </div>
        </div>
        
        <div class="report-section">
            <h3>🎯 Project Status Breakdown</h3>
            <div class="status-breakdown">
                <div class="status-item">
                    <span class="status-badge status-pending">Pending</span>
                    <span class="status-count">8 projects</span>
                </div>
                <div class="status-item">
                    <span class="status-badge status-in-progress">In Progress</span>
                    <span class="status-count">7 projects</span>
                </div>
                <div class="status-item">
                    <span class="status-badge status-completed">Completed</span>
                    <span class="status-count">25 projects</span>
                </div>
                <div class="status-item">
                    <span class="status-badge status-sold">Sold</span>
                    <span class="status-count">7 projects</span>
                </div>
            </div>
        </div>
        
        <div class="report-section">
            <h3>💰 Revenue Analysis</h3>
            <div class="revenue-breakdown">
                <div class="revenue-item">
                    <strong>Individual Sales:</strong> $1,850.00 (76%)
                </div>
                <div class="revenue-item">
                    <strong>Shop Sales:</strong> $600.00 (24%)
                </div>
                <div class="revenue-item">
                    <strong>Average Project Value:</strong> $52.13
                </div>
            </div>
        </div>
        
        <div class="report-section">
            <h3>📅 Upcoming Deadlines</h3>
            <div class="deadlines-list">
                <div class="deadline-item urgent">
                    <strong>Custom Wedding Dress</strong> - Due: Tomorrow
                </div>
                <div class="deadline-item warning">
                    <strong>Team Logo Shirts</strong> - Due: In 3 days
                </div>
                <div class="deadline-item normal">
                    <strong>Baby Blanket Set</strong> - Due: Next week
                </div>
            </div>
        </div>
        
        <div class="report-footer">
            <p><strong>Report Summary:</strong> Business is performing well with strong growth in both project volume and revenue. Focus on completing pending projects to maintain customer satisfaction.</p>
            <p class="report-note">This is a test report with sample data for preview purposes.</p>
        </div>
    `;
    
    // Show the report
    document.getElementById('reportModal').style.display = 'block';
    
    showNotification('Test report generated successfully!', 'success');
}

function generateComprehensiveReport() {
    markReportRun(generateComprehensiveReport);
    const reportContent = document.getElementById('reportContent');
    const filters = getReportFilters();
    const filteredData = getFilteredData(filters);
    
    reportContent.innerHTML = `
        <div class="comprehensive-report">
            <div class="report-header">
                <h2>📊 Comprehensive Business Report</h2>
                <p><strong>Generated:</strong> ${new Date().toLocaleString()}</p>
                <p><strong>Period:</strong> ${filters.dateRange}</p>
                ${generateReportScopeNote(filters, filteredData)}
            </div>
            
            <div class="report-sections">
                ${generateFinancialSummary(filteredData)}
                ${generateSalesSummarySection(filteredData, filters)}
                ${generateProjectSummary(filteredData)}
                ${generateCustomerSummary(filteredData)}
                ${generateProductivitySummary(filteredData)}
            </div>
        </div>
    `;
}

function generateFinancialReport() {
    markReportRun(generateFinancialReport);
    ensureReportFiltersReadyForRun();
    const reportContent = document.getElementById('reportContent');
    const filters = getReportFilters();
    const filteredData = getFilteredData(filters);
    
    reportContent.innerHTML = `
        <div class="financial-report">
            <h2>💰 Financial Summary</h2>
            ${generateReportScopeNote(filters, filteredData)}
            <p class="report-filters-help">Revenue below is from <strong>sales in the date range</strong>. The project table uses <strong>list prices</strong> for projects added in the range.</p>
            <div class="financial-stats">
                <div class="stat-card">
                    <div class="stat-number">$${filteredData.totalRevenue.toFixed(2)}</div>
                    <div class="stat-label">Sales Revenue (${filteredData.salesCount})</div>
                </div>
                <div class="stat-card">
                    <div class="stat-number">$${filteredData.avgProjectValue.toFixed(2)}</div>
                    <div class="stat-label">Average Project Value</div>
                </div>
                <div class="stat-card">
                    <div class="stat-number">${filteredData.completedProjects}</div>
                    <div class="stat-label">Completed Projects</div>
                </div>
            </div>
            
            <h3>Revenue by Status</h3>
            <table class="report-table">
                <thead>
                    <tr>
                        <th>Status</th>
                        <th>Count</th>
                        <th>Total Value</th>
                        <th>Average Value</th>
                    </tr>
                </thead>
                <tbody>
                    ${generateRevenueByStatus(filteredData.items)}
                </tbody>
            </table>
        </div>
    `;
}

function formatSignedMoney(amount) {
    const n = Number(amount) || 0;
    const formatted = `$${Math.abs(n).toFixed(2)}`;
    return n < 0 ? `(${formatted})` : formatted;
}

function getSaleGrossAmount(sale) {
    return getSaleAmountTowardMonthlyTotal(sale);
}

function getMonthlyShopReportVendorFee() {
    const storedFee = parseFloat(localStorage.getItem('monthlyShopReportVendorFee'));
    return Number.isFinite(storedFee) ? storedFee : 75;
}

function shopReportCommissionKey(year, month) {
    return `${year}-${month}`;
}

function getDefaultShopCommissionPercent(year, month) {
    return SHOP_VENDOR_AUTO_COMMISSION_PERCENT;
}

function getStoredShopCommissionRates() {
    try {
        const parsed = JSON.parse(localStorage.getItem('monthlyShopReportCommissionByMonth') || '{}');
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (_) {
        return {};
    }
}

function collectShopReportCommissionRates() {
    const rates = { ...getStoredShopCommissionRates() };
    document.querySelectorAll('.shop-report-month-commission').forEach(el => {
        const year = el.dataset.year;
        const month = el.dataset.month;
        const value = parseFloat(el.value);
        if (year && month && Number.isFinite(value)) {
            rates[shopReportCommissionKey(year, month)] = value;
        }
    });
    return rates;
}

function getShopReportCommissionPercent(rates, year, month) {
    const stored = parseFloat(rates[shopReportCommissionKey(year, month)]);
    if (Number.isFinite(stored)) return stored;
    return getDefaultShopCommissionPercent(year, month);
}

function inferShopReportPeriodFromFilters(filters) {
    const bounds = resolveReportPeriodBounds(filters);
    if (!bounds || !filters.startDate || !filters.endDate) return null;
    const start = parseLocalDateYmd(filters.startDate);
    const end = parseLocalDateYmd(filters.endDate);
    if (!start || !end || start.getFullYear() !== end.getFullYear() || start.getMonth() !== end.getMonth()) {
        return null;
    }
    return { year: start.getFullYear(), month: start.getMonth() + 1 };
}

function generateMonthlyShopReport() {
    markReportRun(generateMonthlyShopReport);
    const reportContent = document.getElementById('reportContent');
    if (!reportContent) return;

    const now = new Date();
    const filterPeriod = inferShopReportPeriodFromFilters(getReportFilters());
    const yearEl = document.getElementById('shopReportYear');
    const monthEl = document.getElementById('shopReportMonth');
    const customerEl = document.getElementById('shopReportCustomer');
    const vendorFeeEl = document.getElementById('shopReportVendorFee');
    const commissionRates = collectShopReportCommissionRates();

    const selectedYear = yearEl?.value || (filterPeriod ? String(filterPeriod.year) : String(now.getFullYear()));
    const selectedMonth = monthEl?.value || (filterPeriod ? String(filterPeriod.month) : '');
    const selectedCustomer = customerEl?.value || '';
    const vendorFee = vendorFeeEl
        ? (parseFloat(vendorFeeEl.value) || 0)
        : getMonthlyShopReportVendorFee();

    const years = [...new Set((sales || []).map(s => getSaleCalendarYear(s.dateSold)).filter(y => y != null))]
        .sort((a, b) => b - a);
    if (!years.includes(Number(selectedYear))) {
        years.unshift(Number(selectedYear));
    }
    const customers = [...new Set((sales || []).map(s => s.customer).filter(c => c && c !== 'No Customer'))]
        .sort((a, b) => a.localeCompare(b));

    const monthsToShow = selectedMonth
        ? [Number(selectedMonth)]
        : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

    const monthRows = monthsToShow.map(monthNum => {
        const monthSales = (sales || []).filter(sale => {
            const parts = getSaleDateParts(sale.dateSold);
            if (!parts || String(parts.year) !== String(selectedYear) || parts.month !== monthNum) {
                return false;
            }
            if (selectedCustomer && sale.customer !== selectedCustomer) return false;
            return true;
        });
        const commissionPercent = getShopReportCommissionPercent(commissionRates, selectedYear, monthNum);
        const totalSales = monthSales.reduce((sum, sale) => sum + getSaleGrossAmount(sale), 0);
        const commission = totalSales * (commissionPercent / 100);
        const total = totalSales - commission - vendorFee;
        commissionRates[shopReportCommissionKey(selectedYear, monthNum)] = commissionPercent;
        return {
            monthNum,
            name: monthNames[monthNum - 1],
            count: monthSales.length,
            totalSales,
            commissionPercent,
            commission,
            vendorFee,
            total
        };
    }).filter(row => selectedMonth || row.count > 0);

    try {
        localStorage.setItem('monthlyShopReportCommissionByMonth', JSON.stringify(commissionRates));
        localStorage.setItem('monthlyShopReportVendorFee', String(vendorFee));
        localStorage.removeItem('monthlyShopReportCommission');
    } catch (_) { /* ignore quota */ }

    const yearTotals = monthRows.reduce((acc, row) => {
        acc.totalSales += row.totalSales;
        acc.commission += row.commission;
        acc.vendorFee += row.vendorFee;
        acc.total += row.total;
        acc.count += row.count;
        return acc;
    }, { totalSales: 0, commission: 0, vendorFee: 0, total: 0, count: 0 });
    const uniqueRates = [...new Set(monthRows.map(row => row.commissionPercent))];
    const yearCommissionLabel = uniqueRates.length === 1
        ? `Commission ${uniqueRates[0]}%:`
        : 'Commission:';

    const yearOptions = years.map(y =>
        `<option value="${y}" ${String(y) === String(selectedYear) ? 'selected' : ''}>${y}</option>`
    ).join('');
    const monthOptions = ['<option value="">All months</option>'].concat(
        monthNames.map((name, i) => {
            const val = String(i + 1);
            return `<option value="${val}" ${selectedMonth === val ? 'selected' : ''}>${name}</option>`;
        })
    ).join('');
    const customerOptions = ['<option value="">All shops / customers</option>'].concat(
        customers.map(name => {
            const attr = String(name).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
            const label = SecurityManager.escapeHtml(name);
            return `<option value="${attr}" ${selectedCustomer === name ? 'selected' : ''}>${label}</option>`;
        })
    ).join('');

    const statementBlocks = monthRows.length === 0
        ? `<p>No sales in this period. Pick another month or shop, or record a sale first.</p>`
        : monthRows.map(row => `
        <div class="shop-statement-month">
            <h3>${row.name} ${selectedYear}${row.count ? ` · ${row.count} sale${row.count === 1 ? '' : 's'}` : ''}</h3>
            <table class="shop-statement-lines">
                <tr>
                    <td>Total sales:</td>
                    <td>${formatSignedMoney(row.totalSales)}</td>
                </tr>
                <tr>
                    <td>
                        <label class="shop-statement-commission-label" for="shopReportCommission-${selectedYear}-${row.monthNum}">
                            Commission
                            <input type="number" class="shop-report-month-commission" id="shopReportCommission-${selectedYear}-${row.monthNum}" data-year="${selectedYear}" data-month="${row.monthNum}" min="0" max="100" step="0.1" value="${row.commissionPercent}" onchange="generateMonthlyShopReport()">
                            %:
                        </label>
                    </td>
                    <td>${formatSignedMoney(row.commission)}</td>
                </tr>
                <tr>
                    <td>Vendor fee:</td>
                    <td>${formatSignedMoney(row.vendorFee)}</td>
                </tr>
                <tr class="statement-total">
                    <td>Total:</td>
                    <td class="${row.total < 0 ? 'shop-statement-negative' : 'shop-statement-positive'}">${formatSignedMoney(row.total)}</td>
                </tr>
            </table>
        </div>
    `).join('');

    const yearSummary = (!selectedMonth && monthRows.length > 0) ? `
        <div class="shop-statement-month">
            <h3>${selectedYear} totals</h3>
            <table class="shop-statement-lines">
                <tr>
                    <td>Total sales:</td>
                    <td>${formatSignedMoney(yearTotals.totalSales)}</td>
                </tr>
                <tr>
                    <td>${yearCommissionLabel}</td>
                    <td>${formatSignedMoney(yearTotals.commission)}</td>
                </tr>
                <tr>
                    <td>Vendor fee:</td>
                    <td>${formatSignedMoney(yearTotals.vendorFee)}</td>
                </tr>
                <tr class="statement-total">
                    <td>Total:</td>
                    <td class="${yearTotals.total < 0 ? 'shop-statement-negative' : 'shop-statement-positive'}">${formatSignedMoney(yearTotals.total)}</td>
                </tr>
            </table>
        </div>
    ` : '';

    const filterHint = filterPeriod && !yearEl?.value && !monthEl?.value
        ? `<p class="report-scope-note">Month/year pre-filled from report date filters (${monthNames[filterPeriod.month - 1]} ${filterPeriod.year}).</p>`
        : '';

    const consignmentStats = computeConsignmentTimingStats({
        customer: selectedCustomer,
        year: Number(selectedYear),
        month: selectedMonth ? Number(selectedMonth) : null
    });

    reportContent.innerHTML = `
        <div class="financial-report monthly-shop-report">
            <h2>Monthly Shop Statement</h2>
            ${filterHint}
            <p>Each sale line counts at its register amount (listed price minus any vendor discount). Monthly shop commission is calculated on that month’s total — not per item. Subtract the vendor fee for your payout. Negative totals show in parentheses.</p>
            ${renderConsignmentTimingStatsBlock(consignmentStats, selectedCustomer ? `Consignment timing — ${selectedCustomer}` : 'Consignment timing')}
            <div class="shop-statement-controls no-print">
                <div>
                    <label for="shopReportYear">Year</label>
                    <select id="shopReportYear" onchange="generateMonthlyShopReport()">${yearOptions}</select>
                </div>
                <div>
                    <label for="shopReportMonth">Month</label>
                    <select id="shopReportMonth" onchange="generateMonthlyShopReport()">${monthOptions}</select>
                </div>
                <div>
                    <label for="shopReportCustomer">Shop / customer</label>
                    <select id="shopReportCustomer" onchange="generateMonthlyShopReport()">${customerOptions}</select>
                </div>
                <div>
                    <label for="shopReportVendorFee">Vendor fee $</label>
                    <input type="number" id="shopReportVendorFee" min="0" step="0.01" value="${vendorFee}" onchange="generateMonthlyShopReport()">
                </div>
            </div>
            ${statementBlocks}
            ${yearSummary}
        </div>
    `;
}

function generateCustomerReport() {
    markReportRun(generateCustomerReport);
    const reportContent = document.getElementById('reportContent');
    const filters = getReportFilters();
    const filteredData = getFilteredData(filters);
    
    reportContent.innerHTML = `
        <div class="customer-report">
            <h2>👥 Customer Analytics</h2>
            <div class="customer-stats">
                <div class="stat-card">
                    <div class="stat-number">${filteredData.uniqueCustomers}</div>
                    <div class="stat-label">Total Customers</div>
                </div>
                <div class="stat-card">
                    <div class="stat-number">${filteredData.avgProjectsPerCustomer.toFixed(1)}</div>
                    <div class="stat-label">Avg Projects per Customer</div>
                </div>
                <div class="stat-card">
                    <div class="stat-number">$${filteredData.avgCustomerValue.toFixed(2)}</div>
                    <div class="stat-label">Avg Customer Value</div>
                </div>
            </div>
            
            <h3>Top Customers by Project Count</h3>
            <table class="report-table">
                <thead>
                    <tr>
                        <th>Customer</th>
                        <th>Projects</th>
                        <th>Total Spent</th>
                        <th>Last Project</th>
                    </tr>
                </thead>
                <tbody>
                    ${generateTopCustomers(filteredData.items)}
                </tbody>
            </table>
        </div>
    `;
}

function generateProductivityReport() {
    markReportRun(generateProductivityReport);
    const reportContent = document.getElementById('reportContent');
    const filters = getReportFilters();
    const filteredData = getFilteredData(filters);
    
    reportContent.innerHTML = `
        <div class="productivity-report">
            <h2>⚡ Productivity Report</h2>
            <div class="productivity-stats">
                <div class="stat-card">
                    <div class="stat-number">${filteredData.completionRate.toFixed(1)}%</div>
                    <div class="stat-label">Completion Rate</div>
                </div>
                <div class="stat-card">
                    <div class="stat-number">${filteredData.avgDaysToComplete.toFixed(1)}</div>
                    <div class="stat-label">Avg Days to Complete</div>
                </div>
                <div class="stat-card">
                    <div class="stat-number">${filteredData.projectsThisMonth}</div>
                    <div class="stat-label">Projects This Month</div>
                </div>
            </div>
            
            <h3>Status Distribution</h3>
            <table class="report-table">
                <thead>
                    <tr>
                        <th>Status</th>
                        <th>Count</th>
                        <th>Percentage</th>
                    </tr>
                </thead>
                <tbody>
                    ${generateStatusDistribution(filteredData.items)}
                </tbody>
            </table>
        </div>
    `;
}

function generateInventoryReport() {
    markReportRun(generateInventoryReport);
    const reportContent = document.getElementById('reportContent');
    const filters = getReportFilters();
    const filteredData = getFilteredData(filters);
    
    reportContent.innerHTML = `
        <div class="inventory-report">
            <h2>📦 Inventory Status Report</h2>
            ${generateReportScopeNote(filters, filteredData)}
            <div class="inventory-summary">
                <p><strong>Total Items:</strong> ${filteredData.items.length}</p>
                <p><strong>Customer / shop:</strong> ${filters.shopOrCustomer || filters.location || 'All'}</p>
                <p><strong>Status:</strong> ${filters.status || 'All Status'}</p>
                <p><strong>Generated:</strong> ${new Date().toLocaleDateString()}</p>
            </div>
            
            <table class="report-table">
                <thead>
                    <tr>
                        <th>Project</th>
                        <th>Customer</th>
                        <th>Location</th>
                        <th>Status</th>
                        <th>Priority</th>
                        <th>Price</th>
                        <th>Due Date</th>
                    </tr>
                </thead>
                <tbody>
                    ${filteredData.items.map(item => `
                        <tr>
                            <td>${SecurityManager.escapeHtml(getInventoryItemDisplayName(item, 'Untitled'))}</td>
                            <td>${item.customer || 'No Customer'}</td>
                            <td>${item.location || 'Not specified'}</td>
                            <td><span class="status-badge status-${item.status}">${item.status}</span></td>
                            <td>${item.priority || 'medium'}</td>
                            <td>$${item.price ? parseFloat(item.price).toFixed(2) : '0.00'}</td>
                            <td>${item.dueDate ? new Date(item.dueDate).toLocaleDateString() : 'Not set'}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        </div>
    `;
}

// Helper functions for reports
function getReportFilters() {
    const shopOrCustomer = document.getElementById('reportLocationFilter')?.value || '';
    const status = document.getElementById('reportStatusFilter')?.value || '';
    const dateFilter = document.getElementById('reportDateFilter')?.value || '';
    const reportYear = document.getElementById('reportYearFilter')?.value || '';
    const reportMonth = document.getElementById('reportMonthFilter')?.value || '';
    const startDate = document.getElementById('reportStartDate')?.value || '';
    const endDate = document.getElementById('reportEndDate')?.value || '';

    let dateRange = 'All time';
    const bounds = resolveReportPeriodBounds({
        dateFilter,
        startDate,
        endDate,
        reportYear,
        reportMonth
    });
    if (bounds) {
        dateRange = bounds.label;
    }

    return {
        shopOrCustomer,
        location: shopOrCustomer,
        status,
        dateFilter,
        reportYear,
        reportMonth,
        startDate,
        endDate,
        dateRange
    };
}

function getFilteredData(filters) {
    const filteredItems = getFilteredProjects(filters);
    const filteredSales = getFilteredSales(filters);

    const totalRevenue = filteredSales.reduce((sum, sale) => sum + getSaleRevenueAmount(sale), 0);
    const completedProjects = filteredItems.filter(item => item.status === 'completed' || item.status === 'sold' || item.status === 'gift').length;
    const uniqueCustomers = new Set(filteredItems.map(item => item.customer).filter(customer => customer)).size;
    const projectsWithValue = filteredItems.filter(item => item.price && item.price > 0);
    const avgProjectValue = projectsWithValue.length > 0 ?
        projectsWithValue.reduce((sum, item) => sum + parseFloat(item.price), 0) / projectsWithValue.length : 0;
    const completionRate = filteredItems.length > 0 ? (completedProjects / filteredItems.length * 100) : 0;
    const avgProjectsPerCustomer = uniqueCustomers > 0 ? filteredItems.length / uniqueCustomers : 0;
    const salesCustomers = new Set(filteredSales.map(s => s.customer).filter(Boolean)).size;
    const avgCustomerValue = salesCustomers > 0 ? totalRevenue / salesCustomers : 0;

    const completedItems = filteredItems.filter(item => item.status === 'completed' && item.dateAdded);
    const avgDaysToComplete = completedItems.length > 0 ?
        completedItems.reduce((sum, item) => {
            const start = new Date(item.dateAdded);
            const end = new Date();
            return sum + Math.floor((end - start) / (1000 * 60 * 60 * 24));
        }, 0) / completedItems.length : 0;

    const thisMonth = new Date();
    thisMonth.setDate(1);
    const projectsThisMonth = filteredItems.filter(item => new Date(item.dateAdded) >= thisMonth).length;

    return {
        items: filteredItems,
        sales: filteredSales,
        salesCount: filteredSales.length,
        projectCount: filteredItems.length,
        totalRevenue,
        completedProjects,
        uniqueCustomers,
        avgProjectValue,
        completionRate,
        avgProjectsPerCustomer,
        avgCustomerValue,
        avgDaysToComplete,
        projectsThisMonth
    };
}

function generateReportScopeNote(filters, filteredData) {
    const bounds = resolveReportPeriodBounds(filters);
    if (!bounds) {
        return `<p class="report-scope-note">Showing all time · ${filteredData.salesCount} sales · ${filteredData.projectCount} projects in scope.</p>`;
    }
    return `<p class="report-scope-note"><strong>${SecurityManager.escapeHtml(bounds.label)}</strong> · ${filteredData.salesCount} sale${filteredData.salesCount === 1 ? '' : 's'} · ${filteredData.projectCount} project${filteredData.projectCount === 1 ? '' : 's'} added in range.</p>`;
}

function formatSaleReportDate(dateSold) {
    const parts = getSaleDateParts(dateSold);
    if (!parts) return '—';
    const iso = String(dateSold).match(/^(\d{4}-\d{2}-\d{2})/);
    if (iso) return iso[1];
    return new Date(dateSold).toLocaleDateString();
}

function generateSalesReportEmptyState(filters, filteredSales) {
    const bounds = resolveReportPeriodBounds(filters);
    const allSales = Array.isArray(sales) ? sales.length : 0;
    if (filteredSales.length > 0) return '';
    let hint = `Loaded ${allSales} sale${allSales === 1 ? '' : 's'} in this browser session.`;
    if (allSales === 0) {
        hint += ' If you just logged in, wait for “Loading data…” to finish, then click Apply again.';
    }
    if (filters.dateFilter === 'month') {
        const now = new Date();
        hint += ` “This Month” means ${REPORT_MONTH_NAMES[now.getMonth()]} ${now.getFullYear()} only — use Year + Month (e.g. October + 2026) for a specific month.`;
    } else if (bounds) {
        hint += ' Widen the date range, set Year + Month, or click Clear and try October + 2026.';
    } else {
        hint += ' Set Year and Month (or start/end dates), click Apply, then open Sales Report.';
    }
    const shop = filters.shopOrCustomer || filters.location;
    if (shop) {
        hint += ` Customer/shop filter is set to “${SecurityManager.escapeHtml(shop)}”.`;
    }
    return `<div class="report-empty-state"><p>No sales match this period${bounds ? ` (${SecurityManager.escapeHtml(bounds.label)})` : ''}.</p><p>${hint}</p></div>`;
}

function generateSalesReport() {
    markReportRun(generateSalesReport);
    ensureReportFiltersReadyForRun();
    const reportContent = document.getElementById('reportContent');
    if (!reportContent) return;
    const filters = getReportFilters();
    const filteredData = getFilteredData(filters);
    const filteredSales = filteredData.sales;
    const shopTotal = filteredSales.filter(isShopConsignmentSale).reduce((sum, s) => sum + getSaleRevenueAmount(s), 0);
    const otherTotal = filteredSales.filter(s => !isShopConsignmentSale(s)).reduce((sum, s) => sum + getSaleRevenueAmount(s), 0);

    const rows = filteredSales.length === 0
        ? ''
        : filteredSales
            .slice()
            .sort((a, b) => String(a.dateSold || '').localeCompare(String(b.dateSold || '')))
            .map(sale => {
                const name = SecurityManager.escapeHtml(sale.itemName || sale.description || 'Sale');
                const customer = SecurityManager.escapeHtml(sale.customer || '—');
                const channel = sale.saleChannel === 'shop' ? 'Shop' : 'Individual';
                const amount = getSaleRevenueAmount(sale);
                return `<tr>
                    <td>${formatSaleReportDate(sale.dateSold)}</td>
                    <td>${name}</td>
                    <td>${customer}</td>
                    <td>${channel}</td>
                    <td>$${amount.toFixed(2)}</td>
                </tr>`;
            }).join('');

    const salesBounds = resolveReportPeriodBounds(filters);
    const consignmentStats = computeConsignmentTimingStats({
        customer: filters.shopOrCustomer || filters.location || '',
        year: salesBounds ? salesBounds.start.getFullYear() : null,
        month: salesBounds && salesBounds.start.getMonth() === salesBounds.end.getMonth()
            ? salesBounds.start.getMonth() + 1
            : null
    });

    reportContent.innerHTML = `
        <div class="sales-report">
            <h2>🧾 Sales Report</h2>
            ${generateReportScopeNote(filters, filteredData)}
            ${generateSalesReportEmptyState(filters, filteredSales)}
            ${renderConsignmentTimingStatsBlock(consignmentStats, 'Consignment timing (filtered scope)')}
            <div class="financial-stats">
                <div class="stat-card">
                    <div class="stat-number">$${filteredData.totalRevenue.toFixed(2)}</div>
                    <div class="stat-label">Total (${filteredSales.length} sales)</div>
                </div>
                <div class="stat-card">
                    <div class="stat-number">$${shopTotal.toFixed(2)}</div>
                    <div class="stat-label">Shop register total</div>
                </div>
                <div class="stat-card">
                    <div class="stat-number">$${otherTotal.toFixed(2)}</div>
                    <div class="stat-label">Other sales</div>
                </div>
            </div>
            ${filteredSales.length ? `
            <table class="report-table">
                <thead>
                    <tr>
                        <th>Sale date</th>
                        <th>Item</th>
                        <th>Customer / location</th>
                        <th>Channel</th>
                        <th>Amount</th>
                    </tr>
                </thead>
                <tbody>${rows}</tbody>
            </table>` : ''}
        </div>
    `;
    updateReportFilterStatus(filters, filteredData);
}

function generateRevenueByStatus(items) {
    const statusGroups = {};
    items.forEach(item => {
        if (!statusGroups[item.status]) {
            statusGroups[item.status] = { count: 0, totalValue: 0 };
        }
        statusGroups[item.status].count++;
        statusGroups[item.status].totalValue += parseFloat(item.price || 0);
    });
    
    return Object.entries(statusGroups).map(([status, data]) => `
        <tr>
            <td>${status}</td>
            <td>${data.count}</td>
            <td>$${data.totalValue.toFixed(2)}</td>
            <td>$${data.count > 0 ? (data.totalValue / data.count).toFixed(2) : '0.00'}</td>
        </tr>
    `).join('');
}

function generateTopCustomers(items) {
    const customerData = {};
    items.forEach(item => {
        if (item.customer) {
            if (!customerData[item.customer]) {
                customerData[item.customer] = { projects: 0, totalSpent: 0, lastProject: null };
            }
            customerData[item.customer].projects++;
            customerData[item.customer].totalSpent += parseFloat(item.price || 0);
            if (!customerData[item.customer].lastProject || new Date(item.dateAdded) > new Date(customerData[item.customer].lastProject)) {
                customerData[item.customer].lastProject = item.dateAdded;
            }
        }
    });
    
    return Object.entries(customerData)
        .sort((a, b) => b[1].projects - a[1].projects)
        .slice(0, 10)
        .map(([customer, data]) => `
            <tr>
                <td>${customer}</td>
                <td>${data.projects}</td>
                <td>$${data.totalSpent.toFixed(2)}</td>
                <td>${data.lastProject ? new Date(data.lastProject).toLocaleDateString() : 'N/A'}</td>
            </tr>
        `).join('');
}

function generateStatusDistribution(items) {
    const statusCounts = {};
    items.forEach(item => {
        statusCounts[item.status] = (statusCounts[item.status] || 0) + 1;
    });
    
    return Object.entries(statusCounts).map(([status, count]) => `
        <tr>
            <td>${status}</td>
            <td>${count}</td>
            <td>${items.length > 0 ? (count / items.length * 100).toFixed(1) : 0}%</td>
        </tr>
    `).join('');
}

function generateSalesSummarySection(data, filters) {
    if (!data.sales || data.sales.length === 0) {
        return `
        <div class="report-section">
            <h3>🧾 Sales in period</h3>
            ${generateSalesReportEmptyState(filters, data.sales || [])}
        </div>`;
    }
    const topLines = data.sales.slice(0, 5).map(sale => {
        const name = SecurityManager.escapeHtml(sale.itemName || 'Sale');
        return `<li>${formatSaleReportDate(sale.dateSold)} — ${name} — $${getSaleRevenueAmount(sale).toFixed(2)}</li>`;
    }).join('');
    return `
        <div class="report-section">
            <h3>🧾 Sales in period (${data.salesCount})</h3>
            <p>Total sales revenue: <strong>$${data.totalRevenue.toFixed(2)}</strong></p>
            <ul class="report-sales-preview">${topLines}</ul>
            <p><em>Use Sales Report for the full list.</em></p>
        </div>`;
}

function generateFinancialSummary(data) {
    return `
        <div class="report-section">
            <h3>💰 Financial Overview</h3>
            <div class="financial-grid">
                <div class="financial-item">
                    <span class="label">Sales revenue (${data.salesCount}):</span>
                    <span class="value">$${data.totalRevenue.toFixed(2)}</span>
                </div>
                <div class="financial-item">
                    <span class="label">Average Project Value:</span>
                    <span class="value">$${data.avgProjectValue.toFixed(2)}</span>
                </div>
                <div class="financial-item">
                    <span class="label">Completed Projects:</span>
                    <span class="value">${data.completedProjects}</span>
                </div>
            </div>
        </div>
    `;
}

function generateProjectSummary(data) {
    return `
        <div class="report-section">
            <h3>📋 Project Overview</h3>
            <div class="project-grid">
                <div class="project-item">
                    <span class="label">Total Projects:</span>
                    <span class="value">${data.items.length}</span>
                </div>
                <div class="project-item">
                    <span class="label">Completion Rate:</span>
                    <span class="value">${data.completionRate.toFixed(1)}%</span>
                </div>
                <div class="project-item">
                    <span class="label">Active Customers:</span>
                    <span class="value">${data.uniqueCustomers}</span>
                </div>
            </div>
        </div>
    `;
}

function generateCustomerSummary(data) {
    return `
        <div class="report-section">
            <h3>👥 Customer Overview</h3>
            <div class="customer-grid">
                <div class="customer-item">
                    <span class="label">Total Customers:</span>
                    <span class="value">${data.uniqueCustomers}</span>
                </div>
                <div class="customer-item">
                    <span class="label">Avg Projects per Customer:</span>
                    <span class="value">${data.avgProjectsPerCustomer.toFixed(1)}</span>
                </div>
                <div class="customer-item">
                    <span class="label">Avg Customer Value:</span>
                    <span class="value">$${data.avgCustomerValue.toFixed(2)}</span>
                </div>
            </div>
        </div>
    `;
}

function generateProductivitySummary(data) {
    return `
        <div class="report-section">
            <h3>⚡ Productivity Overview</h3>
            <div class="productivity-grid">
                <div class="productivity-item">
                    <span class="label">Avg Days to Complete:</span>
                    <span class="value">${data.avgDaysToComplete.toFixed(1)} days</span>
                </div>
                <div class="productivity-item">
                    <span class="label">Projects This Month:</span>
                    <span class="value">${data.projectsThisMonth}</span>
                </div>
                <div class="productivity-item">
                    <span class="label">Completion Rate:</span>
                    <span class="value">${data.completionRate.toFixed(1)}%</span>
                </div>
            </div>
        </div>
    `;
}

function printCurrentReport() {
    console.log('🖨️ Starting print report process...');
    
    try {
        // Check what report is currently displayed
        const reportContent = document.getElementById('reportContent');
        if (!reportContent || !reportContent.innerHTML.trim()) {
            console.log('📊 No report content found, generating default inventory report...');
            generateInventoryReport();
        } else {
            console.log('📊 Using existing report content...');
        }
        console.log('✅ Report content ready for printing');
        
        // Get the current report content for printing
        if (!reportContent) {
            console.error('❌ Report content element not found');
            alert('Error: Report content not found. Please try generating a report first.');
            return;
        }
        
        console.log('📄 Report content found, creating print window...');
        
        const printWindow = window.open('', '_blank', 'width=800,height=600');
        if (!printWindow) {
            console.error('❌ Failed to open print window (popup blocked?)');
            alert('Error: Could not open print window. Please check if popups are blocked.');
            return;
        }
        
        // Use SecurityManager helper for safe document writing
        const reportHTML = `
            <!DOCTYPE html>
            <html>
                <head>
                    <title>CyndyP Stitchcraft - Inventory Report</title>
                    <meta charset="UTF-8">
                    <style>
                        body { 
                            font-family: Arial, sans-serif; 
                            margin: 20px; 
                            color: #333;
                            line-height: 1.4;
                        }
                        .inventory-report { 
                            max-width: 100%; 
                            margin: 0 auto; 
                        }
                        .inventory-report h2 { 
                            color: #2C3E2D; 
                            margin-bottom: 20px;
                            text-align: center;
                            border-bottom: 2px solid #6B8E5A;
                            padding-bottom: 10px;
                        }
                        .inventory-summary { 
                            background-color: #f8f9fa; 
                            padding: 15px; 
                            border-radius: 5px; 
                            margin-bottom: 20px;
                            display: flex;
                            justify-content: space-between;
                            flex-wrap: wrap;
                        }
                        .inventory-summary p {
                            margin: 5px 0;
                            font-weight: bold;
                        }
                        .report-table { 
                            width: 100%; 
                            border-collapse: collapse; 
                            margin: 20px 0;
                            font-size: 12px;
                        }
                        .report-table th, .report-table td { 
                            border: 1px solid #ddd; 
                            padding: 8px; 
                            text-align: left; 
                        }
                        .report-table th { 
                            background-color: #6B8E5A; 
                            color: white;
                            font-weight: bold;
                        }
                        .report-table tr:nth-child(even) {
                            background-color: #f9f9f9;
                        }
                        .status-badge {
                            padding: 2px 6px;
                            border-radius: 3px;
                            font-size: 10px;
                            font-weight: bold;
                            text-transform: uppercase;
                        }
                        .status-pending { background-color: #fff3cd; color: #856404; }
                        .status-in-progress { background-color: #d1ecf1; color: #0c5460; }
                        .status-completed { background-color: #d4edda; color: #155724; }
                        .status-sold { background-color: #f8d7da; color: #721c24; }
                        @media print { 
                            body { margin: 0; }
                            .inventory-summary { 
                                flex-direction: column; 
                                gap: 5px;
                            }
                        }
                    </style>
                </head>
                <body>
                    ${reportContent.innerHTML}
                </body>
            </html>
        `;
        
        SecurityManager.writeToWindow(printWindow, reportHTML);
        console.log('📝 Print window content written');
        
        // Wait for content to load, then print
        setTimeout(() => {
            console.log('🖨️ Attempting to print...');
            printWindow.focus();
            printWindow.print();
            
            // Close window after a delay to allow printing
            setTimeout(() => {
                printWindow.close();
                console.log('✅ Print window closed');
            }, 1000);
        }, 500);
        
    } catch (error) {
        console.error('❌ Error in print function:', error);
        alert('Error generating print report: ' + error.message);
    }
}

function exportData() {
    const data = {
        inventory,
        customers,
        sales,
        exportDate: new Date().toISOString()
    };
    
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `embroidery-inventory-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    
    showNotification('Data exported successfully!', 'success');
}

// Modal Functions
function closeModal(modalId) {
    console.log('Closing modal:', modalId); // Debug log
    const modal = document.getElementById(modalId);
    if (modal) {
        if (modalId === 'logoTagModal') {
            modal.classList.remove('logo-tag-modal-visible');
            modal.setAttribute('aria-hidden', 'true');
        }
        modal.style.display = 'none';
        
        // Remove mobile modal-open class from body
        document.body.classList.remove('modal-open');
        
        // Clear any form data
        const form = modal.querySelector('form');
        if (form) {
            form.reset();
        }
        
        // Clear any image previews
        const imagePreviews = modal.querySelectorAll('[id$="_preview"]');
        imagePreviews.forEach(preview => preview.remove());
        
        console.log('Modal closed successfully and body class removed'); // Debug log
    } else {
        console.error('Modal not found:', modalId); // Debug log
    }
}

// Close modal when clicking the dimmed backdrop (use addEventListener so we never overwrite window.onclick)
(function setupModalBackdropClose() {
    if (window.__modalBackdropCloseInstalled) return;
    window.__modalBackdropCloseInstalled = true;
    document.addEventListener('click', function modalBackdropCloseListener(event) {
        document.querySelectorAll('.modal').forEach(modal => {
            if (event.target !== modal) return;
            if (modal.id) {
                closeModal(modal.id);
            } else {
                modal.style.display = 'none';
            }
        });
    });
})();

// Work In Progress Management
function loadWIPTab() {
    // Always update WIP tab content when called
    console.log('🔄 Loading WIP tab content');
    
    const wipItems = inventory.filter(item => 
        item.status === 'pending' || 
        item.status === 'in-progress'
    );
    
    console.log('🔍 WIP Items found:', wipItems.length);
    console.log('📋 WIP Items details:', wipItems.map(item => ({
        name: item.name,
        status: item.status,
        index: inventory.indexOf(item)
    })));
    
    updateWIPStats(wipItems);
    loadWIPGrid(wipItems);
    
    // Populate customer filter dropdown
    populateCustomerSelect('wipCustomerFilter');
    
    // Apply any saved filters
    restoreFilters('wip');
    filterWIP();
    
    // Desktop table loaded
}

function updateWIPStats(wipItems) {
    const wipCount = wipItems.filter(item => 
        item.status === 'in-progress'
    ).length;
    const pendingCount = wipItems.filter(item => item.status === 'pending').length;
    const completedToday = inventory.filter(item => {
        if (item.status !== 'completed' && item.status !== 'sold' && item.status !== 'gift') return false;
        const today = new Date().toDateString();
        const itemDate = new Date(item.dateAdded).toDateString();
        return itemDate === today;
    }).length;
    
    // Update the stats display
    const wipCountEl = document.getElementById('wipCount');
    const wipPendingCountEl = document.getElementById('wipPendingCount');
    const wipCompletedTodayEl = document.getElementById('wipCompletedToday');
    
    if (wipCountEl) wipCountEl.textContent = wipCount;
    if (wipPendingCountEl) wipPendingCountEl.textContent = pendingCount;
    if (wipCompletedTodayEl) wipCompletedTodayEl.textContent = completedToday;
}

function loadWIPGrid(wipItems) {
    const wipGrid = document.getElementById('wipGrid');
    
    // Check if the WIP grid element exists
    if (!wipGrid) {
        console.log('WIP grid not found, skipping WIP grid update');
        return;
    }
    
    wipGrid.innerHTML = '';
    
    if (wipItems.length === 0) {
        wipGrid.innerHTML = `
            <div class="empty-wip">
                <i class="fas fa-tools"></i>
                <h3>No Work In Progress</h3>
                <p>All caught up! Add new projects to see them here.</p>
            </div>
        `;
        return;
    }
    
    wipItems.forEach((item, index) => {
        const originalIndex = inventory.indexOf(item);
        const priority = item.priority || 'medium';
        const daysInProgress = item.dateAdded ? 
            Math.floor((new Date() - new Date(item.dateAdded)) / (1000 * 60 * 60 * 24)) : 0;
        
        console.log(`🔄 WIP Item ${index}:`, {
            name: item.name,
            status: item.status,
            originalIndex: originalIndex
        });
        
        const wipItem = document.createElement('div');
        wipItem.className = `wip-item wip-priority-${priority}`;
        wipItem.innerHTML = `
            <div class="wip-item-header">
                <h3 class="wip-item-title">${item.name}</h3>
                <span class="wip-item-status">${item.status.replace('-', ' ')}</span>
            </div>
            <div class="wip-item-content">
                <p class="wip-item-description">${item.description || 'No description provided'}</p>
                <div class="wip-item-meta">
                    <div class="wip-meta-item">
                        <div class="wip-meta-label">Customer</div>
                        <div class="wip-meta-value">${item.customer || 'No Customer'}</div>
                    </div>
                    <div class="wip-meta-item">
                        <div class="wip-meta-label">Location</div>
                        <div class="wip-meta-value">${item.location || 'Not specified'}</div>
                    </div>
                    <div class="wip-meta-item">
                        <div class="wip-meta-label">Price</div>
                        <div class="wip-meta-value">$${item.price ? parseFloat(item.price).toFixed(2) : '0.00'}</div>
                    </div>
                    <div class="wip-meta-item">
                        <div class="wip-meta-label">Days in Progress</div>
                        <div class="wip-meta-value">${daysInProgress}</div>
                    </div>
                </div>
                <div class="wip-item-actions">
                    <button class="btn btn-primary" onclick="editWIPItem(${originalIndex})">
                        <i class="fas fa-edit"></i> Edit
                    </button>
                    <button class="btn btn-info" onclick="updateWIPStatus(${originalIndex})">
                        <i class="fas fa-arrow-right"></i> Update Status
                    </button>
                    <button type="button" class="btn btn-danger" onclick="deleteItem(${originalIndex})" title="Delete">
                        <i class="fas fa-trash"></i> Delete
                    </button>
                </div>
            </div>
        `;
        wipGrid.appendChild(wipItem);
    });
}

function filterWIP() {
    saveCurrentFilters('wip');
    const searchTerm = document.getElementById('wipSearch').value.toLowerCase();
    const statusFilter = document.getElementById('wipStatusFilter').value;
    const customerFilter = document.getElementById('wipCustomerFilter').value;
    const priorityFilter = document.getElementById('wipPriorityFilter').value;
    
    let filteredItems = inventory.filter(item => 
        item.status === 'pending' || 
        item.status === 'in-progress' || 
        item.status === 'in-progress'
    );
    
    if (searchTerm) {
        filteredItems = filteredItems.filter(item => 
            (item.name || '').toLowerCase().includes(searchTerm) ||
            (item.customer || '').toLowerCase().includes(searchTerm) ||
            (item.description || '').toLowerCase().includes(searchTerm)
        );
    }
    
    if (statusFilter) {
        filteredItems = filteredItems.filter(item => item.status === statusFilter);
    }
    
    if (customerFilter) {
        filteredItems = filteredItems.filter(item => item.customer === customerFilter);
    }
    
    if (priorityFilter) {
        filteredItems = filteredItems.filter(item => (item.priority || 'medium') === priorityFilter);
    }
    
    updateWIPStats(filteredItems);
    loadWIPGrid(filteredItems);
}

function markAllWIPComplete() {
    const wipItems = inventory.filter(item => 
        item.status === 'in-progress'
    );
    
    if (wipItems.length === 0) {
        showNotification('No work in progress items to complete!', 'info');
        return;
    }
    
    if (confirm(`Mark all ${wipItems.length} work in progress items as completed?`)) {
        wipItems.forEach(item => {
            if (item.isGift) {
                item.status = 'gift';
                item.isGift = true;
            } else {
                item.status = 'completed';
            }
        });
        saveData();
        loadWIPTab();
        loadInventoryTable();
        showNotification(`Marked ${wipItems.length} items as completed!`, 'success');
    }
}

function updateWIPStatus(index) {
    openWIPStatusModal(index);
}

function openWIPStatusModal(index) {
    const item = inventory[index];
    if (!item) {
        showNotification('Item not found', 'error');
        return;
    }
    if (item.status !== 'pending' && item.status !== 'in-progress') {
        showNotification('Only pending or in-progress items appear on WIP', 'info');
        return;
    }

    const indexField = document.getElementById('wipStatusIndex');
    if (indexField) indexField.value = String(index);

    const label = document.getElementById('wipStatusItemLabel');
    if (label) {
        label.textContent = item.description || item.name || 'Untitled';
    }

    const statusEl = document.getElementById('wipStatus');
    if (statusEl) {
        statusEl.value = item.isGift || item.status === 'gift' ? 'gift' : (item.status || 'pending');
    }

    const giftEl = document.getElementById('wipIsGift');
    if (giftEl) {
        giftEl.checked = !!(item.isGift || item.status === 'gift');
    }
    applyGiftRestrictionsToProjectStatusSelect('wipStatus', giftEl?.checked);

    const saleDateEl = document.getElementById('wipSaleDate');
    const linkedSale = findSaleForInventoryItem(item, index);
    if (saleDateEl) {
        saleDateEl.value = linkedSale?.dateSold || item.dateSold || getLocalISODate();
    }
    toggleProjectSaleDateField('wip');

    const modal = document.getElementById('wipStatusModal');
    if (modal) modal.style.display = 'block';
}

async function applyWIPStatusFromModal(e) {
    e.preventDefault();

    const index = parseInt(document.getElementById('wipStatusIndex')?.value, 10);
    if (!Number.isFinite(index) || index < 0 || index >= inventory.length) {
        showNotification('Invalid item', 'error');
        return;
    }

    const item = inventory[index];
    const statusPick = document.getElementById('wipStatus')?.value || 'pending';
    const isGift = document.getElementById('wipIsGift')?.checked === true;

    if (isGift && statusPick === 'sold') {
        showNotification('Gift projects cannot be marked as sold.', 'error');
        return;
    }

    if (statusPick === 'sold') {
        closeModal('wipStatusModal');
        openMarkAsSoldModal(index);
        return;
    }

    const resolved = resolveGiftProjectStatus(statusPick, isGift);
    const expandedCustomers = getCurrentlyExpandedCustomerGroups();

    inventory[index].status = resolved.status;
    inventory[index].isGift = resolved.isGift;

    if (resolved.status === 'completed' && !resolved.isGift && !inventory[index].dateCompleted) {
        inventory[index].dateCompleted = new Date().toISOString();
    }

    await saveData();
    closeModal('wipStatusModal');

    loadWIPTab();
    loadInventoryTable();
    if (typeof loadProjectsCards === 'function') loadProjectsCards();
    if (typeof loadCompletedItemsTable === 'function') loadCompletedItemsTable();
    updateDashboardStats();
    restoreExpandedCustomerGroups(expandedCustomers);

    const statusNames = {
        pending: 'Pending',
        'in-progress': 'In Progress',
        completed: 'Completed',
        gift: 'Gift',
        sold: 'Sold'
    };
    showNotification(`Status set to ${statusNames[resolved.status] || resolved.status}`, 'success');
}

// Mobile Confirmation Dialog
function showMobileConfirmation(title, message, onConfirm, onCancel = null) {
    // Remove existing confirmation if any
    const existing = document.querySelector('.mobile-confirmation');
    if (existing) existing.remove();
    
    // Create confirmation dialog
    const confirmation = document.createElement('div');
    confirmation.className = 'mobile-confirmation';
    confirmation.innerHTML = `
        <h3>${title}</h3>
        <p>${message}</p>
        <div class="mobile-confirmation-buttons">
            <button class="btn btn-secondary" onclick="closeMobileConfirmation()">Cancel</button>
            <button class="btn btn-danger" onclick="confirmMobileAction()">Confirm</button>
        </div>
    `;
    
    // Add to page
    document.body.appendChild(confirmation);
    
    // Store callbacks globally
    window.mobileConfirmCallback = onConfirm;
    window.mobileCancelCallback = onCancel;
    
    // Add backdrop
    const backdrop = document.createElement('div');
    backdrop.className = 'mobile-confirmation-backdrop';
    backdrop.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        width: 100vw;
        height: 100vh;
        background: rgba(0,0,0,0.5);
        z-index: 9999;
    `;
    document.body.appendChild(backdrop);
}

function closeMobileConfirmation() {
    const confirmation = document.querySelector('.mobile-confirmation');
    const backdrop = document.querySelector('.mobile-confirmation-backdrop');
    
    if (confirmation) confirmation.remove();
    if (backdrop) backdrop.remove();
    
    if (window.mobileCancelCallback) {
        window.mobileCancelCallback();
    }
    
    window.mobileConfirmCallback = null;
    window.mobileCancelCallback = null;
}

function confirmMobileAction() {
    if (window.mobileConfirmCallback) {
        window.mobileConfirmCallback();
    }
    closeMobileConfirmation();
}

// Notification System
// ==================== LOADING SPINNER SYSTEM ====================
let activeLoaders = new Set();

function showLoadingSpinner(message = 'Loading...', id = 'default') {
    // Remove any existing loader with same ID
    hideLoadingSpinner(id);
    
    const loader = document.createElement('div');
    loader.className = 'loading-spinner-container';
    loader.id = `loader-${id}`;
    loader.innerHTML = `
        <div class="loading-spinner">
            <div class="spinner"></div>
            <div class="loading-message">${message}</div>
        </div>
    `;
    
    loader.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background-color: rgba(0, 0, 0, 0.3);
        display: flex;
        justify-content: center;
        align-items: center;
        z-index: 99999;
        backdrop-filter: blur(2px);
    `;
    
    document.body.appendChild(loader);
    activeLoaders.add(id);
}

function hideLoadingSpinner(id = 'default') {
    const loader = document.getElementById(`loader-${id}`);
    if (loader && loader.parentNode) {
        loader.parentNode.removeChild(loader);
    }
    activeLoaders.delete(id);
}

function hideAllLoadingSpinners() {
    activeLoaders.forEach(id => hideLoadingSpinner(id));
    activeLoaders.clear();
}

// ==================== ENHANCED ERROR HANDLING ====================
function showError(message, error = null, retryCallback = null) {
    // Create error notification with retry option
    const notification = document.createElement('div');
    notification.className = 'notification notification-error';
    
    let errorDetails = '';
    if (error) {
        if (error.message) {
            errorDetails = `<div style="font-size: 0.85em; margin-top: 0.5rem; opacity: 0.9;">${error.message}</div>`;
        }
        
        // Provide specific guidance based on error type
        if (error.message && error.message.includes('Failed to fetch') || error.message.includes('NetworkError')) {
            errorDetails += '<div style="font-size: 0.85em; margin-top: 0.5rem; font-weight: 600;">Check your internet connection</div>';
        } else if (error.message && error.message.includes('401') || error.message.includes('403')) {
            errorDetails += '<div style="font-size: 0.85em; margin-top: 0.5rem; font-weight: 600;">Please log in again</div>';
        } else if (error.message && error.message.includes('500')) {
            errorDetails += '<div style="font-size: 0.85em; margin-top: 0.5rem; font-weight: 600;">Server error - please try again in a moment</div>';
        } else if (error.message && error.message.includes('QuotaExceededError')) {
            errorDetails += '<div style="font-size: 0.85em; margin-top: 0.5rem; font-weight: 600;">Storage full - clearing old data...</div>';
        }
    }
    
    notification.innerHTML = `
        <div style="display: flex; align-items: flex-start; gap: 0.75rem;">
            <div style="flex: 1;">
                <div style="font-weight: 600; margin-bottom: 0.25rem;">${message}</div>
                ${errorDetails}
            </div>
            ${retryCallback ? `
                <button class="retry-btn" style="
                    background: rgba(255,255,255,0.2);
                    border: 1px solid rgba(255,255,255,0.3);
                    color: white;
                    padding: 0.4rem 0.8rem;
                    border-radius: 4px;
                    cursor: pointer;
                    font-size: 0.85em;
                    font-weight: 600;
                    white-space: nowrap;
                ">Retry</button>
            ` : ''}
        </div>
    `;
    
    notification.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        padding: 1rem 1.5rem;
        border-radius: 8px;
        color: white;
        font-weight: 500;
        z-index: 10001;
        animation: slideIn 0.3s ease;
        max-width: 400px;
        background-color: #dc3545;
        box-shadow: 0 4px 12px rgba(0,0,0,0.15);
    `;
    
    document.body.appendChild(notification);
    
    // Add retry button click handler if callback provided
    if (retryCallback) {
        const retryBtn = notification.querySelector('.retry-btn');
        if (retryBtn) {
            retryBtn.addEventListener('click', () => {
                notification.style.animation = 'slideOut 0.3s ease';
                setTimeout(() => {
                    if (notification.parentNode) {
                        notification.parentNode.removeChild(notification);
                    }
                }, 300);
                retryCallback();
            });
        }
    }
    
    // Remove after 8 seconds (longer for errors with retry)
    const timeout = retryCallback ? 8000 : 5000;
    setTimeout(() => {
        notification.style.animation = 'slideOut 0.3s ease';
        setTimeout(() => {
            if (notification.parentNode) {
                notification.parentNode.removeChild(notification);
            }
        }, 300);
    }, timeout);
}

function showNotification(message, type = 'info') {
    // Create notification element
    const notification = document.createElement('div');
    notification.className = `notification notification-${type}`;
    notification.textContent = message;
    
    // Style the notification
    notification.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        padding: 1rem 1.5rem;
        border-radius: 8px;
        color: white;
        font-weight: 500;
        z-index: 10000;
        animation: slideIn 0.3s ease;
        max-width: 420px;
        line-height: 1.4;
        white-space: normal;
    `;
    
    // Set background color based on type
    const colors = {
        success: '#28a745',
        error: '#dc3545',
        info: '#17a2b8',
        warning: '#ffc107'
    };
    notification.style.backgroundColor = colors[type] || colors.info;
    if (type === 'warning') {
        notification.style.color = '#1a1a1a';
    }
    
    // Add to page
    document.body.appendChild(notification);
    
    // Keep warnings visible long enough to read
    setTimeout(() => {
        notification.style.animation = 'slideOut 0.3s ease';
        setTimeout(() => {
            if (notification.parentNode) {
                notification.parentNode.removeChild(notification);
            }
        }, 300);
    }, type === 'warning' ? 8000 : 3000);
}

// Add CSS for notifications and loading spinners
const style = document.createElement('style');
style.textContent = `
    @keyframes slideIn {
        from { transform: translateX(100%); opacity: 0; }
        to { transform: translateX(0); opacity: 1; }
    }
    
    @keyframes slideOut {
        from { transform: translateX(0); opacity: 1; }
        to { transform: translateX(100%); opacity: 0; }
    }
    
    @keyframes spin {
        0% { transform: rotate(0deg); }
        100% { transform: rotate(360deg); }
    }
    
    .loading-spinner {
        background: white;
        padding: 2rem 3rem;
        border-radius: 12px;
        box-shadow: 0 8px 24px rgba(0,0,0,0.2);
        text-align: center;
        min-width: 200px;
    }
    
    .spinner {
        width: 40px;
        height: 40px;
        border: 4px solid #f3f3f3;
        border-top: 4px solid #2C5F7C;
        border-radius: 50%;
        animation: spin 1s linear infinite;
        margin: 0 auto 1rem;
    }
    
    .loading-message {
        color: #333;
        font-weight: 500;
        font-size: 1rem;
    }
    
    .retry-btn:hover {
        background: rgba(255,255,255,0.3) !important;
    }
`;
document.head.appendChild(style);

let cameraStream = null;
let capturedPhotoBlob = null;
let currentCameraContext = null;

function openCameraForInventory() {
    currentCameraContext = 'inventory';
    openCamera();
}

function openCameraForProject() {
    currentCameraContext = 'project';
    openCamera();
}

function openCameraForNewProject() {
    currentCameraContext = 'newProject';
    openCamera();
}

function openCamera() {
    document.getElementById('cameraModal').style.display = 'block';
    document.getElementById('cameraError').style.display = 'none';
    
    // Reset camera state
    document.getElementById('captureBtn').style.display = 'inline-block';
    document.getElementById('retakeBtn').style.display = 'none';
    document.getElementById('usePhotoBtn').style.display = 'none';
    
    // Check if device supports camera
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        document.getElementById('cameraError').style.display = 'block';
        document.getElementById('cameraVideo').style.display = 'none';
        return;
    }
    
    // Mobile-optimized camera constraints
    const constraints = {
        video: {
            facingMode: 'environment', // Use back camera on mobile
            width: { ideal: 1920, max: 1920 },
            height: { ideal: 1080, max: 1080 },
            frameRate: { ideal: 30, max: 60 }
        }
    };
    
    // Try to get camera access
    navigator.mediaDevices.getUserMedia(constraints)
    .then(stream => {
        cameraStream = stream;
        const video = document.getElementById('cameraVideo');
        video.srcObject = stream;
        video.style.display = 'block';
        document.getElementById('cameraCanvas').style.display = 'none';
        
        // Add loading indicator removal
        video.onloadedmetadata = () => {
            console.log('Camera ready');
        };
        
        // Handle orientation changes on mobile
        if (window.screen && window.screen.orientation) {
            window.screen.orientation.addEventListener('change', handleOrientationChange);
        }
    })
    .catch(error => {
        console.error('Camera access denied:', error);
        let errorMessage = 'Camera not available. Please use file upload instead.';
        
        if (error.name === 'NotAllowedError') {
            errorMessage = 'Camera permission denied. Please allow camera access and try again.';
        } else if (error.name === 'NotFoundError') {
            errorMessage = 'No camera found on this device.';
        } else if (error.name === 'NotReadableError') {
            errorMessage = 'Camera is already in use by another application.';
        }
        
        document.getElementById('cameraError').innerHTML = 
            `<i class="fas fa-exclamation-triangle"></i> ${errorMessage}`;
        document.getElementById('cameraError').style.display = 'block';
        document.getElementById('cameraVideo').style.display = 'none';
    });
}

function handleOrientationChange() {
    // Handle orientation changes for better mobile experience
    setTimeout(() => {
        const video = document.getElementById('cameraVideo');
        if (video && video.srcObject) {
            // Force video to recalculate dimensions
            video.style.height = 'auto';
        }
    }, 100);
}

function capturePhoto() {
    const video = document.getElementById('cameraVideo');
    const canvas = document.getElementById('cameraCanvas');
    const ctx = canvas.getContext('2d');
    
    // Set canvas dimensions to match video
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    
    // Draw video frame to canvas
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    
    // Convert canvas to blob
    canvas.toBlob(blob => {
        capturedPhotoBlob = blob;
        
        // Show captured image and controls
        video.style.display = 'none';
        canvas.style.display = 'block';
        document.getElementById('captureBtn').style.display = 'none';
        document.getElementById('retakeBtn').style.display = 'inline-block';
        document.getElementById('usePhotoBtn').style.display = 'inline-block';
        
        // Stop camera stream
        if (cameraStream) {
            cameraStream.getTracks().forEach(track => track.stop());
            cameraStream = null;
        }
    }, 'image/jpeg', 0.8);
}

function retakePhoto() {
    // Reset to camera view
    document.getElementById('cameraVideo').style.display = 'block';
    document.getElementById('cameraCanvas').style.display = 'none';
    document.getElementById('captureBtn').style.display = 'inline-block';
    document.getElementById('retakeBtn').style.display = 'none';
    document.getElementById('usePhotoBtn').style.display = 'none';
    
    // Restart camera
    openCamera();
}

function useCapturedPhoto() {
    if (!capturedPhotoBlob) return;
    
    // Create a File object from the blob
    const file = new File([capturedPhotoBlob], 'captured-photo.jpg', { type: 'image/jpeg' });
    
    // Set the file input based on context
    let fileInput;
    switch (currentCameraContext) {
        case 'inventory':
            fileInput = document.getElementById('inventoryPhoto') || document.getElementById('itemPhoto');
            break;
        case 'project':
        case 'newProject':
            fileInput = document.getElementById('itemPhoto');
            break;
    }
    
    if (fileInput) {
        // Create a new FileList with the captured photo
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(file);
        fileInput.files = dataTransfer.files;
        
        // Trigger change event to update preview
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    }
    
    // Close camera modal
    closeCameraModal();
    
    showNotification('Photo captured successfully!', 'success');
}

function closeCameraModal() {
    // Stop camera stream
    if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
        cameraStream = null;
    }
    
    // Reset state
    capturedPhotoBlob = null;
    currentCameraContext = null;
    
    // Hide modal
    document.getElementById('cameraModal').style.display = 'none';
}

// ===== PHOTO MANAGEMENT =====

function viewPhoto(photoUrl, photoTitle = 'Photo') {
    document.getElementById('photoFullImage').src = photoUrl;
    document.getElementById('photoFullImage').alt = photoTitle;
    document.getElementById('photoViewModal').style.display = 'block';
}

// This function is now handled by the main deletePhoto function above

// Enhanced file input handling with preview
function setupPhotoPreviews() {
    // Add preview functionality to all photo inputs
    const photoInputs = ['itemPhoto', 'inventoryPhoto'];
    
    photoInputs.forEach(inputId => {
        const input = document.getElementById(inputId);
        if (input) {
            input.addEventListener('change', function(e) {
                const file = e.target.files[0];
                if (file) {
                    // Validate file type
                    if (!file.type.startsWith('image/')) {
                        showNotification('Please select a valid image file.', 'error');
                        e.target.value = ''; // Clear the input
                        return;
                    }
                    
                    // Validate file size (10MB max)
                    if (file.size > 10000000) {
                        showNotification('Image file too large. Maximum size is 10MB.', 'error');
                        e.target.value = ''; // Clear the input
                        return;
                    }
                    
                    const reader = new FileReader();
                    reader.onload = function(e) {
                        try {
                            if (e.target.result && e.target.result.length > 0) {
                                showPhotoPreview(inputId, e.target.result);
                            } else {
                                throw new Error('Empty image data');
                            }
                        } catch (error) {
                            console.error('Error processing image preview:', error);
                            showNotification('Error processing image preview.', 'error');
                        }
                    };
                    
                    reader.onerror = function(error) {
                        console.error('Error reading image file for preview:', error);
                        showNotification('Error reading image file.', 'error');
                    };
                    
                    reader.readAsDataURL(file);
                }
            });
        }
    });
}

function showPhotoPreview(inputId, imageUrl) {
    // Remove existing preview
    const existingPreview = document.querySelector(`#${inputId}_preview`);
    if (existingPreview) {
        existingPreview.remove();
    }
    
    // Create new preview
    const preview = document.createElement('div');
    preview.id = `${inputId}_preview`;
    preview.className = 'photo-preview';
    preview.innerHTML = `<img src="${imageUrl}" alt="Preview">`;
    
    // Insert after the input container
    const inputContainer = document.querySelector(`#${inputId}`)?.closest('.photo-input-container');
    if (inputContainer && inputContainer.parentNode) {
        const nextSibling = inputContainer.nextSibling;
        if (nextSibling && nextSibling.parentNode === inputContainer.parentNode) {
            inputContainer.parentNode.insertBefore(preview, nextSibling);
        } else {
            inputContainer.parentNode.appendChild(preview);
        }
    }
}

// Photo functionality and mobile features are now initialized in the main DOMContentLoaded listener

// ===== PWA & MOBILE FEATURES =====

function registerServiceWorker() {
    // Service worker removed to fix deployment issues
    // Also unregister any existing service workers to prevent caching
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistrations().then(function(registrations) {
            for(let registration of registrations) {
                console.log('🗑️ Unregistering service worker:', registration.scope);
                registration.unregister();
            }
        });
    }
}

const MOBILE_MORE_TABS = new Set(['inventory', 'customers', 'reports', 'data']);

function closeMobileMoreSheet() {
    const sheet = document.getElementById('mobileMoreSheet');
    const backdrop = document.getElementById('mobileMoreBackdrop');
    if (sheet) {
        sheet.hidden = true;
        sheet.classList.remove('open');
    }
    if (backdrop) backdrop.hidden = true;
}

function openMobileMoreSheet() {
    const sheet = document.getElementById('mobileMoreSheet');
    const backdrop = document.getElementById('mobileMoreBackdrop');
    if (!sheet || !backdrop) return;
    sheet.hidden = false;
    backdrop.hidden = false;
    requestAnimationFrame(() => sheet.classList.add('open'));
}

function syncMobileNavActive(tabName) {
    document.querySelectorAll('.mobile-tab-btn').forEach(btn => {
        const tab = btn.getAttribute('data-tab');
        if (tab === 'more') {
            btn.classList.toggle('active', MOBILE_MORE_TABS.has(tabName));
            btn.setAttribute('aria-expanded', MOBILE_MORE_TABS.has(tabName) ? 'true' : 'false');
        } else {
            btn.classList.toggle('active', tab === tabName);
        }
    });
    document.querySelectorAll('.mobile-more-item').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-tab') === tabName);
    });
}

function setupMobileBottomNav() {
    document.querySelectorAll('.mobile-tab-btn[data-tab]').forEach(btn => {
        const tab = btn.getAttribute('data-tab');
        if (tab === 'more') return;
        btn.addEventListener('click', () => {
            closeMobileMoreSheet();
            switchTab(tab);
        });
    });
    const moreBtn = document.getElementById('mobileNavMore');
    if (moreBtn) {
        moreBtn.addEventListener('click', () => {
            const sheet = document.getElementById('mobileMoreSheet');
            if (sheet && !sheet.hidden) {
                closeMobileMoreSheet();
            } else {
                openMobileMoreSheet();
            }
        });
    }
    document.getElementById('mobileMoreClose')?.addEventListener('click', closeMobileMoreSheet);
    document.getElementById('mobileMoreBackdrop')?.addEventListener('click', closeMobileMoreSheet);
    document.querySelectorAll('.mobile-more-item[data-tab]').forEach(btn => {
        btn.addEventListener('click', () => {
            const tab = btn.getAttribute('data-tab');
            if (tab) switchTab(tab);
            closeMobileMoreSheet();
        });
    });
    const active = document.querySelector('.nav-btn.active')?.getAttribute('data-tab');
    if (active) syncMobileNavActive(active);
}

function setupMobileFeatures() {
    setupMobileBottomNav();
    const setMobileVh = () => {
        const vh = window.innerHeight * 0.01;
        document.documentElement.style.setProperty('--vh', `${vh}px`);
    };
    setMobileVh();
    window.addEventListener('resize', setMobileVh);
    window.addEventListener('orientationchange', setMobileVh);

    // Improve mobile scrolling behavior
    document.addEventListener('touchstart', function(e) {
        // Allow scrolling to continue naturally
    }, { passive: true });
    
    document.addEventListener('touchmove', function(e) {
        // Allow scrolling to continue naturally
    }, { passive: true });
    
    // Enhanced mobile scroll handling for cards containers
    function enhanceMobileScroll() {
        const mobileContainers = document.querySelectorAll('.mobile-cards-container');
        mobileContainers.forEach(container => {
            // Ensure smooth scrolling
            container.style.scrollBehavior = 'smooth';
            container.style.webkitOverflowScrolling = 'touch';
            
            // Add momentum scrolling for iOS
            if (navigator.userAgent.match(/iPhone|iPad|iPod/i)) {
                container.style.webkitOverflowScrolling = 'touch';
            }
        });
    }
    
    // Apply mobile scroll enhancements when DOM is ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', enhanceMobileScroll);
    } else {
        enhanceMobileScroll();
    }
    
    // Re-apply on tab changes
    document.addEventListener('click', function(e) {
        if (e.target.classList.contains('nav-btn')) {
            setTimeout(enhanceMobileScroll, 100);
        }
    });
    
    
    // Handle viewport height on mobile browsers
    function setViewportHeight() {
        const vh = window.innerHeight * 0.01;
        document.documentElement.style.setProperty('--vh', `${vh}px`);
    }
    
    setViewportHeight();
    window.addEventListener('resize', setViewportHeight);
    window.addEventListener('orientationchange', setViewportHeight);
    
    // Add install prompt for PWA
    let deferredPrompt;
    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredPrompt = e;
        // Install banner disabled - users are already using the app
        // showInstallPrompt();
    });
    
    // Handle app installed
    window.addEventListener('appinstalled', () => {
        showNotification('App installed successfully!', 'success');
        deferredPrompt = null;
    });
    
    // Detect if running as PWA
    if (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true) {
        document.body.classList.add('pwa-mode');
        console.log('Running as PWA');
    }
}

function showInstallPrompt() {
    // Only show install banner on mobile devices (screen width <= 768px)
    if (!isMobile()) {
        // Remove any existing install banner if we're on desktop
        const existingBanner = document.querySelector('.install-banner');
        if (existingBanner) {
            existingBanner.remove();
        }
        return;
    }
    
    // Create install banner for mobile only
    const installBanner = document.createElement('div');
    installBanner.className = 'install-banner';
    installBanner.innerHTML = `
        <div class="install-banner-content">
            <i class="fas fa-mobile-alt"></i>
            <span>Install StitchCraft for easy access</span>
            <button class="btn btn-primary btn-sm" onclick="installPWA()">Install</button>
            <button class="btn btn-secondary btn-sm" onclick="dismissInstallBanner()">×</button>
        </div>
    `;
    document.body.appendChild(installBanner);
}

function installPWA() {
    if (deferredPrompt) {
        deferredPrompt.prompt();
        deferredPrompt.userChoice.then((choiceResult) => {
            if (choiceResult.outcome === 'accepted') {
                console.log('User accepted the install prompt');
            }
            deferredPrompt = null;
        });
    }
    dismissInstallBanner();
}

function dismissInstallBanner() {
    const banner = document.querySelector('.install-banner');
    if (banner) {
        banner.remove();
    }
}

/** Must match styles.css breakpoint where desktop tables hide and mobile cards show. */
const MOBILE_LAYOUT_MEDIA = '(max-width: 768px)';
let mobileLayoutMql = null;

function getMobileLayoutMediaQuery() {
    if (!mobileLayoutMql && typeof window !== 'undefined' && window.matchMedia) {
        mobileLayoutMql = window.matchMedia(MOBILE_LAYOUT_MEDIA);
    }
    return mobileLayoutMql;
}

function isMobileLayout() {
    const mql = getMobileLayoutMediaQuery();
    if (mql) return mql.matches;
    return typeof window !== 'undefined' && window.innerWidth <= 768;
}

function isMobile() {
    return isMobileLayout();
}

function getDeviceType() {
    const width = window.innerWidth;
    if (width <= 768) return 'mobile';
    if (width <= 1024) return 'tablet';
    return 'desktop';
}

// Enhanced photo capture with mobile gestures
function setupMobilePhotoGestures() {
    const cameraModal = document.getElementById('cameraModal');
    if (cameraModal) {
        // Add swipe gestures for camera controls
        let startX = 0;
        let startY = 0;
        
        cameraModal.addEventListener('touchstart', (e) => {
            startX = e.touches[0].clientX;
            startY = e.touches[0].clientY;
        }, { passive: true });
        
        cameraModal.addEventListener('touchend', (e) => {
            const endX = e.changedTouches[0].clientX;
            const endY = e.changedTouches[0].clientY;
            const diffX = startX - endX;
            const diffY = startY - endY;
            
            // Swipe up to capture
            if (Math.abs(diffY) > Math.abs(diffX) && diffY > 50) {
                capturePhoto();
            }
            // Swipe down to close
            else if (Math.abs(diffY) > Math.abs(diffX) && diffY < -50) {
                closeCameraModal();
            }
        }, { passive: true });
    }
}

// ===== ENHANCED DATA STRUCTURES =====

// ===== PHOTO PROCESSING =====

async function processPhoto(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = function(e) {
            const photoData = {
                dataUrl: e.target.result,
                fileName: file.name,
                fileSize: file.size,
                fileType: file.type,
                timestamp: new Date().toISOString()
            };
            resolve(photoData);
        };
        reader.onerror = function(error) {
            reject(error);
        };
        reader.readAsDataURL(file);
    });
}

// ===== OCR PHOTO ANALYSIS SYSTEM =====

// OCR Analysis Functions
function analyzePhotoForInventory() {
    const fileInput = document.getElementById('inventoryPhoto') || document.getElementById('itemPhoto');
    const file = fileInput && fileInput.files[0];
    
    if (!file) {
        showNotification('Please select a photo first', 'error');
        return;
    }
    
    analyzePhotoWithOCR(file, 'inventory');
}

function analyzePhotoForProject() {
    const fileInput = document.getElementById('itemPhoto');
    const file = fileInput && fileInput.files[0];
    
    if (!file) {
        showNotification('Please select a photo first', 'error');
        return;
    }
    
    analyzePhotoWithOCR(file, 'project');
}

// Main OCR Analysis Function
async function analyzePhotoWithOCR(imageFile, context) {
    const analyzeBtn = document.getElementById(`analyze${context && context.length > 0 ? context.charAt(0).toUpperCase() + context.slice(1) : 'Default'}Btn`);
    
    try {
        // Show loading state
        analyzeBtn.disabled = true;
        analyzeBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Analyzing...';
        showNotification('Analyzing photo... This may take a few seconds.', 'info');
        
        // Mobile-optimized OCR with timeout
        const ocrPromise = Tesseract.recognize(imageFile, 'eng', {
            logger: m => {
                if (m.status === 'recognizing text') {
                    console.log(`OCR Progress: ${Math.round(m.progress * 100)}%`);
                }
            }
        });
        
        // Add timeout for mobile devices (30 seconds max)
        const timeoutPromise = new Promise((_, reject) => {
            setTimeout(() => reject(new Error('OCR timeout - photo processing took too long')), 30000);
        });
        
        const result = await Promise.race([ocrPromise, timeoutPromise]);
        
        const extractedText = result.data.text;
        const confidence = result.data.confidence;
        
        console.log('OCR Result:', {
            text: extractedText,
            confidence: confidence,
            context: context
        });
        
                    // Show extracted text to user for debugging
                    if (extractedText.trim()) {
                        showNotification(`Extracted text: "${extractedText.substring(0, 200)}${extractedText.length > 200 ? '...' : ''}"`, 'info');
                        console.log('Full OCR extracted text:', extractedText);
                    }
        
        // Extract and populate fields based on context
        const extractedData = extractFieldsFromText(extractedText, context);
        populateFormFields(extractedData, context, confidence);
        
        // Show success message with confidence
        const confidenceText = confidence > 70 ? 'high' : confidence > 40 ? 'medium' : 'low';
        showNotification(`Photo analyzed successfully! Confidence: ${confidenceText} (${Math.round(confidence)}%)`, 'success');
        
    } catch (error) {
        console.error('OCR Error:', error);
        
        // Provide specific error messages for mobile
        if (error.message.includes('timeout')) {
            showNotification('Photo analysis timed out. Try a smaller image or better lighting.', 'warning');
        } else if (error.message.includes('memory') || error.message.includes('out of memory')) {
            showNotification('Image too large for analysis. Try a smaller photo.', 'warning');
        } else {
            showNotification('Failed to analyze photo. Please try again or enter details manually.', 'error');
        }
    } finally {
        // Reset button state
        analyzeBtn.disabled = false;
        analyzeBtn.innerHTML = '<i class="fas fa-search"></i> Analyze Photo';
    }
}

// Extract structured data from OCR text
function extractFieldsFromText(text, context) {
    const extractedData = {
        name: '',
        description: '',
        price: '',
        quantity: '',
        category: '',
        customer: '',
        location: '',
        status: '',
        notes: '',
    };
    
                // Clean and normalize text more aggressively
                let cleanText = text
                    .replace(/\s+/g, ' ') // Normalize whitespace
                    .replace(/[^\w\s\-\.\,\:\$\d]/g, ' ') // Remove special chars but keep basic punctuation
                    .replace(/\s+/g, ' ') // Normalize again
                    .trim();
                
                // Also try to clean up common OCR errors
                cleanText = cleanText
                    .replace(/0/g, 'O') // Replace 0 with O in words
                    .replace(/1/g, 'l') // Replace 1 with l in words
                    .replace(/5/g, 'S') // Replace 5 with S in words
                    .replace(/8/g, 'B') // Replace 8 with B in words
                    .replace(/\b(\w*[0-9]\w*)\b/g, '') // Remove words with numbers
                    .replace(/\s+/g, ' ')
                    .trim();
                
                const lines = cleanText.split('\n').map(line => line.trim()).filter(line => line.length > 0);
    
                console.log('Processing text lines:', lines);
                console.log('Cleaned text:', cleanText);
    
    // Define extraction patterns
    const patterns = {
        // Price patterns
        price: [
            /\$(\d+\.?\d*)/g,
            /price[:\s]*\$?(\d+\.?\d*)/gi,
            /cost[:\s]*\$?(\d+\.?\d*)/gi,
            /(\d+\.?\d*)\s*dollars?/gi
        ],
        
        // Quantity patterns
        quantity: [
            /(\d+)\s*(?:pcs|pieces|qty|quantity|count)/gi,
            /quantity[:\s]*(\d+)/gi,
            /qty[:\s]*(\d+)/gi,
            /count[:\s]*(\d+)/gi
        ],
        
                    // Supplier patterns (enhanced for craft supplies)
                    supplier: [
                        /supplier[:\s]*([^\n]+)/gi,
                        /vendor[:\s]*([^\n]+)/gi,
                        /from[:\s]*([^\n]+)/gi,
                        /(selleronlinecraft|seller.*online.*craft|craftsonline|joann|michaels|hobby lobby|embroidery|dmc|brother|janome|simplified)/gi,
                        /(amazon|etsy|ebay|aliexpress)/gi
                    ],
        
        // Size patterns
        size: [
            /size[:\s]*([^\s\n]+)/gi,
            /(xs|small|medium|large|xl|xxl|xxxl)/gi,
            /(\d+[x\s]*\d+)/g // Dimensions like "12x8"
        ],
        
        // Color patterns
        color: [
            /color[:\s]*([^\s\n]+)/gi,
            /(red|blue|green|black|white|pink|purple|yellow|orange|brown|gray|grey|navy|maroon)/gi
        ],
        
        // Customer patterns
        customer: [
            /customer[:\s]*([^\n]+)/gi,
            /for[:\s]*([^\n]+)/gi,
            /client[:\s]*([^\n]+)/gi,
            /order[:\s]*for[:\s]*([^\n]+)/gi
        ],
        
                    // Status patterns
                    status: [
                        /status[:\s]*([^\s\n]+)/gi,
                        /(pending|in progress|completed|delivered|ready|urgent)/gi
                    ],

                    // Difficulty/Level patterns
                    difficulty: [
                        /difficulty[:\s]*([^\s\n]+)/gi,
                        /level[:\s]*([^\s\n]+)/gi,
                        /(beginner|easy|medium|hard|advanced|expert)/gi
                    ],
        
                    // Description/Name patterns (enhanced for craft products)
                    description: [
                        /description[:\s]*([^\n]+)/gi,
                        /item[:\s]*([^\n]+)/gi,
                        /product[:\s]*([^\n]+)/gi,
                        /name[:\s]*([^\n]+)/gi,
                        /(black.*widow.*spider|black widow spider|spider|stag beetle|dragonfly|butterfly|flower|tree|bird|animal|nature|pattern|design)/gi,
                        /(bead.*embroidery.*kit|bead embroidery kit|embroidery.*kit|embroidery kit)/gi,
                        /(embroidered|custom|handmade|vintage|classic|modern)/gi,
                        /([A-Z][a-z]+\s+[A-Z][a-z]+)/g // Title Case patterns like "Black Widow Spider"
                    ],
        
        // Category patterns
        category: [
            /category[:\s]*([^\s\n]+)/gi,
            /type[:\s]*([^\s\n]+)/gi,
            /(shirt|hat|towel|bag|jacket|hoodie|apron|embroidery|custom)/gi
        ],
        
        // Web link patterns
        webLink: [
            /(https?:\/\/[^\s\n]+)/gi,
            /(www\.[^\s\n]+)/gi
        ]
    };
    
    // Extract data using patterns
    Object.keys(patterns).forEach(field => {
        patterns[field].forEach(pattern => {
            const matches = cleanText.match(pattern);
            if (matches && matches.length > 0) {
                const value = matches[matches.length - 1]; // Take the last match
                if (value && !extractedData[field]) {
                    extractedData[field] = value.trim();
                }
            }
        });
    });
    
    // Enhanced logic for name/description detection
    if (!extractedData.name && !extractedData.description && lines.length > 0) {
        // Look for product names in various formats
        let productName = '';
        
        // Try to find a line that looks like a product name
        for (let line of lines) {
            // Skip lines that are just numbers, prices, or common non-product text
            if (line.match(/^\$?\d+\.?\d*$/) || 
                line.match(/^(price|cost|total|quantity|qty|count|size|color)/i) ||
                line.length < 3) {
                continue;
            }
            
            // Prefer lines with title case (like "Stag Beetle")
            if (line.match(/^[A-Z][a-z]+(\s+[A-Z][a-z]+)*$/)) {
                productName = line;
                break;
            }
            
                        // Look for craft/embroidery related terms
                        if (line.match(/(black widow spider|spider|beetle|dragonfly|butterfly|flower|tree|bird|animal|nature|pattern|design|embroidered|custom)/i)) {
                            productName = line;
                            break;
                        }
            
            // Use the first substantial line as fallback
            if (!productName && line.length > 3) {
                productName = line;
            }
        }
        
        if (productName) {
            extractedData.name = productName;
            extractedData.description = productName;
        }
    }
    
    // Smart category detection
    if (!extractedData.category) {
        const categoryKeywords = {
            'Apparel': ['shirt', 't-shirt', 'tshirt', 'hat', 'cap', 'jacket', 'hoodie'],
            'Accessories': ['bag', 'tote', 'backpack', 'apron'],
            'Home Goods': ['towel', 'blanket', 'pillow', 'curtain'],
            'Sports': ['jersey', 'uniform', 'team'],
            'Custom': ['custom', 'personalized', 'embroidered']
        };
        
        Object.keys(categoryKeywords).forEach(category => {
            if (!extractedData.category && categoryKeywords[category].some(keyword => 
                cleanText.toLowerCase().includes(keyword))) {
                extractedData.category = category;
            }
        });
    }
    
    // Smart status detection
    if (!extractedData.status) {
        const statusKeywords = {
            'pending': ['pending', 'new', 'order'],
            'in-progress': ['progress', 'working', 'production'],
            'completed': ['done', 'finished', 'complete', 'ready'],
            'delivered': ['delivered', 'shipped', 'sent']
        };
        
        Object.keys(statusKeywords).forEach(status => {
            if (!extractedData.status && statusKeywords[status].some(keyword => 
                cleanText.toLowerCase().includes(keyword))) {
                extractedData.status = status;
            }
        });
    }
    
                // Fallback: Try to find keywords even in messy OCR text
                if (!extractedData.name && !extractedData.description) {
                    const originalText = text.toLowerCase();
                    
                    // Look for spider-related terms even in messy text
                    if (originalText.includes('spider') || originalText.includes('widow')) {
                        extractedData.description = 'Black Widow Spider';
                        extractedData.name = 'Black Widow Spider';
                    }
                    
                    // Look for embroidery kit terms
                    if (originalText.includes('embroidery') && originalText.includes('kit')) {
                        if (!extractedData.description) {
                            extractedData.description = 'Embroidery Kit';
                        }
                        if (!extractedData.name) {
                            extractedData.name = 'Embroidery Kit';
                        }
                    }
                    
                    // Look for supplier terms
                    if (originalText.includes('seller') || originalText.includes('online') || originalText.includes('craft')) {
                        extractedData.supplier = 'SellerOnlineCraft';
                    }
                }

                console.log('Extracted data:', extractedData);
                return extractedData;
}

// Populate form fields with extracted data
function populateFormFields(data, context, confidence) {
    const fieldMappings = {
        inventory: {
            name: 'itemDescription',
            description: 'itemDescription', 
            price: 'itemPrice',
            quantity: 'itemQuantity',
            category: 'itemCategory',
            customer: 'itemCustomer',
            location: 'itemLocation',
            status: 'itemStatus',
            supplier: 'itemSupplier',
            difficulty: 'itemNotes', // Map difficulty to notes field
            notes: 'itemNotes'
        }
    };
    
    const mappings = fieldMappings[context];
    if (!mappings) return;
    
    let fieldsPopulated = 0;
    
    Object.keys(mappings).forEach(dataKey => {
        if (data[dataKey] && mappings[dataKey]) {
            const element = document.getElementById(mappings[dataKey]);
            if (element) {
                element.value = data[dataKey];
                fieldsPopulated++;
                
                // Add visual feedback for auto-populated fields
                element.style.backgroundColor = '#e8f5e8';
                element.style.borderColor = '#4CAF50';
                element.title = `Auto-populated from photo analysis (${Math.round(confidence)}% confidence)`;
                
                // Remove visual feedback after 3 seconds
                setTimeout(() => {
                    element.style.backgroundColor = '';
                    element.style.borderColor = '';
                    element.title = '';
                }, 3000);
            }
        }
    });
    
    // Show summary of populated fields
    if (fieldsPopulated > 0) {
        showNotification(`Auto-populated ${fieldsPopulated} field(s) from photo analysis`, 'info');
    } else {
        showNotification('No recognizable data found in photo. Please enter details manually.', 'warning');
    }
}

// Setup OCR functionality when DOM is loaded
function setupOCRFunctionality() {
    // OCR now works on all devices with improved error handling
    
    // Enable analyze buttons when photos are selected
    const photoInputs = [
        { input: 'itemPhoto', button: 'analyzeInventoryBtn' },
        { input: 'itemPhoto', button: 'analyzeProjectBtn' },
        { input: 'inventoryPhoto', button: 'analyzeInventoryBtn' }
    ];
    
    photoInputs.forEach(({ input, button }) => {
        const inputElement = document.getElementById(input);
        const buttonElement = document.getElementById(button);
        
        if (inputElement && buttonElement) {
            inputElement.addEventListener('change', function(e) {
                buttonElement.disabled = !e.target.files.length;
            });
        }
    });
    
    console.log('OCR functionality initialized');
}

// Initialize authentication and OCR when DOM is loaded
document.addEventListener('DOMContentLoaded', async function() {
    await checkAuthStatus();
    if (isAuthenticated) {
        await loadDataFromAPI();
    }

    const authForm = document.getElementById('authForm');
    if (authForm) authForm.addEventListener('submit', handleAuthSubmit);

    const closeAuthModal = document.getElementById('closeAuthModal');
    if (closeAuthModal) closeAuthModal.addEventListener('click', hideAuthModal);

    const cancelAuth = document.getElementById('cancelAuth');
    if (cancelAuth) cancelAuth.addEventListener('click', hideAuthModal);

    setTimeout(setupOCRFunctionality, 100);
});

// ===== CONSIGNMENT / COMPLETED FLOOR HELPERS =====

function isCompletedConsignmentItem(item) {
    if (!item || item.isGift || item.status === 'gift') return false;
    return item.status === 'completed' || item.status === 'sold' || item.status === 'discontinued';
}

function isFirstAvenueCustomer(customerRaw) {
    return String(customerRaw || '').toLowerCase().includes('first avenue');
}

function getInventoryFloorStartDate(item) {
    const raw = item?.dateCompleted || item?.dateAdded || item?.invoicedDate;
    if (!raw) return null;
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
}

function daysBetweenDates(start, end) {
    if (!start || !end) return null;
    const ms = end.getTime() - start.getTime();
    if (!Number.isFinite(ms)) return null;
    return Math.max(0, Math.floor(ms / (24 * 60 * 60 * 1000)));
}

function getDaysOnFloorForItem(item, index) {
    const start = getInventoryFloorStartDate(item);
    if (!start) return null;
    if (item.status === 'sold') {
        const sale = findSaleForInventoryItem(item, index);
        const soldRaw = sale?.dateSold || item.dateSold;
        if (!soldRaw) return null;
        const sold = new Date(soldRaw);
        return Number.isNaN(sold.getTime()) ? null : daysBetweenDates(start, sold);
    }
    return daysBetweenDates(start, new Date());
}

function medianOfNumbers(values) {
    if (!values.length) return null;
    const sorted = values.slice().sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function computeConsignmentTimingStats(options = {}) {
    const customer = options.customer || '';
    const year = options.year != null ? Number(options.year) : null;
    const month = options.month != null ? Number(options.month) : null;

    const onFloor = inventory.filter(item => {
        if (item.status !== 'completed' || item.isGift) return false;
        if (customer && item.customer !== customer) return false;
        return true;
    });

    const aging = { over30: 0, over60: 0, over90: 0 };
    onFloor.forEach((item, idx) => {
        const index = inventory.indexOf(item);
        const days = getDaysOnFloorForItem(item, index >= 0 ? index : idx);
        if (days == null) return;
        if (days > 30) aging.over30 += 1;
        if (days > 60) aging.over60 += 1;
        if (days > 90) aging.over90 += 1;
    });

    const periodSales = (sales || []).filter(sale => {
        if (!sale.dateSold) return false;
        const parts = getSaleDateParts(sale.dateSold);
        if (!parts) return false;
        if (year != null && parts.year !== year) return false;
        if (month != null && parts.month !== month) return false;
        if (customer && sale.customer !== customer) return false;
        return true;
    });

    const daysSamples = [];
    periodSales.forEach(sale => {
        const idx = sale.itemIndex != null ? sale.itemIndex : inventory.findIndex(i => i._id && sale.inventoryItemId === i._id);
        const item = idx >= 0 ? inventory[idx] : null;
        if (!item) return;
        const days = getDaysOnFloorForItem(item, idx);
        if (days != null) daysSamples.push(days);
    });

    const avgDays = daysSamples.length
        ? daysSamples.reduce((a, b) => a + b, 0) / daysSamples.length
        : null;
    const medianDays = medianOfNumbers(daysSamples);

    const soldInPeriod = periodSales.length;
    const onFloorAtPeriod = onFloor.length;
    const sellThroughPct = (soldInPeriod + onFloorAtPeriod) > 0
        ? (soldInPeriod / (soldInPeriod + onFloorAtPeriod)) * 100
        : null;

    return {
        aging,
        avgDays,
        medianDays,
        sellThroughPct,
        soldInPeriod,
        onFloorCount: onFloorAtPeriod,
        daysSampleCount: daysSamples.length
    };
}

function renderConsignmentTimingStatsBlock(stats, title) {
    const avg = stats.avgDays != null ? `${stats.avgDays.toFixed(1)} days` : '—';
    const med = stats.medianDays != null ? `${stats.medianDays.toFixed(1)} days` : '—';
    const st = stats.sellThroughPct != null ? `${stats.sellThroughPct.toFixed(0)}%` : '—';
    return `
        <div class="consignment-timing-stats">
            <h3>${SecurityManager.escapeHtml(title || 'Consignment timing')}</h3>
            <p class="form-help-tight">Days on floor = finished date → sale date (unsold items use today).</p>
            <div class="financial-stats">
                <div class="stat-card">
                    <div class="stat-number">${avg}</div>
                    <div class="stat-label">Avg days to sell (${stats.daysSampleCount})</div>
                </div>
                <div class="stat-card">
                    <div class="stat-number">${med}</div>
                    <div class="stat-label">Median days to sell</div>
                </div>
                <div class="stat-card">
                    <div class="stat-number">${st}</div>
                    <div class="stat-label">Sell-through (period)</div>
                </div>
                <div class="stat-card">
                    <div class="stat-number">${stats.aging.over60}</div>
                    <div class="stat-label">On floor &gt; 60 days now</div>
                </div>
            </div>
            <p class="form-help-tight">Aging on floor now: ${stats.aging.over30} over 30d · ${stats.aging.over60} over 60d · ${stats.aging.over90} over 90d · ${stats.onFloorCount} total unsold</p>
        </div>`;
}

function updateCompletedFloorSummary() {
    const el = document.getElementById('completedFloorSummary');
    if (!el) return;
    const customer = document.getElementById('completedCustomerFilter')?.value || '';
    let onFloor = inventory.filter(item => item.status === 'completed' && !item.isGift);
    if (customer) onFloor = onFloor.filter(i => i.customer === customer);
    const count = onFloor.length;
    const value = onFloor.reduce((s, i) => s + (parseFloat(i.price) || 0) * (i.quantity || 1), 0);
    const needsTags = onFloor.filter(i => !i.tagsPrintedAt).length;
    el.innerHTML = `
        <span class="floor-stat"><strong>${count}</strong> on the floor</span>
        <span class="floor-stat">List value <strong>$${value.toFixed(2)}</strong></span>
        <span class="floor-stat"><strong>${needsTags}</strong> need tags</span>`;
}

function updateConsignmentAgingStatCard() {
    const el = document.getElementById('consignmentAging60Count');
    if (!el) return;
    let count = 0;
    inventory.forEach((item, index) => {
        if (item.status !== 'completed' || item.isGift) return;
        const days = getDaysOnFloorForItem(item, index);
        if (days != null && days > 60) count += 1;
    });
    el.textContent = String(count);
}

function openCompletedAgingFilter() {
    switchTab('completed');
    const floor = document.getElementById('completedFloorStatusFilter');
    if (floor) floor.value = 'on_floor';
    const tags = document.getElementById('completedTagsFilter');
    if (tags) tags.value = '';
    filterCompletedItems();
}

function getCompletedItemStatusBadgeHtml(item) {
    if (item.status === 'sold') {
        return '<span class="completed-item-sold-badge">Sold</span>';
    }
    if (item.status === 'discontinued') {
        return '<span class="completed-item-discontinued-badge">Discontinued</span>';
    }
    return '<span class="completed-item-floor-badge">On floor</span>';
}

function getCompletedItemTagHintHtml(item) {
    if (item.status !== 'completed') return '';
    return item.tagsPrintedAt
        ? '<div class="completed-item-tag-hint">Tags printed</div>'
        : '<div class="completed-item-tag-hint">Needs tags</div>';
}

function getCompletedMarkSoldButtonHtml(item, actualIndex, isGiftProject) {
    if (isGiftProject || item.status === 'sold' || item.status === 'discontinued') return '';
    return `
                    <button class="btn btn-sm btn-success" onclick="markAsSold(${actualIndex})" title="Mark as Sold">
                        <i class="fas fa-dollar-sign"></i> Mark as Sold
                    </button>`;
}

function getCompletedShareButtonHtml(actualIndex) {
    return `<button type="button" class="btn btn-sm btn-outline" onclick="exportCompletedItemShare(${actualIndex})" title="Copy post text">
                        <i class="fas fa-share-alt"></i></button>`;
}

function selectAllFilteredCompleted() {
    const checkboxes = document.querySelectorAll('.completed-item-card-checkbox');
    checkboxes.forEach(cb => { cb.checked = true; });
    const selectAll = document.getElementById('selectAllCheckbox');
    if (selectAll) selectAll.checked = checkboxes.length > 0;
    updateInvoiceSelection();
}

function clearCompletedSelection() {
    const checkboxes = document.querySelectorAll('.completed-item-card-checkbox');
    checkboxes.forEach(cb => {
        cb.checked = false;
        const card = cb.closest('.completed-item-card');
        if (card) card.classList.remove('selected');
    });
    const selectAll = document.getElementById('selectAllCheckbox');
    if (selectAll) selectAll.checked = false;
    selectedCompletedItems.clear();
    const summaryDiv = document.getElementById('invoiceSummary');
    if (summaryDiv) summaryDiv.style.display = 'none';
    updateInvoiceSelection();
}

function openPriceTagsForSelection() {
  openPriceTagModal();
}

let pendingTagsPrintedStamp = false;

async function stampTagsPrintedAfterPrint() {
    if (!pendingTagsPrintedStamp) return;
    pendingTagsPrintedStamp = false;
    const checkboxes = document.querySelectorAll('.completed-item-card-checkbox:checked');
    const now = new Date().toISOString();
    let updated = 0;
    checkboxes.forEach(checkbox => {
        const actualIndex = parseInt(checkbox.dataset.actualIndex, 10);
        if (Number.isNaN(actualIndex) || actualIndex < 0 || actualIndex >= inventory.length) return;
        const item = inventory[actualIndex];
        if (item && item.status === 'completed' && !item.isGift) {
            inventory[actualIndex].tagsPrintedAt = now;
            updated += 1;
        }
    });
    if (updated > 0) {
        await saveData();
        loadCompletedItemsTable();
        showNotification(`Marked ${updated} item(s) as tags printed`, 'success');
    }
}

function appendCompletedPriceHistory(item, oldPrice, newPrice) {
    const oldN = parseFloat(oldPrice) || 0;
    const newN = parseFloat(newPrice) || 0;
    if (Math.abs(oldN - newN) < 0.001) return;
    if (item.status !== 'completed') return;
    if (!item.priceHistory) item.priceHistory = [];
    const line = `${getLocalISODate()}: $${oldN.toFixed(2)} → $${newN.toFixed(2)}`;
    item.priceHistory.push(line);
    const historyNote = `Price history: ${line}`;
    item.notes = item.notes ? `${item.notes}\n${historyNote}` : historyNote;
}

function completedPriceCalcIds(mode) {
    const prefix = mode === 'edit' ? 'editCompleted' : 'addCompleted';
    return {
        supply: `${prefix}CalcSupply`,
        hours: `${prefix}CalcHours`,
        rate: `${prefix}CalcRate`,
        v2v: `${prefix}CalcV2v`,
        suggested: `${prefix}CalcSuggested`,
        price: mode === 'edit' ? 'editCompletedItemPrice' : 'addCompletedItemPrice',
        commissionLabel: `${prefix}CalcCommissionLabel`
    };
}

function updateCompletedPriceCalculator(mode) {
    const ids = completedPriceCalcIds(mode);
    const supply = parseFloat(document.getElementById(ids.supply)?.value) || 0;
    const hours = parseFloat(document.getElementById(ids.hours)?.value) || 0;
    const rate = parseFloat(document.getElementById(ids.rate)?.value) || 0;
    const v2v = parseFloat(document.getElementById(ids.v2v)?.value) || 0;
    const labor = hours * rate;
    const base = supply + labor;
    const suggested = v2v > 0 ? base / (1 - v2v / 100) : base;
    const el = document.getElementById(ids.suggested);
    const commEl = document.getElementById(ids.commissionLabel);
    if (commEl) commEl.textContent = String(SHOP_VENDOR_AUTO_COMMISSION_PERCENT);
    if (!el) return;
    if (base <= 0) {
        el.textContent = 'Suggested tag price: —';
        return;
    }
    el.textContent = `Suggested tag price: $${suggested.toFixed(2)} (cost $${supply.toFixed(2)} + labor $${labor.toFixed(2)}${v2v > 0 ? `, +${v2v}% vendor buffer` : ''})`;
    el.dataset.suggestedPrice = String(suggested.toFixed(2));
}

function applyCompletedPriceCalculator(mode) {
    const ids = completedPriceCalcIds(mode);
    const el = document.getElementById(ids.suggested);
    const suggested = parseFloat(el?.dataset.suggestedPrice);
    if (!Number.isFinite(suggested) || suggested <= 0) {
        updateCompletedPriceCalculator(mode);
        const retry = parseFloat(el?.dataset.suggestedPrice);
        if (!Number.isFinite(retry)) {
            showNotification('Enter supply cost and/or labor first', 'warning');
            return;
        }
        setPriceFieldValue(ids.price, retry);
    } else {
        setPriceFieldValue(ids.price, suggested);
    }
    if (mode === 'edit') calculateCompletedItemTotal();
    else calculateAddCompletedItemTotal();
}

function readImageFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
    });
}

async function openQuickAddCompletedItem() {
    if (!await requireAuthentication('quick-add a completed item')) return;
    const form = document.getElementById('quickAddCompletedForm');
    if (form) form.reset();
    populateCustomerSelect('quickAddCustomer');
    const modal = document.getElementById('quickAddCompletedModal');
    if (modal) modal.style.display = 'block';
}

async function handleQuickAddCompletedItem(e) {
    e.preventDefault();
    const description = document.getElementById('quickAddDescription')?.value?.trim();
    if (!description) {
        showNotification('Description is required', 'error');
        return;
    }
    const price = parseFloat(document.getElementById('quickAddPrice')?.value) || 0;
    const customer = applyTenantCustomerDefault(document.getElementById('quickAddCustomer')?.value || '');
    const fileInput = document.getElementById('quickAddPhoto');
    const file = fileInput?.files?.[0];
    let photoData = null;
    if (file) {
        try {
            photoData = await readImageFileAsDataUrl(file);
        } catch (_) {
            showNotification('Could not read photo — item saved without it', 'warning');
        }
    }
    const now = new Date().toISOString();
    const newItem = {
        description,
        name: description,
        quantity: 1,
        price,
        totalValue: price,
        customer,
        status: 'completed',
        type: 'project',
        isGift: false,
        dateAdded: now,
        dateCompleted: now,
        createdAt: now
    };
    if (photoData) {
        newItem.photo = photoData;
        newItem.imageData = photoData;
    }
    inventory.push(newItem);
    await saveData();
    closeModal('quickAddCompletedModal');
    loadCompletedItemsTable();
    updateCustomerFilters();
    showNotification('Quick-added to the floor', 'success');
}

function exportCompletedItemShare(index) {
    const item = inventory[index];
    if (!item) return;
    const title = item.description || item.name || 'Embroidery item';
    const price = (parseFloat(item.price) || 0).toFixed(2);
    const shop = item.customer || 'our booth';
    const text = `${title} — $${price} — find us at ${shop}`;
    if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).then(() => showNotification('Post text copied', 'success'))
            .catch(() => showNotification(text, 'info'));
    } else {
        showNotification(text, 'info');
    }
}

async function openShopStatementImportModal() {
    if (!await requireAuthentication('import a shop statement')) return;
    const dateEl = document.getElementById('shopStatementSaleDate');
    if (dateEl && !dateEl.value) dateEl.value = getLocalISODate();
    const preview = document.getElementById('shopStatementPreview');
    if (preview) {
        preview.hidden = true;
        preview.innerHTML = '';
    }
    const modal = document.getElementById('shopStatementImportModal');
    if (modal) modal.style.display = 'block';
}

function normalizeStatementMatchText(value) {
    return String(value || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function matchInventoryForStatementLine(line) {
    const desc = normalizeStatementMatchText(line.description);
    const linePrice = parseFloat(line.price);
    const lineTotal = parseFloat(line.total);
    const amounts = [linePrice, lineTotal].filter(n => Number.isFinite(n));
    let best = null;
    let bestScore = 0;
    inventory.forEach((item, index) => {
        if (item.status !== 'completed' || item.isGift) return;
        const label = normalizeStatementMatchText(item.description || item.name);
        if (!label || !desc) return;
        let score = 0;
        if (label === desc) score += 1;
        else if (label.includes(desc) || desc.includes(label)) score += 0.65;
        else {
            const lt = label.split(' ').filter(t => t.length > 2);
            const dt = desc.split(' ').filter(t => t.length > 2);
            const overlap = dt.filter(t => lt.includes(t)).length;
            if (overlap >= 2) score += 0.5;
        }
        const listPrice = parseFloat(item.price) || 0;
        amounts.forEach(amt => {
            if (Math.abs(listPrice - amt) <= 0.02) score += 0.35;
            else if (Math.abs(listPrice * 0.5 - amt) <= 0.02) score += 0.3;
        });
        if (score > bestScore) {
            bestScore = score;
            best = { item, index, score };
        }
    });
    return bestScore >= 0.55 ? best : null;
}

let lastParsedStatementLines = [];

async function parseShopStatementPaste() {
    const paste = document.getElementById('shopStatementPaste')?.value?.trim();
    const dateSold = document.getElementById('shopStatementSaleDate')?.value || getLocalISODate();
    if (!paste) {
        showNotification('Paste statement text first', 'warning');
        return;
    }
    const looksLikeHtml = /<[a-z][\s\S]*>/i.test(paste);
    try {
        const res = await fetch('/api/shop-statement/parse', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
                html: looksLikeHtml ? paste : '',
                text: looksLikeHtml ? '' : paste,
                subject: 'Monthly shop sales',
                dateSold
            })
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.error || res.statusText);
        }
        const parsed = await res.json();
        lastParsedStatementLines = (parsed.items || []).map((line, i) => {
            const match = matchInventoryForStatementLine(line);
            return { ...line, rowId: i, match };
        });
        renderShopStatementPreview(dateSold, parsed);
    } catch (error) {
        showNotification(error.message || 'Parse failed', 'error');
    }
}

function renderShopStatementPreview(dateSold, parsed) {
    const preview = document.getElementById('shopStatementPreview');
    if (!preview) return;
    if (!lastParsedStatementLines.length) {
        preview.hidden = false;
        preview.innerHTML = '<p>No line items found. Try pasting the table from the email.</p>';
        return;
    }
    const rows = lastParsedStatementLines.map(line => {
        const matchLabel = line.match
            ? SecurityManager.escapeHtml(line.match.item.description || line.match.item.name || 'Match')
            : '<span class="text-muted">No match</span>';
        const checked = line.match ? 'checked' : '';
        return `<tr>
            <td><input type="checkbox" class="shop-statement-apply-row" data-row-id="${line.rowId}" ${checked}></td>
            <td>${SecurityManager.escapeHtml(line.description || '')}</td>
            <td>$${(parseFloat(line.price) || 0).toFixed(2)}</td>
            <td>${matchLabel}</td>
        </tr>`;
    }).join('');
    preview.hidden = false;
    preview.innerHTML = `
        <p><strong>${lastParsedStatementLines.length}</strong> lines · sale date ${SecurityManager.escapeHtml(dateSold)} · commission ${parsed.commissionPercent != null ? parsed.commissionPercent + '%' : 'default'}</p>
        <table>
            <thead><tr><th>Apply</th><th>Statement line</th><th>Amount</th><th>Match</th></tr></thead>
            <tbody>${rows}</tbody>
        </table>
        <div class="form-actions">
            <button type="button" class="btn btn-success" onclick="applyShopStatementMatches()">
                <i class="fas fa-check"></i> Apply selected as sold
            </button>
        </div>`;
}

async function applyShopStatementMatches() {
    const dateSold = document.getElementById('shopStatementSaleDate')?.value || getLocalISODate();
    const boxes = document.querySelectorAll('.shop-statement-apply-row:checked');
    if (!boxes.length) {
        showNotification('Select at least one line to apply', 'warning');
        return;
    }
    let applied = 0;
    for (const box of boxes) {
        const rowId = parseInt(box.dataset.rowId, 10);
        const line = lastParsedStatementLines[rowId];
        if (!line?.match) continue;
        const { index } = line.match;
        const register = parseFloat(line.total ?? line.price);
        const opts = Number.isFinite(register) ? { registerAmount: register } : {};
        inventory[index].status = 'sold';
        if (!inventory[index].dateCompleted) {
            inventory[index].dateCompleted = inventory[index].dateAdded || new Date().toISOString();
        }
        createOrUpdateSaleFromProject(index, dateSold, opts);
        applied += 1;
    }
    if (!applied) {
        showNotification('No matched rows selected', 'warning');
        return;
    }
    await saveData();
    refreshSalesViews();
    loadCompletedItemsTable();
    closeModal('shopStatementImportModal');
    showNotification(`Applied ${applied} sale(s) from statement`, 'success');
}

// ===== INVOICING TAB FUNCTIONS =====

// Track selected items for invoicing
let selectedCompletedItems = new Set();

// Filter completed items (debounced)
const debouncedLoadCompletedItems = PerformanceManager.debounce(() => {
    loadCompletedItemsTable();
}, 300);

function filterCompletedItems() {
    saveCurrentFilters('completed');
    debouncedLoadCompletedItems();
}

// Clear completed items filters
function clearCompletedFilters() {
    const searchElement = document.getElementById('completedSearchItems');
    const customerElement = document.getElementById('completedCustomerFilter');
    const dateElement = document.getElementById('completedDateFilter');
    const floorElement = document.getElementById('completedFloorStatusFilter');
    const tagsElement = document.getElementById('completedTagsFilter');
    
    if (searchElement) searchElement.value = '';
    if (customerElement) customerElement.value = '';
    if (dateElement) dateElement.value = '';
    if (floorElement) floorElement.value = 'on_floor';
    if (tagsElement) tagsElement.value = '';
    
    // Uncheck "Select All" checkbox
    const selectAllCheckbox = document.getElementById('selectAllCheckbox');
    if (selectAllCheckbox) {
        selectAllCheckbox.checked = false;
    }
    
    // Clear all individual item checkboxes
    const checkboxes = document.querySelectorAll('.completed-item-card-checkbox');
    checkboxes.forEach(checkbox => {
        checkbox.checked = false;
        const card = checkbox.closest('.completed-item-card');
        if (card) {
            card.classList.remove('selected');
        }
    });
    
    // Clear the selected items set and update summary
    if (typeof selectedCompletedItems !== 'undefined' && selectedCompletedItems) {
        selectedCompletedItems.clear();
    }
    
    // Update the invoice selection summary (this will also clear the visual summary)
    const summaryDiv = document.getElementById('invoiceSummary');
    if (summaryDiv) {
        summaryDiv.style.display = 'none';
    }
    
    loadCompletedItemsTable();
}

// Populate completed items customer filter
function populateCompletedCustomerFilter() {
    const customerSelect = document.getElementById('completedCustomerFilter');
    if (!customerSelect) return;
    
    // Get unique customers from completed items
    const completedCustomers = [...new Set(
        inventory
            .filter(item => isCompletedConsignmentItem(item) && item.customer)
            .map(item => item.customer)
    )].sort();
    
    // Clear existing options (except "All Customers")
    customerSelect.innerHTML = '<option value="">All Customers</option>';
    
    // Add customer options
    completedCustomers.forEach(customer => {
        const option = document.createElement('option');
        option.value = customer;
        option.textContent = customer;
        customerSelect.appendChild(option);
    });
    
    const savedCustomer = filterState.completed && filterState.completed.customer;
    if (savedCustomer && ![...customerSelect.options].some(o => o.value === savedCustomer)) {
        const option = document.createElement('option');
        option.value = savedCustomer;
        option.textContent = savedCustomer;
        customerSelect.appendChild(option);
    }
}

function getCompletedItemFilterDate(item) {
    const raw = item.dateCompleted || item.invoicedDate || item.dateAdded;
    if (!raw) return null;
    const parsed = new Date(raw);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function completedItemMatchesDateFilter(itemDate, dateFilter) {
    const now = new Date();
    switch (dateFilter) {
        case 'today':
            return itemDate.toDateString() === now.toDateString();
        case 'week': {
            const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
            return itemDate >= weekAgo;
        }
        case 'month': {
            const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
            return itemDate >= monthAgo;
        }
        case 'quarter': {
            const quarterAgo = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
            return itemDate >= quarterAgo;
        }
        case 'year': {
            const yearAgo = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
            return itemDate >= yearAgo;
        }
        default:
            return true;
    }
}

// Completed tab: shared filter logic (desktop grid + mobile cards)
function getFilteredCompletedProjects() {
    const floorStatus = document.getElementById('completedFloorStatusFilter')?.value || 'on_floor';
    const tagsFilter = document.getElementById('completedTagsFilter')?.value || '';

    const completedProjects = inventory.filter(item => {
        if (!isCompletedConsignmentItem(item)) return false;
        if (floorStatus === 'on_floor' && item.status !== 'completed') return false;
        if (floorStatus === 'sold' && item.status !== 'sold') return false;
        if (floorStatus === 'discontinued' && item.status !== 'discontinued') return false;
        if (tagsFilter === 'needs_tags' && (item.status !== 'completed' || item.tagsPrintedAt)) return false;
        if (tagsFilter === 'tagged' && !item.tagsPrintedAt) return false;
        
        const searchElement = document.getElementById('completedSearchItems');
        const searchTerm = searchElement?.value?.toLowerCase().trim() || '';
        if (searchTerm) {
            const haystack = [
                item.description,
                item.name,
                item.customer,
                item.notes
            ].filter(Boolean).join(' ').toLowerCase();
            if (!haystack.includes(searchTerm)) return false;
        }
        
        const customerFilter = document.getElementById('completedCustomerFilter')?.value || '';
        if (customerFilter && item.customer !== customerFilter) {
            return false;
        }
        
        const dateFilter = document.getElementById('completedDateFilter')?.value || '';
        if (dateFilter) {
            const itemDate = getCompletedItemFilterDate(item);
            if (!itemDate || !completedItemMatchesDateFilter(itemDate, dateFilter)) {
                return false;
            }
        }
        
        return true;
    });
    
    return completedProjects.map((item, filteredIndex) => {
        const actualIndex = inventory.findIndex(invItem =>
            invItem._id ? invItem._id === item._id : invItem === item
        );
        return { item, actualIndex, filteredIndex };
    });
}

function loadMobileCompletedCards(filteredRows) {
    const container = document.getElementById('mobileCompletedCards');
    if (!container) return;
    
    const rows = filteredRows ?? getFilteredCompletedProjects();
    container.innerHTML = '';
    
    const addButtonCard = document.createElement('div');
    addButtonCard.className = 'mobile-card mobile-add-card';
    addButtonCard.innerHTML = `
        <div class="mobile-card-content">
            <button class="btn btn-primary mobile-add-btn" onclick="addCompletedItem()">
                <i class="fas fa-plus"></i><span>Add Completed Item</span>
            </button>
        </div>`;
    container.appendChild(addButtonCard);
    
    if (rows.length === 0) {
        const emptyCard = document.createElement('div');
        emptyCard.className = 'mobile-card';
        emptyCard.innerHTML = `
            <div class="mobile-card-content">
                <div class="empty-state">
                    <i class="fas fa-check-circle"></i>
                    <h3>No Completed Items</h3>
                    <p>Mark some projects as completed to see them here.</p>
                </div>
            </div>`;
        container.appendChild(emptyCard);
        return;
    }
    
    rows.forEach(({ item, actualIndex, filteredIndex }) => {
        const itemId = item._id || `item-${filteredIndex}`;
        const invoicedDate = item.invoicedDate ? new Date(item.invoicedDate).toLocaleDateString() : 'Not invoiced';
        const totalPrice = ((item.quantity || 1) * (item.price || 0)).toFixed(2);
        const isGiftProject = item.type === 'project' && item.isGift;
        const giftBadgeHtml = isGiftProject
            ? '<span class="completed-item-card-gift" title="Gift — not for sale">Gift</span>'
            : '';
        const statusBadge = getCompletedItemStatusBadgeHtml(item);
        const tagHint = getCompletedItemTagHintHtml(item);
        const markSoldButtonHtml = getCompletedMarkSoldButtonHtml(item, actualIndex, isGiftProject);
        const shareBtn = getCompletedShareButtonHtml(actualIndex);
        
        const card = document.createElement('div');
        card.className = 'mobile-card completed-item-card';
        card.dataset.itemId = itemId;
        
        card.innerHTML = `
            <div class="mobile-card-content">
                <div class="completed-item-card-header" style="background: linear-gradient(135deg, #2C5F7C 0%, #4A90A4 100%); color: white; padding: 0.75rem 1rem; border-radius: 8px 8px 0 0; display: flex; justify-content: space-between; align-items: flex-start; gap: 0.5rem;">
                    <h3 class="completed-item-card-title" style="margin: 0; font-size: 1rem; flex: 1;">${SecurityManager.escapeHtml(item.description || item.name || 'Untitled')}${giftBadgeHtml}${statusBadge}</h3>
                    <input type="checkbox" class="completed-item-card-checkbox" data-item-id="${itemId}" data-actual-index="${actualIndex}" onchange="updateInvoiceSelection()" style="width: 20px; height: 20px; flex-shrink: 0;">
                </div>
                <div class="completed-item-card-body" style="padding: 1rem;">
                    <div class="completed-item-card-meta" style="display: flex; justify-content: space-between; margin-bottom: 0.75rem; font-size: 0.9rem; color: #555;">
                        <span class="completed-item-card-customer">${SecurityManager.escapeHtml(item.customer || 'No Customer')}</span>
                        <span class="completed-item-card-date">${invoicedDate}</span>
                    </div>
                    ${tagHint}
                    <div class="completed-item-card-details" style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.5rem; margin-bottom: 1rem;">
                        <div class="completed-item-card-detail">
                            <span class="completed-item-card-detail-label">Qty</span>
                            <span class="completed-item-card-detail-value">${item.quantity || 1}</span>
                        </div>
                        <div class="completed-item-card-detail">
                            <span class="completed-item-card-detail-label">Price</span>
                            <span class="completed-item-card-detail-value">$${(item.price || 0).toFixed(2)}</span>
                        </div>
                        <div class="completed-item-card-detail">
                            <span class="completed-item-card-detail-label">Total</span>
                            <span class="completed-item-card-detail-value">$${totalPrice}</span>
                        </div>
                    </div>
                    <div class="mobile-card-actions">
                        <button class="btn btn-outline btn-sm" onclick="editCompletedItem(${actualIndex})" title="Edit">
                            <i class="fas fa-edit"></i> Edit
                        </button>
                        <button class="btn btn-outline btn-sm" onclick="copyItem(${actualIndex})" title="Copy">
                            <i class="fas fa-copy"></i> Copy
                        </button>${shareBtn}${markSoldButtonHtml}
                    </div>
                </div>
            </div>`;
        
        container.appendChild(card);
    });
}

// Load completed projects into the invoicing tab
function loadCompletedItemsTable() {
    const filtered = getFilteredCompletedProjects();
    updateCompletedFloorSummary();
    updateConsignmentAgingStatCard();
    
    if (isMobile()) {
        const desktop = document.getElementById('completedItemsCards');
        if (desktop) desktop.innerHTML = '';
        loadMobileCompletedCards(filtered);
        updateInvoiceSelection();
        return;
    }
    
    const mob = document.getElementById('mobileCompletedCards');
    if (mob) mob.innerHTML = '';
    
    const container = document.getElementById('completedItemsCards');
    if (!container) return;
    
    container.innerHTML = '';
    
    if (filtered.length === 0) {
        container.innerHTML = `
            <div style="grid-column: 1 / -1; text-align: center; padding: 3rem; color: #666;">
                <i class="fas fa-check-circle" style="font-size: 3rem; margin-bottom: 1rem; opacity: 0.3;"></i>
                <h3>No Completed Items</h3>
                <p>Mark some projects as completed to see them here.</p>
            </div>
        `;
    } else {
        filtered.forEach(({ item, actualIndex, filteredIndex }) => {
            const card = document.createElement('div');
            card.className = 'completed-item-card';
            const itemId = item._id || `item-${filteredIndex}`;
            card.dataset.itemId = itemId;
            
            const invoicedDate = item.invoicedDate ? new Date(item.invoicedDate).toLocaleDateString() : 'Not invoiced';
            const totalPrice = ((item.quantity || 1) * (item.price || 0)).toFixed(2);
            const isGiftProject = item.type === 'project' && item.isGift;
            const giftBadgeHtml = isGiftProject
                ? '<span class="completed-item-card-gift" title="Gift — not for sale">Gift</span>'
                : '';
            const statusBadge = getCompletedItemStatusBadgeHtml(item);
            const tagHint = getCompletedItemTagHintHtml(item);
            const markSoldButtonHtml = getCompletedMarkSoldButtonHtml(item, actualIndex, isGiftProject);
            const shareBtn = getCompletedShareButtonHtml(actualIndex);
            
            card.innerHTML = `
            <div class="completed-item-card-header">
                <h3 class="completed-item-card-title">${SecurityManager.escapeHtml(item.description || item.name || 'Untitled')}${giftBadgeHtml}${statusBadge}</h3>
                <input type="checkbox" class="completed-item-card-checkbox" data-item-id="${itemId}" data-actual-index="${actualIndex}" onchange="updateInvoiceSelection()">
            </div>
            <div class="completed-item-card-body">
                <div class="completed-item-card-meta">
                    <span class="completed-item-card-customer">${SecurityManager.escapeHtml(item.customer || 'No Customer')}</span>
                    <span class="completed-item-card-date">${invoicedDate}</span>
                </div>
                ${tagHint}
                <div class="completed-item-card-details">
                    <div class="completed-item-card-detail">
                        <span class="completed-item-card-detail-label">Qty</span>
                        <span class="completed-item-card-detail-value">${item.quantity || 1}</span>
                    </div>
                    <div class="completed-item-card-detail">
                        <span class="completed-item-card-detail-label">Price</span>
                        <span class="completed-item-card-detail-value">$${(item.price || 0).toFixed(2)}</span>
                    </div>
                    <div class="completed-item-card-detail">
                        <span class="completed-item-card-detail-label">Total</span>
                        <span class="completed-item-card-detail-value">$${totalPrice}</span>
                    </div>
                </div>
                <div class="completed-item-card-actions">
                    <button class="btn btn-sm btn-outline" onclick="editCompletedItem(${actualIndex})" title="Edit">
                        <i class="fas fa-edit"></i> Edit
                    </button>
                    <button class="btn btn-sm btn-outline" onclick="copyItem(${actualIndex})" title="Copy">
                        <i class="fas fa-copy"></i> Copy
                    </button>${shareBtn}${markSoldButtonHtml}
                </div>
            </div>
        `;
            
            container.appendChild(card);
        });
    }
    
    updateInvoiceSelection();
}

// Edit a completed item
async function editCompletedItem(index) {
    ensureSalesBinDiscountUi();
    // Require authentication
    if (!await requireAuthentication('edit this completed item')) {
        return;
    }
    
    if (index < 0 || index >= inventory.length) {
        showNotification('Invalid item index', 'error');
        return;
    }
    
    const item = inventory[index];
    console.log('📝 Editing completed item:', item);
    
    // Set the index
    const indexField = document.getElementById('editCompletedItemIndex');
    if (indexField) {
        indexField.value = index;
    }
    
    // Populate the form with item data
    const setElementValue = (id, value) => {
        const element = document.getElementById(id);
        if (element) {
            element.value = value;
        }
    };
    
    // Set all the field values
    setElementValue('editCompletedItemDescription', item.description || item.name || '');
    setElementValue('editCompletedItemQuantity', item.quantity || 1);
    setPriceFieldValue('editCompletedItemPrice', item.price);
    setElementValue('editCompletedItemInvoicedDate', item.invoicedDate || '');
    setElementValue('editCompletedItemLocation', item.location || '');
    setElementValue('editCompletedItemNotes', item.notes || '');
    
    // Populate customer dropdown
    populateCustomerSelect('editCompletedItemCustomer');
    setElementValue('editCompletedItemCustomer', item.customer || '');
    
    const linkedSale = findSaleForInventoryItem(item, index);
    const statusEl = document.getElementById('editCompletedItemStatus');
    if (statusEl) {
        if (item.isGift || item.status === 'gift') {
            statusEl.value = 'gift';
        } else if (item.status === 'sold') {
            statusEl.value = 'sold';
        } else if (item.status === 'discontinued') {
            statusEl.value = 'discontinued';
        } else {
            statusEl.value = 'completed';
        }
    }
    setElementValue('editCompletedItemSaleDate', linkedSale?.dateSold || item.dateSold || getLocalISODate());

    const listedForSale = getProjectTotalPrice(item);
    const v2vActive = !!(item.v2vDiscountOnSale
        || (linkedSale && parseFloat(linkedSale.vendorDiscount) > 0));
    const customRegister = linkedSale && saleRegisterDiffersFromDefault(linkedSale, listedForSale)
        ? parseFloat(linkedSale.amountPaid ?? linkedSale.salePrice ?? linkedSale.netAmount)
        : null;
    const binActive = customRegister != null && !v2vActive;
    setEditCompletedItemV2vActive(v2vActive && !binActive);
    setEditCompletedItemBinUi(binActive, binActive ? customRegister : null);

    toggleEditCompletedItemSaleFields();
    calculateCompletedItemTotal();
    updateEditCompletedItemPricing();
    updateCompletedPriceCalculator('edit');
    
    // Show the modal
    const modal = document.getElementById('editCompletedItemModal');
    if (modal) {
        modal.style.display = 'block';
    }
}

// Calculate total for completed item modal
function calculateCompletedItemTotal() {
    const quantityElement = document.getElementById('editCompletedItemQuantity');
    const priceElement = document.getElementById('editCompletedItemPrice');
    const totalElement = document.getElementById('editCompletedItemTotal');
    
    if (quantityElement && priceElement && totalElement) {
        const quantity = parseFloat(quantityElement.value) || 0;
        const price = parseFloat(priceElement.value) || 0;
        const total = quantity * price;
        totalElement.value = total.toFixed(2);
    }
    updateEditCompletedItemPricing();
}

// Copy current completed item
function copyCurrentCompletedItem() {
    const indexField = document.getElementById('editCompletedItemIndex');
    if (indexField && indexField.value !== '') {
        const index = parseInt(indexField.value);
        copyItem(index);
        closeModal('editCompletedItemModal');
    }
}

// Manually add a completed item (for items made without a specific customer)
async function addCompletedItem() {
    // Require authentication
    if (!await requireAuthentication('add a completed item')) {
        return;
    }
    
    // Clear the form
    const form = document.getElementById('addCompletedItemForm');
    if (form) {
        form.reset();
    }
    
    // Set default values
    const quantityField = document.getElementById('addCompletedItemQuantity');
    if (quantityField) {
        quantityField.value = 1;
    }
    
    // Set today's date as invoiced date
    const invoicedDateField = document.getElementById('addCompletedItemInvoicedDate');
    if (invoicedDateField) {
        const today = new Date();
        invoicedDateField.value = today.toISOString().split('T')[0];
    }
    
    // Populate customer dropdown
    populateCustomerSelect('addCompletedItemCustomer');
    
    const addGift = document.getElementById('addCompletedItemIsGift');
    if (addGift) {
        addGift.checked = false;
    }
    
    enablePriceField('addCompletedItemPrice');
    updateCompletedPriceCalculator('add');
    
    // Show the modal
    const modal = document.getElementById('addCompletedItemModal');
    if (modal) {
        modal.style.display = 'block';
    }
    
    console.log('✅ Add completed item modal opened');
}

// Calculate total for add completed item modal
function calculateAddCompletedItemTotal() {
    const quantityElement = document.getElementById('addCompletedItemQuantity');
    const priceElement = document.getElementById('addCompletedItemPrice');
    const totalElement = document.getElementById('addCompletedItemTotal');
    
    if (quantityElement && priceElement && totalElement) {
        const quantity = parseFloat(quantityElement.value) || 0;
        const price = parseFloat(priceElement.value) || 0;
        const total = quantity * price;
        totalElement.value = total.toFixed(2);
    }
}

// Toggle select all checkboxes
function toggleSelectAll(checkbox) {
    const checkboxes = document.querySelectorAll('.completed-item-card-checkbox');
    checkboxes.forEach(cb => {
        cb.checked = checkbox.checked;
        const itemId = cb.dataset.itemId;
        if (checkbox.checked) {
            selectedCompletedItems.add(itemId);
        } else {
            selectedCompletedItems.delete(itemId);
        }
    });
    updateInvoiceSelection();
}

// Update vendor name in price tag modal based on selected items
async function updateVendorFromSelectedItems() {
    const vendorNameInput = document.getElementById('priceTagVendorName');
    if (!vendorNameInput) return; // Price tag modal not open
    
    const selectedItems = getSelectedCompletedItems();
    
    if (selectedItems.length === 0) {
        // No items selected - clear vendor name and logo
        vendorNameInput.value = '';
        const vendorLogoInput = document.getElementById('priceTagVendorLogo');
        if (vendorLogoInput) {
            vendorLogoInput.value = '';
            vendorLogoInput.placeholder = 'Auto-loaded from /public/logos/vendors/';
        }
        return;
    }
    
    // Get unique customer names from selected items
    const customers = [...new Set(selectedItems.map(item => item.customer).filter(c => c && c !== 'No Customer'))];
    
    if (customers.length === 1) {
        // All items have the same customer - use it as vendor name
        const vendorName = customers[0];
        vendorNameInput.value = vendorName;
        // Check if logo exists before loading
        await checkAndLoadVendorLogo(vendorName);
    } else if (customers.length > 1) {
        // Multiple different customers - show info and let user know we'll handle each vendor separately
        vendorNameInput.value = '';
        vendorNameInput.placeholder = `${customers.length} vendors selected - will use correct logo for each`;
        const vendorLogoInput = document.getElementById('priceTagVendorLogo');
        if (vendorLogoInput) {
            vendorLogoInput.value = '';
            vendorLogoInput.placeholder = 'Will auto-detect logo for each vendor';
        }
        console.log(`ℹ️ Multiple vendors detected: ${customers.join(', ')} - will use vendor-specific logos`);
    } else {
        // No valid customers - clear vendor name
        vendorNameInput.value = '';
        const vendorLogoInput = document.getElementById('priceTagVendorLogo');
        if (vendorLogoInput) {
            vendorLogoInput.value = '';
            vendorLogoInput.placeholder = 'Auto-loaded from /public/logos/vendors/';
        }
    }
}

// Update invoice selection summary
function updateInvoiceSelection() {
    selectedCompletedItems.clear();
    const checkboxes = document.querySelectorAll('.completed-item-card-checkbox:checked');
    let total = 0;
    
    checkboxes.forEach(checkbox => {
        const itemId = checkbox.dataset.itemId;
        selectedCompletedItems.add(itemId);
        
        // Find the item and add to total - look for total price in card
        const card = checkbox.closest('.completed-item-card');
        if (card) {
            const totalElements = card.querySelectorAll('.completed-item-card-detail-value');
            // The third detail should be the total price
            if (totalElements.length >= 3) {
                const totalText = totalElements[2].textContent;
                const itemTotal = parseFloat(totalText.replace('$', ''));
                if (!isNaN(itemTotal)) {
                    total += itemTotal;
                }
            }
        }
        
        // Update card visual state
        if (card) {
            if (checkbox.checked) {
                card.classList.add('selected');
            } else {
                card.classList.remove('selected');
            }
        }
    });
    
    // Update summary
    const summaryDiv = document.getElementById('invoiceSummary');
    const countSpan = document.getElementById('selectedCount');
    const totalSpan = document.getElementById('selectedTotal');
    
    if (summaryDiv && countSpan && totalSpan) {
        if (selectedCompletedItems.size > 0) {
            summaryDiv.style.display = 'block';
            countSpan.textContent = selectedCompletedItems.size;
            totalSpan.textContent = total.toFixed(2);
        } else {
            summaryDiv.style.display = 'none';
        }
    }
    
    // Update vendor name in price tag modal if it's open
    updateVendorFromSelectedItems();
}

// Select all completed items
function selectAllCompleted() {
    const selectAllCheckbox = document.getElementById('selectAllCheckbox');
    if (selectAllCheckbox) {
        selectAllCheckbox.checked = true;
        toggleSelectAll(selectAllCheckbox);
    }
}

// Clear selection
function clearCompletedSelection() {
    const selectAllCheckbox = document.getElementById('selectAllCheckbox');
    if (selectAllCheckbox) {
        selectAllCheckbox.checked = false;
        toggleSelectAll(selectAllCheckbox);
    }
}

// Print invoice for all currently filtered items
async function printFilteredCompletedItems() {
    if (!await requireAuthentication('create an invoice')) {
        return;
    }

    const filteredItems = getCurrentlyFilteredCompletedItems();
    
    if (filteredItems.length === 0) {
        showNotification('No items found in current filter', 'warning');
        return;
    }
    
    const byCustomer = {};
    filteredItems.forEach(item => {
        const customer = item.customer || 'No Customer';
        if (!byCustomer[customer]) {
            byCustomer[customer] = [];
        }
        byCustomer[customer].push(item);
    });
    
    const customerNames = Object.keys(byCustomer);
    let itemsToInvoice;
    let customerForInvoice;

    if (customerNames.length > 1) {
        const customerList = customerNames.join(', ');
        const selectedCustomer = prompt(`Filtered items belong to multiple customers:\n${customerList}\n\nEnter the customer name for this invoice:`);
        
        if (!selectedCustomer || !byCustomer[selectedCustomer]) {
            showNotification('Invalid customer selection', 'error');
            return;
        }
        itemsToInvoice = byCustomer[selectedCustomer];
        customerForInvoice = selectedCustomer;
    } else {
        itemsToInvoice = filteredItems;
        customerForInvoice = customerNames[0];
    }

    const invoice = generateInvoiceForItems(itemsToInvoice, customerForInvoice, false);
    if (!invoice) {
        showNotification('Could not create invoice', 'error');
        return;
    }

    const synced = await addInvoiceToHistory(buildInvoiceRecordFromCompleted(invoice));
    allGeneratedInvoices = [invoice];
    currentInvoiceIndex = 0;
    displayInvoice(invoice);
    showNotification(
        synced
            ? 'Invoice created and saved — find it under Past Invoices'
            : 'Invoice created on this device only — log in to save for later on all devices',
        synced ? 'success' : 'warning'
    );
}

// Helper function to get currently filtered completed items
function getCurrentlyFilteredCompletedItems() {
    return getFilteredCompletedProjects().map(({ item }) => item);
}

// Create invoice from selected items
async function createInvoiceFromSelected() {
    if (!await requireAuthentication('create an invoice')) {
        return;
    }

    const selectedItems = getSelectedCompletedItems();
    if (selectedItems.length === 0) {
        showNotification('Please select at least one item to invoice', 'warning');
        return;
    }
    
    // Group by customer
    const byCustomer = {};
    selectedItems.forEach(item => {
        const customer = item.customer || 'No Customer';
        if (!byCustomer[customer]) {
            byCustomer[customer] = [];
        }
        byCustomer[customer].push(item);
    });
    
    // Generate separate invoice for each customer
    const customers = Object.keys(byCustomer);
    const invoiceCount = customers.length;
    
    // Reset the invoices array
    allGeneratedInvoices = [];
    currentInvoiceIndex = 0;
    
    // Generate all invoices and save to history
    let allSyncedToCloud = true;
    for (const customer of customers) {
        const invoice = generateInvoiceForItems(byCustomer[customer], customer, false);
        if (invoice) {
            const synced = await addInvoiceToHistory(buildInvoiceRecordFromCompleted(invoice));
            if (!synced) allSyncedToCloud = false;
            allGeneratedInvoices.push(invoice);
        }
    }
    
    if (allGeneratedInvoices.length > 0) {
        // Display the first invoice
        currentInvoiceIndex = 0;
        displayInvoice(allGeneratedInvoices[0]);
        
        // Show summary notification
        if (invoiceCount > 1) {
            const customerList = customers.join(', ');
            const saveMsg = allSyncedToCloud
                ? `Created ${invoiceCount} separate invoices for: ${customerList}. Saved for Past Invoices.`
                : `Created ${invoiceCount} invoices for: ${customerList}. Saved on this device only — log in to sync.`;
            showNotification(saveMsg, allSyncedToCloud ? 'success' : 'warning');
        } else {
            showNotification(
                allSyncedToCloud
                    ? 'Invoice created and saved — find it under Past Invoices'
                    : 'Invoice created on this device only — log in to save for later on all devices',
                allSyncedToCloud ? 'success' : 'warning'
            );
        }
    } else {
        showNotification('Could not create invoice from selected items', 'error');
    }
}

// Global variable to store current invoice data for printing
let currentInvoiceData = null;
// Global variable to store all generated invoices for navigation
let allGeneratedInvoices = [];
let currentInvoiceIndex = 0;

// Generate invoice for specific items
function generateInvoiceForItems(items, customer, shouldDisplay = false) {
    // Handle customer parameter (could be string or object)
    const customerName = typeof customer === 'string' ? customer : customer.name || customer;
    
    // Generate invoice ID from customer name and date
    const now = new Date();
    const dateStr = `${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}${now.getFullYear()}`;
    const cleanCustomerName = customerName.toLowerCase().replace(/[^a-z0-9]/g, '');
    // Add timestamp to make each invoice ID unique when multiple are generated
    const timestamp = now.getTime().toString().slice(-6);
    const invoiceId = `${cleanCustomerName}${dateStr}${timestamp}`;
    
    // Create invoice data
    const invoice = {
        id: invoiceId,
        date: new Date().toISOString(),
        customer: customerName,
        items: items.map(item => ({
            _id: item._id,
            description: item.description || item.name,
            quantity: item.quantity || 1,
            price: item.price || 0,
            total: (item.quantity || 1) * (item.price || 0)
        })),
        subtotal: items.reduce((sum, item) => sum + ((item.quantity || 1) * (item.price || 0)), 0),
        tax: 0,
        total: items.reduce((sum, item) => sum + ((item.quantity || 1) * (item.price || 0)), 0),
        createdAt: new Date().toISOString()
    };
    
    // Return the invoice object (don't display it here - that will be handled by createInvoiceFromSelected)
    return invoice;
}

// Display invoice using the existing robust invoice system
function displayInvoice(invoice) {
    // Convert the completed items format to the existing invoice format
    const formattedInvoice = {
        id: invoice.id,
        date: new Date(invoice.date).toLocaleDateString(),
        status: 'completed',
        customer: invoice.customer,
        sales: invoice.items.map((item, index) => ({
            itemName: item.description,
            dateSold: new Date().toLocaleDateString(),
            salePrice: item.total,
            // Preserve identity so identical products stay as separate lines
            lineId: item._id || `${invoice.id}-line-${index}`,
            quantity: item.quantity || 1
        })),
        total: invoice.total,
        notes: `Generated from ${invoice.items.length} completed item(s)`
    };
    
    // Store current invoice data for printing (before showInvoicePreview overwrites it)
    currentInvoiceData = {
        businessName: "CyndyP Stitchcraft",
        businessEmail: "cyndypstitchcraft@gmail.com",
        invoiceTitle: "INVOICE",
        id: formattedInvoice.id,
        date: formattedInvoice.date,
        customer: formattedInvoice.customer,
        sales: formattedInvoice.sales,
        total: formattedInvoice.total
    };
    
    // Use the existing invoice preview system
    showInvoicePreview(formattedInvoice);
    
    // Update navigation buttons if multiple invoices exist
    updateInvoiceNavigation();
}

// Update invoice navigation buttons visibility and state
function updateInvoiceNavigation() {
    const navContainer = document.getElementById('invoiceNavigation');
    const prevBtn = document.getElementById('prevInvoiceBtn');
    const nextBtn = document.getElementById('nextInvoiceBtn');
    const counter = document.getElementById('invoiceCounter');
    
    if (!navContainer || !prevBtn || !nextBtn || !counter) return;
    
    if (allGeneratedInvoices.length > 1) {
        navContainer.style.display = 'flex';
        counter.textContent = `${currentInvoiceIndex + 1} of ${allGeneratedInvoices.length}`;
        prevBtn.disabled = currentInvoiceIndex === 0;
        nextBtn.disabled = currentInvoiceIndex === allGeneratedInvoices.length - 1;
        } else {
        navContainer.style.display = 'none';
    }
}

// Show previous invoice
function showPreviousInvoice() {
    if (currentInvoiceIndex > 0) {
        currentInvoiceIndex--;
        displayInvoice(allGeneratedInvoices[currentInvoiceIndex]);
    }
}

// Show next invoice
function showNextInvoice() {
    if (currentInvoiceIndex < allGeneratedInvoices.length - 1) {
        currentInvoiceIndex++;
        displayInvoice(allGeneratedInvoices[currentInvoiceIndex]);
    }
}

