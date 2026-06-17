// Application State
let state = {
    releases: [],
    selectedItem: null,
    searchQuery: '',
    activeFilter: 'all'
};

// SVG Progress Ring Constants
const CIRCUMFERENCE = 2 * Math.PI * 8; // r = 8 -> ~50.265

// DOM Elements Cache
const elements = {
    refreshBtn: document.getElementById('refresh-btn'),
    refreshIcon: document.getElementById('refresh-icon'),
    statusText: document.getElementById('status-text'),
    statusDot: document.querySelector('.status-dot'),
    searchInput: document.getElementById('search-input'),
    clearSearchBtn: document.getElementById('clear-search-btn'),
    filterBadges: document.querySelectorAll('.filter-badge'),
    releasesFeed: document.getElementById('releases-feed'),
    skeletonLoader: document.getElementById('skeleton-loader'),
    feedContentWrapper: document.getElementById('feed-content-wrapper'),
    emptyState: document.getElementById('empty-state'),
    resetFiltersBtn: document.getElementById('reset-filters-btn'),
    
    // Composer elements
    composerCard: document.getElementById('composer-card'),
    composerEmptyState: document.getElementById('composer-empty-state'),
    composerActiveState: document.getElementById('composer-active-state'),
    composerStickyWrapper: document.querySelector('.composer-sticky-wrapper'),
    btnCloseComposer: document.getElementById('btn-close-composer'),
    selectedDate: document.getElementById('selected-date'),
    selectedTypeBadge: document.getElementById('selected-type-badge'),
    tweetTextarea: document.getElementById('tweet-textarea'),
    charCounterCurrent: document.getElementById('char-counter-current'),
    progressRingCircle: document.getElementById('progress-ring-circle'),
    btnResetTweet: document.getElementById('btn-reset-tweet'),
    btnCopyTweet: document.getElementById('btn-copy-tweet'),
    btnPublishTweet: document.getElementById('btn-publish-tweet'),
    tweetWarningAlert: document.getElementById('tweet-warning-alert'),
    originalTextContent: document.getElementById('original-text-content'),
    selectedSourceLink: document.getElementById('selected-source-link'),
    
    // Toast
    toast: document.getElementById('toast'),
    toastIcon: document.getElementById('toast-icon'),
    toastMessage: document.getElementById('toast-message')
};

// Initialize Application
document.addEventListener('DOMContentLoaded', () => {
    setupEventListeners();
    fetchReleases();
    
    // Initialize progress ring styles
    if (elements.progressRingCircle) {
        elements.progressRingCircle.style.strokeDasharray = `${CIRCUMFERENCE} ${CIRCUMFERENCE}`;
        elements.progressRingCircle.style.strokeDashoffset = CIRCUMFERENCE;
    }
});

// Event Listeners Configuration
function setupEventListeners() {
    // Refresh action
    elements.refreshBtn.addEventListener('click', () => {
        fetchReleases(true);
    });

    // Search inputs
    elements.searchInput.addEventListener('input', (e) => {
        state.searchQuery = e.target.value.trim().toLowerCase();
        elements.clearSearchBtn.style.display = state.searchQuery ? 'block' : 'none';
        renderReleases();
    });

    elements.clearSearchBtn.addEventListener('click', () => {
        elements.searchInput.value = '';
        state.searchQuery = '';
        elements.clearSearchBtn.style.display = 'none';
        elements.searchInput.focus();
        renderReleases();
    });

    // Filter badges
    elements.filterBadges.forEach(badge => {
        badge.addEventListener('click', (e) => {
            elements.filterBadges.forEach(b => b.classList.remove('active'));
            badge.classList.add('active');
            state.activeFilter = badge.getAttribute('data-type');
            renderReleases();
        });
    });

    // Reset filters button in empty state
    elements.resetFiltersBtn.addEventListener('click', resetFilters);

    // Composer Actions
    elements.btnCloseComposer.addEventListener('click', deselectItem);
    
    elements.tweetTextarea.addEventListener('input', () => {
        if (state.selectedItem) {
            state.selectedItem.draftText = elements.tweetTextarea.value;
            updateTweetCharCount();
        }
    });

    elements.btnResetTweet.addEventListener('click', () => {
        if (state.selectedItem) {
            const defaultText = generateDefaultTweet(state.selectedItem.item, state.selectedItem.date, state.selectedItem.link);
            elements.tweetTextarea.value = defaultText;
            state.selectedItem.draftText = defaultText;
            updateTweetCharCount();
            showToast('Reset to default format');
        }
    });

    elements.btnCopyTweet.addEventListener('click', copyTweetToClipboard);
    elements.btnPublishTweet.addEventListener('click', publishTweet);
}

// Reset filters to defaults
function resetFilters() {
    elements.searchInput.value = '';
    state.searchQuery = '';
    elements.clearSearchBtn.style.display = 'none';
    elements.filterBadges.forEach(b => b.classList.remove('active'));
    elements.filterBadges[0].classList.add('active'); // 'All'
    state.activeFilter = 'all';
    renderReleases();
}

// Fetch Release Notes from Server API
async function fetchReleases(forceRefresh = false) {
    // UI Loading state
    elements.refreshBtn.classList.add('refreshing');
    elements.refreshBtn.disabled = true;
    elements.statusDot.classList.add('loading');
    elements.statusDot.classList.remove('error');
    elements.statusText.textContent = forceRefresh ? 'Refetching RSS feed...' : 'Loading latest releases...';
    
    elements.skeletonLoader.style.display = 'block';
    elements.feedContentWrapper.style.display = 'none';
    elements.emptyState.style.display = 'none';

    try {
        const url = `/api/releases${forceRefresh ? '?refresh=true' : ''}`;
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const result = await response.json();
        
        if (result.status === 'success') {
            state.releases = result.data;
            elements.statusDot.classList.remove('loading');
            elements.statusText.textContent = result.cached ? 'Updated (Cached)' : 'Live updates loaded';
            
            if (forceRefresh) {
                showToast('Feed refreshed successfully!');
            }
            
            renderReleases();
        } else {
            throw new Error(result.message || 'Unknown error occurred');
        }
    } catch (error) {
        console.error('Fetch error:', error);
        elements.statusDot.classList.add('error');
        elements.statusDot.classList.remove('loading');
        elements.statusText.textContent = 'Failed to fetch updates';
        
        elements.skeletonLoader.style.display = 'none';
        elements.emptyState.style.display = 'flex';
        
        showToast('Error fetching releases: ' + error.message, true);
    } finally {
        elements.refreshBtn.classList.remove('refreshing');
        elements.refreshBtn.disabled = false;
    }
}

// Filter and Render release cards
function renderReleases() {
    elements.skeletonLoader.style.display = 'none';
    elements.feedContentWrapper.innerHTML = '';
    
    let matchCount = 0;
    
    state.releases.forEach(day => {
        // Filter sub-items inside each day
        const matchedItems = day.items.filter(item => {
            // Type Filter
            if (state.activeFilter !== 'all' && item.type.toLowerCase() !== state.activeFilter.toLowerCase()) {
                return false;
            }
            
            // Search Query Filter (checks type, date, HTML, or text content)
            if (state.searchQuery) {
                const keyword = state.searchQuery;
                const matchesText = item.text.toLowerCase().includes(keyword);
                const matchesType = item.type.toLowerCase().includes(keyword);
                const matchesDate = day.title.toLowerCase().includes(keyword);
                return matchesText || matchesType || matchesDate;
            }
            
            return true;
        });

        if (matchedItems.length > 0) {
            matchCount += matchedItems.length;
            
            // Create day group DOM element
            const dayGroup = document.createElement('div');
            dayGroup.className = 'feed-day-group';
            
            const dayHeader = document.createElement('div');
            dayHeader.className = 'day-header';
            dayHeader.textContent = day.title;
            dayGroup.appendChild(dayHeader);
            
            matchedItems.forEach(item => {
                const isSelected = state.selectedItem && state.selectedItem.id === `${day.title}-${item.type}-${item.text.slice(0, 20)}`;
                
                const card = document.createElement('article');
                card.className = `update-card type-${item.type.toLowerCase()}`;
                if (isSelected) card.classList.add('selected');
                card.setAttribute('tabindex', '0');
                card.setAttribute('aria-label', `BigQuery ${item.type} update on ${day.title}`);
                
                // Add unique identifier to DOM for selection reference
                const uniqueCardId = `${day.title}-${item.type}-${item.text.slice(0, 20)}`;
                card.dataset.id = uniqueCardId;

                card.innerHTML = `
                    <div class="card-header-row">
                        <span class="type-badge">${item.type}</span>
                        <div class="card-actions">
                            <span class="action-indicator">${isSelected ? 'Active Selection' : 'Select to Tweet'}</span>
                            <button class="btn-action-tweet" aria-label="Compose tweet for this update">
                                <i class="fa-brands fa-x-twitter"></i>
                            </button>
                        </div>
                    </div>
                    <div class="card-body-content">
                        ${item.html}
                    </div>
                `;

                // Handle Card Click to Select
                card.addEventListener('click', (e) => {
                    // Prevent trigger twice if clicked the tweet button specifically
                    selectItem(item, day.title, day.link, uniqueCardId);
                });

                // Keyboard selection support (Accessibility)
                card.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        selectItem(item, day.title, day.link, uniqueCardId);
                    }
                });

                dayGroup.appendChild(card);
            });
            
            elements.feedContentWrapper.appendChild(dayGroup);
        }
    });

    if (matchCount > 0) {
        elements.feedContentWrapper.style.display = 'block';
        elements.emptyState.style.display = 'none';
    } else {
        elements.feedContentWrapper.style.display = 'none';
        elements.emptyState.style.display = 'flex';
    }

    // Keep selected card visual state updated
    highlightSelectedCard();
}

// Visually sync the active selected card outline
function highlightSelectedCard() {
    document.querySelectorAll('.update-card').forEach(card => {
        card.classList.remove('selected');
        const indicator = card.querySelector('.action-indicator');
        if (indicator) indicator.textContent = 'Select to Tweet';
        
        if (state.selectedItem && card.dataset.id === state.selectedItem.cardId) {
            card.classList.add('selected');
            const activeIndicator = card.querySelector('.action-indicator');
            if (activeIndicator) activeIndicator.textContent = 'Active Selection';
        }
    });
}

// Generate Default formatted Tweet under X's character limit
function generateDefaultTweet(item, date, link) {
    const header = `BigQuery ${item.type} (${date}): `;
    const footer = `\n\n#BigQuery`;
    
    // A URL in tweet intent counts as 23 characters automatically via t.co wrap.
    // Total character budget = 280.
    // Text budget = 280 - (header length) - (footer length) - 23 (for link) - 4 (spacing + quote character wrapper)
    const urlLength = 23;
    const padding = 6; // quotes, spacing
    const staticLength = header.length + footer.length + urlLength + padding;
    
    let text = item.text;
    const textBudget = 280 - staticLength;
    
    if (text.length > textBudget) {
        text = text.slice(0, textBudget - 3) + '...';
    }
    
    return `${header}"${text}"\n${link}${footer}`;
}

// Select update item and populates composer
function selectItem(item, date, link, cardId) {
    const defaultText = generateDefaultTweet(item, date, link);
    
    state.selectedItem = {
        id: cardId,
        cardId: cardId,
        date: date,
        link: link,
        item: item,
        draftText: defaultText
    };

    // Update Composer UI elements
    elements.selectedDate.textContent = date;
    elements.selectedTypeBadge.textContent = item.type;
    elements.tweetTextarea.value = defaultText;
    elements.originalTextContent.innerHTML = item.html;
    elements.selectedSourceLink.href = link;
    
    // Clear styling classes
    elements.selectedTypeBadge.className = 'meta-badge';
    elements.selectedTypeBadge.classList.add(`badge-${item.type.toLowerCase()}`);
    
    // Toggle displays
    elements.composerEmptyState.style.display = 'none';
    elements.composerActiveState.style.display = 'flex';
    elements.composerStickyWrapper.classList.add('active');
    document.body.classList.add('composer-open');

    // Update counter
    updateTweetCharCount();
    
    // Scroll composer into view on mobile screens
    if (window.innerWidth <= 1024) {
        elements.composerStickyWrapper.scrollIntoView({ behavior: 'smooth' });
    }

    highlightSelectedCard();
    showToast('Update selected for X/Twitter share!');
}

// Clear current selection and reset composer card
function deselectItem() {
    state.selectedItem = null;
    elements.composerActiveState.style.display = 'none';
    elements.composerEmptyState.style.display = 'flex';
    elements.composerStickyWrapper.classList.remove('active');
    document.body.classList.remove('composer-open');
    
    highlightSelectedCard();
}

// Track and update tweet text length metrics
function updateTweetCharCount() {
    if (!state.selectedItem) return;
    
    const draftText = elements.tweetTextarea.value;
    
    // Twitter/X handles URLs as 23 characters regardless of actual length.
    // Let's compute characters by replacing the link inside the draft text with a 23-char placeholder
    let characterCount = draftText.length;
    if (state.selectedItem.link && draftText.includes(state.selectedItem.link)) {
        characterCount = draftText.replace(state.selectedItem.link, 'a'.repeat(23)).length;
    }
    
    elements.charCounterCurrent.textContent = characterCount;
    
    // Handle Warning Visuals
    const isLimitExceeded = characterCount > 280;
    
    if (isLimitExceeded) {
        elements.charCounterCurrent.parentElement.classList.add('danger');
        elements.tweetWarningAlert.style.display = 'flex';
        elements.btnPublishTweet.classList.add('disabled');
        elements.btnPublishTweet.disabled = true;
    } else {
        elements.charCounterCurrent.parentElement.classList.remove('danger');
        elements.tweetWarningAlert.style.display = 'none';
        elements.btnPublishTweet.classList.remove('disabled');
        elements.btnPublishTweet.disabled = false;
    }
    
    // Draw SVG circle loader details
    const percentage = Math.min((characterCount / 280) * 100, 100);
    const strokeOffset = CIRCUMFERENCE - (percentage / 100) * CIRCUMFERENCE;
    elements.progressRingCircle.style.strokeDashoffset = strokeOffset;
    
    // Color circle based on density
    if (characterCount >= 280) {
        elements.progressRingCircle.style.stroke = 'var(--color-issue)';
    } else if (characterCount >= 260) {
        elements.progressRingCircle.style.stroke = 'var(--color-deprecation)';
    } else {
        elements.progressRingCircle.style.stroke = 'var(--twitter-color)';
    }
}

// Copy Tweet Content to Clipboard
async function copyTweetToClipboard() {
    if (!state.selectedItem) return;
    
    try {
        await navigator.clipboard.writeText(elements.tweetTextarea.value);
        showToast('Tweet copied to clipboard!');
    } catch (err) {
        console.error('Clipboard copy failed:', err);
        showToast('Failed to copy to clipboard', true);
    }
}

// Redirect and open Twitter/X intent composer window
function publishTweet() {
    if (!state.selectedItem) return;
    
    const text = elements.tweetTextarea.value;
    const twitterUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(text)}`;
    
    window.open(twitterUrl, '_blank', 'noopener,noreferrer');
}

// Trigger Toast message helper
function showToast(message, isError = false) {
    elements.toastMessage.textContent = message;
    
    if (isError) {
        elements.toast.classList.add('error');
        elements.toastIcon.className = 'fa-solid fa-triangle-exclamation toast-icon';
    } else {
        elements.toast.classList.remove('error');
        elements.toastIcon.className = 'fa-solid fa-circle-check toast-icon';
    }
    
    elements.toast.classList.add('show');
    
    // Clear previous timeout if exists
    if (window.toastTimeout) {
        clearTimeout(window.toastTimeout);
    }
    
    window.toastTimeout = setTimeout(() => {
        elements.toast.classList.remove('show');
    }, 4000);
}
