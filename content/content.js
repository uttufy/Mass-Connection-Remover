// Content script injected into LinkedIn Connections page.
// Implements DOM injection, selection checkboxes, and batch removal orchestrator.
(function () {
  console.log('Mass Connection Remover content script injected.');

  const SELECTORS = {
    CHECKBOX_CLASS: 'ln-mass-remove-checkbox',
    QUICK_BTN_CLASS: 'ln-mass-remove-quick-btn',
    PANEL_ID: 'ln-mass-remove-panel',
    SEARCH_CLASS: 'ln-mass-remove-search',
    ACTION_BTN_CLASS: 'ln-mass-remove-action-btn',
    PAUSE_BTN_CLASS: 'ln-mass-remove-pause-btn',
    PROGRESS_BAR_CLASS: 'ln-mass-remove-progress-bar',
    AUTO_CONFIRM_CLASS: 'ln-mass-remove-auto-confirm-input',
    HIDE_BTN_CLASS: 'ln-mass-remove-hide-btn',
    PANEL_BODY_CLASS: 'ln-mass-remove-body',
    CONNECTION_CARD_CLASS: 'mn-connection-card',
    CARD_MARKER: 'data-ln-mass-card',
    MODERN_LIST: 'div[data-component-type="LazyColumn"][componentkey="ConnectionsPage_ConnectionsList"]',
    MODERN_ROW: '[data-display-contents="true"]',
    MODERN_PROFILE: 'a[data-view-name="connections-profile"]',
    MODERN_OVERFLOW: 'button[aria-label^="More actions for "], button[aria-label="Show more actions"]',
    LEGACY_NAME: '.mn-connection-card__name',
    LEGACY_OCCUPATION: '.mn-connection-card__occupation',
    LEGACY_ACTION: '.mn-connection-card__action-btn',
    LEGACY_DROPDOWN: '.mn-connection-card__dropdown-option',
    LEGACY_MODAL: '.artdeco-modal',
    LEGACY_CONFIRM: '.artdeco-modal__confirm-btn'
  };

  let state = {
    isProcessing: false,
    isPaused: false,
    removedCount: 0,
    totalToClean: 0,
    pendingTimeout: null,
    activeCard: null,
    autoConfirm: true,
    waitingManualConfirm: false,
    panelHidden: false,
    panelPosition: null,
    confirmObserver: null,
    abortRequested: false
  };

  let headerDragMoved = false;
  let isUiActive = false;
  let lastSeenPathname = '';
  let routeWatchInstalled = false;
  let toastObserver = null;

  const QUICK_BTN_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 3h6l1 2h5v2H3V5h5l1-2zm1 6h2v9h-2V9zm4 0h2v9h-2V9zM7 9h2v9H7V9z" fill="currentColor"/><path d="M6 21h12v-2H6v2z" fill="currentColor"/></svg>';

  function isConnectionsPage() {
    try {
      const path = (window.location.pathname || '').replace(/\/+$/, '');
      return path === '/mynetwork/invite-connect/connections';
    } catch (e) {
      return false;
    }
  }

  function isExtensionContextValid() {
    try {
      return typeof chrome !== 'undefined' &&
        !!chrome.runtime &&
        typeof chrome.runtime.id === 'string' &&
        chrome.runtime.id.length > 0;
    } catch (e) {
      return false;
    }
  }

  function getIconUrl() {
    if (!isExtensionContextValid() || !chrome.runtime.getURL) return '';
    try {
      return chrome.runtime.getURL('icons/icon-48.png');
    } catch (e) {
      return '';
    }
  }

  const STEP_DELAY = 500;
  const CONFIRM_DELAY = 1500;
  const STORAGE_KEY_AUTO_CONFIRM = 'lnAutoConfirmPopup';
  const STORAGE_KEY_PANEL_HIDDEN = 'lnPanelHidden';
  const STORAGE_KEY_PANEL_POSITION = 'lnPanelPosition';

  function storageLocal() {
    if (!isExtensionContextValid()) return null;
    try {
      return chrome.storage && chrome.storage.local ? chrome.storage.local : null;
    } catch (e) {
      return null;
    }
  }

  function loadSettings(callback) {
    const storage = storageLocal();
    if (!storage) {
      state.autoConfirm = true;
      state.panelHidden = false;
      state.panelPosition = null;
      callback();
      return;
    }

    try {
      storage.get({
        [STORAGE_KEY_AUTO_CONFIRM]: true,
        [STORAGE_KEY_PANEL_HIDDEN]: false,
        [STORAGE_KEY_PANEL_POSITION]: null
      }, (result) => {
        try {
          if (chrome.runtime && chrome.runtime.lastError) {
            // Context may have invalidated mid-read.
            state.autoConfirm = true;
            state.panelHidden = false;
            state.panelPosition = null;
            callback();
            return;
          }
          state.autoConfirm = result[STORAGE_KEY_AUTO_CONFIRM] !== false;
          state.panelHidden = result[STORAGE_KEY_PANEL_HIDDEN] === true;
          const pos = result[STORAGE_KEY_PANEL_POSITION];
          if (pos && typeof pos.left === 'number' && typeof pos.top === 'number') {
            state.panelPosition = { left: pos.left, top: pos.top };
          } else {
            state.panelPosition = null;
          }
        } catch (e) {
          state.autoConfirm = true;
          state.panelHidden = false;
          state.panelPosition = null;
        }
        callback();
      });
    } catch (e) {
      state.autoConfirm = true;
      state.panelHidden = false;
      state.panelPosition = null;
      callback();
    }
  }

  function saveStorageValue(key, value) {
    const storage = storageLocal();
    if (!storage) return;
    try {
      storage.set({ [key]: value }, () => {
        void (chrome.runtime && chrome.runtime.lastError);
      });
    } catch (e) {
      // Extension was reloaded/unloaded — ignore.
    }
  }

  function saveAutoConfirmSetting(enabled) {
    saveStorageValue(STORAGE_KEY_AUTO_CONFIRM, enabled);
  }

  function savePanelHiddenSetting(hidden) {
    saveStorageValue(STORAGE_KEY_PANEL_HIDDEN, hidden);
  }

  function savePanelPosition(position) {
    saveStorageValue(STORAGE_KEY_PANEL_POSITION, position);
  }

  function applyPanelPosition() {
    const panel = document.getElementById(SELECTORS.PANEL_ID);
    if (!panel || !state.panelPosition) return;

    panel.style.left = state.panelPosition.left + 'px';
    panel.style.top = state.panelPosition.top + 'px';
    panel.style.right = 'auto';
    panel.style.bottom = 'auto';
    panel.classList.add('ln-mass-remove-panel--positioned');
  }

  function clampPanelPosition(left, top, panel) {
    const rect = panel.getBoundingClientRect();
    const maxLeft = Math.max(8, window.innerWidth - rect.width - 8);
    const maxTop = Math.max(8, window.innerHeight - rect.height - 8);
    return {
      left: Math.max(8, Math.min(left, maxLeft)),
      top: Math.max(8, Math.min(top, maxTop))
    };
  }

  function setPanelPosition(left, top, persist) {
    const panel = document.getElementById(SELECTORS.PANEL_ID);
    if (!panel) return;

    const clamped = clampPanelPosition(left, top, panel);
    panel.style.left = clamped.left + 'px';
    panel.style.top = clamped.top + 'px';
    panel.style.right = 'auto';
    panel.style.bottom = 'auto';
    panel.classList.add('ln-mass-remove-panel--positioned');
    state.panelPosition = clamped;

    if (persist !== false) {
      savePanelPosition(clamped);
    }
  }

  function ensurePanelUsesCoordinates() {
    const panel = document.getElementById(SELECTORS.PANEL_ID);
    if (!panel) return { left: 0, top: 0 };

    if (state.panelPosition) {
      setPanelPosition(state.panelPosition.left, state.panelPosition.top, false);
      return state.panelPosition;
    }

    const rect = panel.getBoundingClientRect();
    panel.style.left = rect.left + 'px';
    panel.style.top = rect.top + 'px';
    panel.style.right = 'auto';
    panel.style.bottom = 'auto';
    panel.classList.add('ln-mass-remove-panel--positioned');
    return { left: rect.left, top: rect.top };
  }

  function getRandomDelay(min, max) {
    const range = max - min;
    const seed = state.removedCount + 1;
    return min + (seed * 617 % (range + 1));
  }

  function markAsCard(card) {
    if (card && card.setAttribute) {
      card.setAttribute(SELECTORS.CARD_MARKER, 'true');
    }
  }

  function isConnectionCard(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
    if (el.hasAttribute(SELECTORS.CARD_MARKER)) return true;
    if (el.classList && el.classList.contains(SELECTORS.CONNECTION_CARD_CLASS)) return true;
    if (el.matches && el.matches(SELECTORS.MODERN_ROW)) {
      const list = el.closest('div[data-component-type="LazyColumn"]');
      if (list) return true;
    }
    if (el.querySelector && (
      el.querySelector(SELECTORS.MODERN_PROFILE) ||
      el.querySelector(SELECTORS.LEGACY_NAME) ||
      el.querySelector(SELECTORS.LEGACY_ACTION)
    )) {
      return true;
    }
    return false;
  }

  function closestCard(el) {
    if (!el) return null;
    const marked = el.closest ? el.closest('[' + SELECTORS.CARD_MARKER + ']') : null;
    if (marked) return marked;
    const legacy = el.closest ? el.closest('.' + SELECTORS.CONNECTION_CARD_CLASS) : null;
    if (legacy) return legacy;
    const modern = el.closest ? el.closest(SELECTORS.MODERN_ROW) : null;
    if (modern && isConnectionCard(modern)) return modern;
    return null;
  }

  function findModernCards() {
    const cards = new Set();
    const list = document.querySelector(SELECTORS.MODERN_LIST);
    if (list) {
      list.querySelectorAll(SELECTORS.MODERN_ROW).forEach(row => {
        if (row.querySelector(SELECTORS.MODERN_PROFILE) ||
            row.querySelector('button[aria-label^="More actions for "]')) {
          cards.add(row);
        }
      });
    }

    document.querySelectorAll(SELECTORS.MODERN_PROFILE).forEach(link => {
      const row = link.closest(SELECTORS.MODERN_ROW) || link.closest('div[componentkey]') || link.parentElement;
      if (row && isConnectionCard(row)) cards.add(row);
    });

    document.querySelectorAll('button[aria-label^="More actions for "]').forEach(btn => {
      const row = btn.closest(SELECTORS.MODERN_ROW) || btn.closest('div[componentkey]');
      if (row) cards.add(row);
    });

    return Array.from(cards);
  }

  function findLegacyCards() {
    return Array.from(document.querySelectorAll('.' + SELECTORS.CONNECTION_CARD_CLASS));
  }

  function findConnectionCards() {
    const seen = new Set();
    const result = [];
    findModernCards().concat(findLegacyCards()).forEach(card => {
      if (!seen.has(card)) {
        seen.add(card);
        markAsCard(card);
        result.push(card);
      }
    });
    return result;
  }

  function getCardName(card) {
    const profile = card.querySelector(SELECTORS.MODERN_PROFILE);
    if (profile) return profile.textContent.trim();

    const legacyName = card.querySelector(SELECTORS.LEGACY_NAME);
    if (legacyName) return legacyName.textContent.trim();

    const overflow = getOverflowButton(card);
    if (overflow) {
      const label = overflow.getAttribute('aria-label') || '';
      const match = label.match(/^More actions for (.+)$/i);
      if (match) return match[1].trim();
    }

    const profileLink = card.querySelector('a[href*="/in/"]');
    if (profileLink) return profileLink.textContent.trim();

    return '';
  }

  function getCardOccupation(card) {
    const legacyOcc = card.querySelector(SELECTORS.LEGACY_OCCUPATION);
    if (legacyOcc) return legacyOcc.textContent.trim();

    const texts = [];
    card.querySelectorAll('p, span, div').forEach(el => {
      const text = el.textContent.trim();
      if (!text || text.length > 200) return;
      if (/^connected on/i.test(text)) return;
      if (el.closest('button')) return;
      if (el.querySelector('a[href*="/in/"]')) return;
      texts.push(text);
    });

    const name = getCardName(card);
    for (const text of texts) {
      if (text !== name && !/^connected on/i.test(text)) {
        return text;
      }
    }
    return '';
  }

  function getOverflowButton(card) {
    const modern = card.querySelector('button[aria-label^="More actions for "]') ||
      card.querySelector('button[aria-label="Show more actions"]');
    if (modern) return modern;
    return card.querySelector(SELECTORS.LEGACY_ACTION);
  }

  function normalizeText(value) {
    return (value || '').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function isVisible(el) {
    if (!el || !document.body.contains(el)) return false;
    const style = window.getComputedStyle(el);
    return style.display !== 'none' &&
      style.visibility !== 'hidden' &&
      Number(style.opacity) !== 0;
  }

  function isMenuItem(el) {
    if (!el) return false;
    return el.getAttribute('role') === 'menuitem' || !!el.closest('[role="menuitem"]');
  }

  function buttonMatchesRemoveAction(button) {
    if (!button || button.closest('#' + SELECTORS.PANEL_ID)) return false;
    if (isMenuItem(button)) return false;

    const text = normalizeText(button.textContent);
    const aria = normalizeText(button.getAttribute('aria-label'));
    return text === 'remove connection' ||
      text === 'remove' ||
      text === 'yes, remove' ||
      aria === 'remove connection' ||
      aria.includes('remove connection') ||
      aria === 'remove';
  }

  function clickElement(el) {
    if (!el) return;
    try {
      if (typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ block: 'center', inline: 'nearest' });
      }
    } catch (e) { /* ignore */ }

    if (typeof el.click === 'function') {
      el.click();
    }

    // Extra mouse events for LinkedIn React handlers that ignore bare .click().
    try {
      const opts = { bubbles: true, cancelable: true, view: window, buttons: 1 };
      el.dispatchEvent(new MouseEvent('mousedown', opts));
      el.dispatchEvent(new MouseEvent('mouseup', opts));
    } catch (e) { /* ignore */ }
  }

  function findRemoveMenuItem() {
    for (const el of document.querySelectorAll('[role="menuitem"]')) {
      if (normalizeText(el.textContent).includes('remove connection')) return el;
    }

    const legacy = document.querySelector(SELECTORS.LEGACY_DROPDOWN);
    if (legacy) return legacy;

    const candidates = document.querySelectorAll('[role="button"], button, div[role="button"]');
    for (const el of candidates) {
      if (el.closest('#' + SELECTORS.PANEL_ID)) continue;
      if (el.closest('[role="dialog"], .artdeco-modal, [data-test-modal]')) continue;
      const text = normalizeText(el.textContent);
      if (text.includes('remove connection')) return el;
    }

    return null;
  }

  function collectDialogRoots() {
    const roots = new Set();
    document.querySelectorAll(
      '[role="dialog"], [data-test-modal], .artdeco-modal, ' +
      '[data-view-name="connections-remove-dialog"], [data-view-name*="remove-dialog"], ' +
      '.artdeco-modal-overlay, [data-test-modal-container]'
    ).forEach(el => roots.add(el));
    return roots;
  }

  function findConfirmButtonInRoot(root) {
    if (!root) return null;

    const attrBtn = root.querySelector(
      'button[data-view-name="connections-remove"], [data-view-name="connections-remove"]'
    );
    if (attrBtn) return attrBtn.closest('button, [role="button"]') || attrBtn;

    const testBtn = root.querySelector('button[data-test-dialog-primary-btn], [data-test-dialog-primary-btn]');
    if (testBtn) return testBtn.closest('button, [role="button"]') || testBtn;

    const legacyBtn = root.querySelector(SELECTORS.LEGACY_CONFIRM);
    if (legacyBtn) return legacyBtn;

    const primary = root.querySelector('button.artdeco-button--primary');
    if (primary && buttonMatchesRemoveAction(primary)) return primary;

    for (const button of root.querySelectorAll('button, [role="button"]')) {
      if (buttonMatchesRemoveAction(button)) return button;
    }

    return null;
  }

  function findConfirmButton() {
    for (const root of collectDialogRoots()) {
      const btn = findConfirmButtonInRoot(root);
      if (btn) return btn;
    }

    const modern = document.querySelector(
      'button[data-view-name="connections-remove"], [data-view-name="connections-remove"]'
    );
    if (modern) return modern.closest('button, [role="button"]') || modern;

    const testBtn = document.querySelector('button[data-test-dialog-primary-btn], [data-test-dialog-primary-btn]');
    if (testBtn) return testBtn.closest('button, [role="button"]') || testBtn;

    for (const button of document.querySelectorAll('button, [role="button"]')) {
      if (button.closest('#' + SELECTORS.PANEL_ID) || isMenuItem(button)) continue;
      if (!buttonMatchesRemoveAction(button)) continue;
      const inDialog = button.closest(
        '[role="dialog"], .artdeco-modal, [data-test-modal], [data-view-name*="remove"]'
      );
      if (inDialog) return button;
    }

    const modal = document.querySelector(SELECTORS.LEGACY_MODAL);
    if (modal) return modal.querySelector(SELECTORS.LEGACY_CONFIRM);

    // Last resort: primary/confirm-looking controls near remove-connection copy.
    for (const el of document.querySelectorAll('h1, h2, h3, p, span, div')) {
      const text = normalizeText(el.textContent);
      if (!(text === 'remove connection' || text.includes('remove this connection'))) continue;
      if (isMenuItem(el) || el.closest('#' + SELECTORS.PANEL_ID)) continue;
      const root = el.closest('[role="dialog"], .artdeco-modal, [data-test-modal], form') || el.parentElement;
      const btn = findConfirmButtonInRoot(root);
      if (btn) return btn;
    }

    return null;
  }

  function disconnectConfirmObserver() {
    if (state.confirmObserver) {
      state.confirmObserver.disconnect();
      state.confirmObserver = null;
    }
  }

  function pollForElement(finder, onSuccess, onFailure, attempt, maxAttempts, interval) {
    // Process was stopped — drop quietly without advancing the batch.
    if (state.abortRequested || !state.isProcessing) {
      return;
    }

    if (state.isPaused) {
      state.pendingTimeout = setTimeout(() => {
        pollForElement(finder, onSuccess, onFailure, attempt, maxAttempts, interval);
      }, interval);
      return;
    }

    const el = finder();
    if (el) {
      onSuccess(el);
      return;
    }

    if (attempt >= maxAttempts) {
      onFailure();
      return;
    }

    state.pendingTimeout = setTimeout(() => {
      pollForElement(finder, onSuccess, onFailure, attempt + 1, maxAttempts, interval);
    }, interval);
  }

  function getSelectedCards() {
    const checkboxes = document.querySelectorAll('.' + SELECTORS.CHECKBOX_CLASS);
    return Array.from(checkboxes)
      .filter(cb => cb.checked)
      .map(cb => closestCard(cb))
      .filter(card => card !== null);
  }

  function updateProgressBar() {
    const progressBar = document.querySelector('.' + SELECTORS.PROGRESS_BAR_CLASS);
    if (progressBar) {
      progressBar.textContent = `${state.removedCount} / ${state.totalToClean}`;
      const pct = state.totalToClean > 0
        ? Math.round((state.removedCount / state.totalToClean) * 100)
        : 0;
      progressBar.style.setProperty('--ln-progress', pct + '%');
    }
    updateLoadingStatus();
  }

  function updateLoadingStatus() {
    const panel = document.getElementById(SELECTORS.PANEL_ID);
    const status = document.querySelector('.ln-mass-remove-status');
    const actionBtn = document.querySelector('.' + SELECTORS.ACTION_BTN_CLASS);
    const isActivelyLoading = state.isProcessing && !state.isPaused;

    if (panel) {
      panel.classList.toggle('ln-mass-remove-panel--loading', isActivelyLoading);
    }

    if (status) {
      if (!state.isProcessing) {
        status.textContent = status.dataset.finalStatus || 'Ready';
        delete status.dataset.finalStatus;
      } else if (state.isPaused) {
        status.textContent = `Paused · ${state.removedCount} / ${state.totalToClean}`;
      } else if (state.waitingManualConfirm) {
        status.textContent = 'Confirm removal in LinkedIn popup…';
      } else {
        const current = Math.min(state.removedCount + 1, state.totalToClean);
        status.textContent = `Removing ${current} of ${state.totalToClean}…`;
      }
    }

    if (actionBtn) {
      if (state.isProcessing && !actionBtn.dataset.originalText) {
        actionBtn.dataset.originalText = actionBtn.textContent;
      }
      if (state.isProcessing) {
        actionBtn.textContent = 'Removing…';
      } else if (actionBtn.dataset.originalText) {
        actionBtn.textContent = actionBtn.dataset.originalText;
        delete actionBtn.dataset.originalText;
      }
    }

    setQuickButtonsDisabled(state.isProcessing && !state.isPaused);
  }

  function setQuickButtonsDisabled(disabled) {
    document.querySelectorAll('.' + SELECTORS.QUICK_BTN_CLASS).forEach(btn => {
      btn.disabled = disabled;
      btn.classList.toggle('ln-mass-remove-quick-btn--disabled', disabled);
    });
  }

  function setCardProcessing(card, isProcessing) {
    if (!card) return;
    card.classList.toggle('ln-mass-remove-card--processing', isProcessing);
    const quickBtn = card.querySelector('.' + SELECTORS.QUICK_BTN_CLASS);
    if (quickBtn) {
      quickBtn.classList.toggle('ln-mass-remove-quick-btn--loading', isProcessing);
    }
  }

  function updateRemovalUI() {
    const actionBtn = document.querySelector('.' + SELECTORS.ACTION_BTN_CLASS);
    const pauseBtn = document.querySelector('.' + SELECTORS.PAUSE_BTN_CLASS);
    const stopBtn = document.querySelector('.ln-mass-remove-stop-btn');

    if (actionBtn) {
      actionBtn.disabled = state.isProcessing || getSelectedCards().length === 0;
    }

    if (pauseBtn) {
      pauseBtn.disabled = !state.isProcessing;
      if (!state.isProcessing) {
        pauseBtn.textContent = 'Pause';
      }
    }

    if (stopBtn) {
      stopBtn.disabled = !state.isProcessing;
    }

    updateProgressBar();
    updateLoadingStatus();
  }

  function clearPendingTimeout() {
    if (state.pendingTimeout !== null) {
      clearTimeout(state.pendingTimeout);
      state.pendingTimeout = null;
    }
  }

  function stopBatchRemoval() {
    state.abortRequested = true;
    clearPendingTimeout();
    disconnectConfirmObserver();
    state.waitingManualConfirm = false;

    if (state.activeCard) {
      setCardProcessing(state.activeCard, false);
      state.activeCard = null;
    }

    state.isProcessing = false;
    state.isPaused = false;

    const status = document.querySelector('.ln-mass-remove-status');
    if (status) status.dataset.finalStatus = 'Stopped';

    updateSelectionUI();
    updateRemovalUI();
    state.abortRequested = false;
  }

  function updateSelectionUI() {
    const checkboxes = document.querySelectorAll('.' + SELECTORS.CHECKBOX_CLASS);
    let checkedCount = 0;
    checkboxes.forEach(cb => {
      if (cb.checked) checkedCount++;
    });

    const counter = document.querySelector('.ln-mass-remove-counter');
    if (counter) {
      counter.textContent = `Selected: ${checkedCount}`;
    }

    const actionBtn = document.querySelector('.' + SELECTORS.ACTION_BTN_CLASS);
    if (actionBtn) {
      actionBtn.disabled = (checkedCount === 0) || state.isProcessing;
    }
  }

  function filterNewCard(card) {
    const searchInput = document.querySelector('.' + SELECTORS.SEARCH_CLASS);
    if (!searchInput) return;
    const query = searchInput.value.toLowerCase().trim();
    if (!query) return;

    const name = getCardName(card).toLowerCase();
    const occupation = getCardOccupation(card).toLowerCase();

    if (name.includes(query) || occupation.includes(query)) {
      card.classList.remove('hidden');
    } else {
      card.classList.add('hidden');
    }
  }

  function injectCheckbox(card) {
    if (!isConnectionCard(card)) return;
    markAsCard(card);
    if (card.querySelector('.' + SELECTORS.CHECKBOX_CLASS)) return;

    const wrap = document.createElement('label');
    wrap.className = 'ln-mass-remove-checkbox-wrap';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = SELECTORS.CHECKBOX_CLASS;
    checkbox.setAttribute('aria-label', 'Select connection');

    wrap.appendChild(checkbox);
    card.classList.add('ln-mass-remove-card');
    card.prepend(wrap);
    checkbox.addEventListener('change', updateSelectionUI);
    injectQuickRemoveButton(card);
  }

  function injectQuickRemoveButton(card) {
    if (!isConnectionCard(card)) return;
    if (card.querySelector('.' + SELECTORS.QUICK_BTN_CLASS)) return;

    const overflowBtn = getOverflowButton(card);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = SELECTORS.QUICK_BTN_CLASS;
    btn.setAttribute('aria-label', 'Remove connection');
    btn.title = 'Remove connection';
    btn.innerHTML = QUICK_BTN_ICON;

    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (state.isProcessing) return;
      executeSingleRemoval(card);
    });

    if (overflowBtn && overflowBtn.parentNode) {
      overflowBtn.insertAdjacentElement('afterend', btn);
    } else {
      card.appendChild(btn);
    }
  }

  function executeSingleRemoval(card) {
    if (state.isProcessing || !document.body.contains(card)) return;

    state.abortRequested = false;
    state.isProcessing = true;
    state.isPaused = false;
    state.removedCount = 0;
    state.totalToClean = 1;
    state.activeCard = card;
    state.waitingManualConfirm = false;

    const checkbox = card.querySelector('.' + SELECTORS.CHECKBOX_CLASS);
    if (checkbox) checkbox.checked = true;

    setCardProcessing(card, true);
    updateSelectionUI();
    updateRemovalUI();

    removeSingleCard(card, () => {
      if (state.abortRequested || !state.isProcessing) return;
      if (checkbox) checkbox.checked = false;
      state.removedCount = 1;
      setCardProcessing(card, false);
      state.activeCard = null;
      updateProgressBar();
      updateSelectionUI();
      completeBatchRemoval();
    });
  }

  function injectUI() {
    const existingPanel = document.getElementById(SELECTORS.PANEL_ID);
    if (existingPanel) existingPanel.remove();

    const panel = document.createElement('div');
    panel.id = SELECTORS.PANEL_ID;
    const iconUrl = getIconUrl();
    const logoHtml = iconUrl
      ? `<img class="ln-mass-remove-logo" src="${iconUrl}" alt="" width="22" height="22">`
      : '';

    panel.innerHTML = `
      <div class="ln-mass-remove-header">
        <div class="ln-mass-remove-brand">
          ${logoHtml}
          <h3 class="ln-mass-remove-title">Mass Connection Remover</h3>
        </div>
        <div class="ln-mass-remove-header-actions">
          <span class="ln-mass-remove-counter">Selected: 0</span>
          <button type="button" class="${SELECTORS.HIDE_BTN_CLASS}" aria-label="Hide panel" title="Hide panel">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </button>
        </div>
      </div>
      <div class="${SELECTORS.PANEL_BODY_CLASS}">
      <div class="ln-mass-remove-loading-row">
        <span class="ln-mass-remove-spinner" aria-hidden="true"></span>
        <span class="ln-mass-remove-status">Ready</span>
      </div>
      <label class="ln-mass-remove-option">
        <input type="checkbox" class="${SELECTORS.AUTO_CONFIRM_CLASS}" checked>
        <span>Auto-confirm remove popup</span>
      </label>
      <div class="ln-mass-remove-search-container">
        <input type="text" class="${SELECTORS.SEARCH_CLASS}" placeholder="Search by name or occupation..." aria-label="Search connections">
      </div>
      <div class="ln-mass-remove-controls">
        <button type="button" class="ln-mass-remove-select-all-btn">Select All</button>
        <button type="button" class="ln-mass-remove-deselect-all-btn">Deselect All</button>
      </div>
      <div class="ln-mass-remove-actions">
        <button type="button" class="${SELECTORS.ACTION_BTN_CLASS}" disabled>Remove Selected</button>
        <button type="button" class="${SELECTORS.PAUSE_BTN_CLASS}" disabled>Pause</button>
        <button type="button" class="ln-mass-remove-stop-btn" disabled>Stop</button>
      </div>
      <div class="ln-mass-remove-progress-container">
        <div class="${SELECTORS.PROGRESS_BAR_CLASS}" style="--ln-progress: 0%">0 / 0</div>
      </div>
      </div>
    `;
    document.body.appendChild(panel);
    applyPanelPosition();
    setPanelHidden(state.panelHidden, false);

    findConnectionCards().forEach(card => injectCheckbox(card));
    setupMutationObserver();
    handleSelection();
    setupRemovalControls();
    setupAutoConfirmToggle();
    setupPanelHeaderInteractions();
  }

  function setPanelHidden(hidden, persist) {
    state.panelHidden = hidden;
    const panel = document.getElementById(SELECTORS.PANEL_ID);
    const hideBtn = document.querySelector('.' + SELECTORS.HIDE_BTN_CLASS);
    if (!panel) return;

    panel.classList.toggle('ln-mass-remove-panel--hidden', hidden);
    if (hideBtn) {
      hideBtn.setAttribute('aria-label', hidden ? 'Show panel' : 'Hide panel');
      hideBtn.setAttribute('title', hidden ? 'Show panel' : 'Hide panel');
    }

    if (persist !== false) {
      savePanelHiddenSetting(hidden);
    }
  }

  function setupPanelHeaderInteractions() {
    const panel = document.getElementById(SELECTORS.PANEL_ID);
    const hideBtn = document.querySelector('.' + SELECTORS.HIDE_BTN_CLASS);
    const header = panel ? panel.querySelector('.ln-mass-remove-header') : null;
    const DRAG_THRESHOLD = 4;
    let dragState = null;

    if (hideBtn) {
      hideBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        setPanelHidden(!state.panelHidden);
      });
    }

    if (header) {
      header.addEventListener('click', () => {
        if (headerDragMoved) return;
        if (state.panelHidden) {
          setPanelHidden(false);
        }
      });
    }

    if (!panel || !header) return;

    function onPointerMove(clientX, clientY) {
      if (!dragState) return;

      const dx = clientX - dragState.startX;
      const dy = clientY - dragState.startY;

      if (!dragState.moved) {
        if (Math.abs(dx) + Math.abs(dy) < DRAG_THRESHOLD) return;
        dragState.moved = true;
        panel.classList.add('ln-mass-remove-panel--dragging');
      }

      setPanelPosition(dragState.originLeft + dx, dragState.originTop + dy, false);
    }

    function endDrag() {
      if (!dragState) return;

      if (dragState.moved) {
        headerDragMoved = true;
        setTimeout(() => {
          headerDragMoved = false;
        }, 120);
        savePanelPosition(state.panelPosition);
      }

      dragState = null;
      panel.classList.remove('ln-mass-remove-panel--dragging');
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('touchend', onTouchEnd);
    }

    function onMouseMove(e) {
      onPointerMove(e.clientX, e.clientY);
    }

    function onMouseUp() {
      endDrag();
    }

    function onTouchMove(e) {
      if (!dragState || !e.touches[0]) return;
      e.preventDefault();
      onPointerMove(e.touches[0].clientX, e.touches[0].clientY);
    }

    function onTouchEnd() {
      endDrag();
    }

    function startDrag(clientX, clientY, target) {
      if (hideBtn && hideBtn.contains(target)) return;

      const origin = ensurePanelUsesCoordinates();
      dragState = {
        startX: clientX,
        startY: clientY,
        originLeft: origin.left,
        originTop: origin.top,
        moved: false
      };

      document.addEventListener('mousemove', onMouseMove);
      document.addEventListener('mouseup', onMouseUp);
      document.addEventListener('touchmove', onTouchMove, { passive: false });
      document.addEventListener('touchend', onTouchEnd);
    }

    header.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      startDrag(e.clientX, e.clientY, e.target);
    });

    header.addEventListener('touchstart', (e) => {
      if (!e.touches[0]) return;
      startDrag(e.touches[0].clientX, e.touches[0].clientY, e.target);
    }, { passive: true });

    window.addEventListener('resize', () => {
      if (!state.panelPosition) return;
      setPanelPosition(state.panelPosition.left, state.panelPosition.top, false);
    });
  }

  function setupAutoConfirmToggle() {
    const input = document.querySelector('.' + SELECTORS.AUTO_CONFIRM_CLASS);
    if (!input) return;

    input.checked = state.autoConfirm;
    input.addEventListener('change', () => {
      state.autoConfirm = input.checked;
      saveAutoConfirmSetting(state.autoConfirm);
    });
  }

  function setupRemovalControls() {
    const actionBtn = document.querySelector('.' + SELECTORS.ACTION_BTN_CLASS);
    const pauseBtn = document.querySelector('.' + SELECTORS.PAUSE_BTN_CLASS);
    const stopBtn = document.querySelector('.ln-mass-remove-stop-btn');

    if (actionBtn) {
      actionBtn.addEventListener('click', () => {
        if (!state.isProcessing) executeBatchRemoval();
      });
    }

    if (pauseBtn) {
      pauseBtn.addEventListener('click', () => {
        if (!state.isProcessing) return;
        state.isPaused = !state.isPaused;
        pauseBtn.textContent = state.isPaused ? 'Resume' : 'Pause';
        if (state.isPaused) {
          clearPendingTimeout();
          disconnectConfirmObserver();
          state.waitingManualConfirm = false;
          if (state.activeCard) setCardProcessing(state.activeCard, false);
        } else {
          processNextRemoval();
        }
        updateLoadingStatus();
      });
    }

    if (stopBtn) {
      stopBtn.addEventListener('click', () => {
        if (!state.isProcessing) return;
        stopBatchRemoval();
      });
    }
  }

  function processAddedNode(node) {
    if (!isUiActive || !isConnectionsPage()) return;
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    if (isConnectionCard(node)) {
      injectCheckbox(node);
      filterNewCard(node);
    }
    findConnectionCards().forEach(card => {
      if (node === card || node.contains(card)) {
        injectCheckbox(card);
        filterNewCard(card);
      }
    });
  }

  function setupMutationObserver() {
    if (window.lnMassRemoveObserver) {
      window.lnMassRemoveObserver.disconnect();
    }

    const observer = new MutationObserver((mutations) => {
      if (!isUiActive || !isConnectionsPage()) return;
      mutations.forEach(mutation => {
        mutation.addedNodes.forEach(processAddedNode);
      });
      scheduleCardScan();
    });

    observer.observe(document.body, { childList: true, subtree: true });
    window.lnMassRemoveObserver = observer;
    scheduleCardScan();
  }

  function scheduleCardScan() {
    setTimeout(() => {
      if (!isUiActive || !isConnectionsPage()) return;
      findConnectionCards().forEach(card => {
        injectCheckbox(card);
        filterNewCard(card);
      });
    }, 0);
  }

  function removeInjectedCardUi() {
    document.querySelectorAll('.' + SELECTORS.QUICK_BTN_CLASS).forEach(btn => btn.remove());
    document.querySelectorAll('.ln-mass-remove-checkbox-wrap').forEach(wrap => wrap.remove());
    document.querySelectorAll('.' + SELECTORS.CHECKBOX_CLASS).forEach(cb => {
      if (cb.parentElement && cb.parentElement.classList.contains('ln-mass-remove-checkbox-wrap')) {
        cb.parentElement.remove();
      } else {
        cb.remove();
      }
    });
    document.querySelectorAll('.ln-mass-remove-card').forEach(card => {
      card.classList.remove('ln-mass-remove-card', 'ln-mass-remove-card--processing', 'hidden');
    });
  }

  function isConnectionRemovedToast(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
    if (el.closest('#' + SELECTORS.PANEL_ID)) return false;
    const text = normalizeText(el.textContent);
    return text.includes('connection removed');
  }

  function findToastRoot(el) {
    if (!el) return null;
    return el.closest(
      '.artdeco-toast-item, .artdeco-toast, [data-test-artdeco-toast-item-type], ' +
      '[role="alert"], [role="status"], .msg-s-message-list-content, .artdeco-toasts'
    ) || el;
  }

  function dismissConnectionRemovedToasts() {
    if (!isUiActive || !isConnectionsPage()) return;

    const selectors = [
      '.artdeco-toast-item',
      '.artdeco-toast',
      '[data-test-artdeco-toast-item-type]',
      '[role="alert"]',
      '[role="status"]'
    ];

    const seen = new Set();
    selectors.forEach(sel => {
      document.querySelectorAll(sel).forEach(el => {
        if (!isConnectionRemovedToast(el)) return;
        const root = findToastRoot(el);
        if (!root || seen.has(root)) return;
        seen.add(root);

        hideAndDismissToast(root);
      });
    });

    // Fallback: walk likely toast containers for the exact copy.
    document.querySelectorAll('p, span, div, h2, h3').forEach(el => {
      if (normalizeText(el.textContent) !== 'connection removed.') return;
      if (el.children && el.children.length > 2) return;
      const root = findToastRoot(el) || el.parentElement;
      if (!root || root.closest('#' + SELECTORS.PANEL_ID)) return;
      hideAndDismissToast(root);
    });
  }

  function hideAndDismissToast(root) {
    if (!root) return;
    root.classList.add('ln-mass-remove-hide-toast');

    let dismissBtn = root.querySelector('button.artdeco-toast-item__dismiss');
    if (!dismissBtn) {
      for (const btn of root.querySelectorAll('button')) {
        const aria = normalizeText(btn.getAttribute('aria-label'));
        if (aria.includes('dismiss') || aria.includes('close')) {
          dismissBtn = btn;
          break;
        }
      }
    }
    if (dismissBtn) {
      try { dismissBtn.click(); } catch (e) { /* ignore */ }
    }
    try { root.remove(); } catch (e) { /* ignore */ }
  }

  function setupToastDismisser() {
    if (toastObserver) {
      toastObserver.disconnect();
      toastObserver = null;
    }

    dismissConnectionRemovedToasts();

    toastObserver = new MutationObserver(() => {
      dismissConnectionRemovedToasts();
    });
    toastObserver.observe(document.body, { childList: true, subtree: true });
  }

  function teardownToastDismisser() {
    if (toastObserver) {
      toastObserver.disconnect();
      toastObserver = null;
    }
  }

  function deactivateExtension() {
    if (typeof stopBatchRemoval === 'function' && state.isProcessing) {
      try { stopBatchRemoval(); } catch (e) { /* ignore */ }
    }

    clearPendingTimeout();
    disconnectConfirmObserver();
    teardownToastDismisser();

    if (window.lnMassRemoveObserver) {
      window.lnMassRemoveObserver.disconnect();
      window.lnMassRemoveObserver = null;
    }

    const panel = document.getElementById(SELECTORS.PANEL_ID);
    if (panel) panel.remove();

    removeInjectedCardUi();
    isUiActive = false;
  }

  function activateExtension() {
    if (!isConnectionsPage()) {
      deactivateExtension();
      return;
    }
    if (isUiActive && document.getElementById(SELECTORS.PANEL_ID)) {
      scheduleCardScan();
      setupToastDismisser();
      return;
    }
    loadSettings(() => {
      if (!isConnectionsPage()) return;
      injectUI();
      isUiActive = true;
      setupToastDismisser();
    });
  }

  function syncExtensionToRoute() {
    const path = window.location.pathname || '';
    if (path === lastSeenPathname && isUiActive === isConnectionsPage()) {
      // Still re-check activation if we somehow lost the panel on the connections page.
      if (isConnectionsPage() && !document.getElementById(SELECTORS.PANEL_ID)) {
        activateExtension();
      }
      return;
    }
    lastSeenPathname = path;

    if (isConnectionsPage()) {
      activateExtension();
    } else {
      deactivateExtension();
    }
  }

  function setupRouteWatcher() {
    if (routeWatchInstalled) return;
    routeWatchInstalled = true;

    const notify = () => syncExtensionToRoute();

    window.addEventListener('popstate', notify);
    window.addEventListener('hashchange', notify);

    const originalPushState = history.pushState;
    const originalReplaceState = history.replaceState;

    history.pushState = function () {
      const result = originalPushState.apply(this, arguments);
      notify();
      return result;
    };

    history.replaceState = function () {
      const result = originalReplaceState.apply(this, arguments);
      notify();
      return result;
    };

    // LinkedIn sometimes updates the URL without going through history methods we wrapped.
    setInterval(notify, 1000);
  }

  function handleSelection() {
    const selectAllBtn = document.querySelector('.ln-mass-remove-select-all-btn');
    const deselectAllBtn = document.querySelector('.ln-mass-remove-deselect-all-btn');
    const searchInput = document.querySelector('.' + SELECTORS.SEARCH_CLASS);

    if (selectAllBtn) {
      selectAllBtn.addEventListener('click', () => {
        findConnectionCards().forEach(card => {
          if (!card.classList.contains('hidden')) {
            const cb = card.querySelector('.' + SELECTORS.CHECKBOX_CLASS);
            if (cb) cb.checked = true;
          }
        });
        updateSelectionUI();
      });
    }

    if (deselectAllBtn) {
      deselectAllBtn.addEventListener('click', () => {
        findConnectionCards().forEach(card => {
          if (!card.classList.contains('hidden')) {
            const cb = card.querySelector('.' + SELECTORS.CHECKBOX_CLASS);
            if (cb) cb.checked = false;
          }
        });
        updateSelectionUI();
      });
    }

    if (searchInput) {
      searchInput.addEventListener('input', () => {
        const query = searchInput.value.toLowerCase().trim();
        findConnectionCards().forEach(card => {
          const name = getCardName(card).toLowerCase();
          const occupation = getCardOccupation(card).toLowerCase();
          if (name.includes(query) || occupation.includes(query)) {
            card.classList.remove('hidden');
          } else {
            card.classList.add('hidden');
          }
        });
      });
    }
  }

  function executeBatchRemoval() {
    const selected = getSelectedCards();
    if (selected.length === 0 || state.isProcessing) return;

    state.abortRequested = false;
    state.isProcessing = true;
    state.isPaused = false;
    state.removedCount = 0;
    state.totalToClean = selected.length;
    state.waitingManualConfirm = false;

    updateRemovalUI();
    processNextRemoval();
  }

  function completeBatchRemoval() {
    clearPendingTimeout();
    disconnectConfirmObserver();
    state.waitingManualConfirm = false;
    if (state.activeCard) {
      setCardProcessing(state.activeCard, false);
      state.activeCard = null;
    }
    state.isProcessing = false;
    state.isPaused = false;
    state.abortRequested = false;
    updateSelectionUI();
    updateRemovalUI();
  }

  function processNextRemoval() {
    if (state.isPaused || !state.isProcessing || state.abortRequested) return;

    if (state.removedCount >= state.totalToClean) {
      completeBatchRemoval();
      return;
    }

    const selectedCards = getSelectedCards();
    if (selectedCards.length === 0) {
      completeBatchRemoval();
      return;
    }

    const card = selectedCards[0];
    state.activeCard = card;
    setCardProcessing(card, true);

    if (!document.body.contains(card)) {
      state.removedCount++;
      updateProgressBar();
      processNextRemoval();
      return;
    }

    // If a confirm dialog is already open (e.g. after pause), finish it first.
    if (state.autoConfirm && findConfirmButton()) {
      autoConfirmRemoval(card, (success) => {
        if (state.abortRequested || !state.isProcessing) return;
        finishCardRemoval(card, success);
      });
      return;
    }

    removeSingleCard(card, (success) => {
      if (state.abortRequested || !state.isProcessing) return;
      finishCardRemoval(card, success);
    });
  }

  function finishCardRemoval(card, success) {
    const checkbox = card.querySelector('.' + SELECTORS.CHECKBOX_CLASS);
    if (checkbox) checkbox.checked = false;

    setCardProcessing(card, false);
    if (state.activeCard === card) state.activeCard = null;

    state.removedCount++;
    updateProgressBar();
    updateSelectionUI();
    dismissConnectionRemovedToasts();

    if (state.removedCount >= state.totalToClean || getSelectedCards().length === 0) {
      completeBatchRemoval();
    } else if (!state.isPaused && state.isProcessing) {
      const interDelay = getRandomDelay(2000, 3000);
      state.pendingTimeout = setTimeout(() => processNextRemoval(), interDelay);
    }
  }

  function hasOpenConfirmDialog() {
    return !!findConfirmButton();
  }

  function autoConfirmRemoval(card, callback) {
    let settled = false;
    let clicked = false;

    const finish = (success) => {
      if (settled) return;
      settled = true;
      disconnectConfirmObserver();
      if (state.abortRequested || !state.isProcessing) return;
      callback(success);
    };

    const tryConfirmClick = () => {
      if (settled || state.abortRequested || !state.isProcessing || state.isPaused) return false;
      const confirmBtn = findConfirmButton();
      if (!confirmBtn) return false;

      clickElement(confirmBtn);
      clicked = true;
      clearPendingTimeout();

      // Mock / fast DOM updates remove the card synchronously.
      if (!document.body.contains(card)) {
        finish(true);
        return true;
      }

      // LinkedIn sometimes ignores the first synthetic click — retry once.
      state.pendingTimeout = setTimeout(() => {
        if (settled || state.abortRequested || !state.isProcessing) return;
        if (!document.body.contains(card)) {
          finish(true);
          return;
        }
        const again = findConfirmButton();
        if (again) clickElement(again);
        state.pendingTimeout = setTimeout(() => {
          finish(!document.body.contains(card));
        }, STEP_DELAY);
      }, 400);
      return true;
    };

    disconnectConfirmObserver();
    state.confirmObserver = new MutationObserver(() => {
      if (!clicked) tryConfirmClick();
    });
    state.confirmObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true
    });

    // Dialog may already be present.
    if (tryConfirmClick()) return;

    pollForElement(
      findConfirmButton,
      () => {
        tryConfirmClick();
      },
      () => finish(false),
      0,
      50,
      150
    );
  }

  function waitForManualConfirm(card, callback) {
    state.waitingManualConfirm = true;
    updateLoadingStatus();

    const poll = (attempt) => {
      if (state.abortRequested || !state.isProcessing) return;

      if (state.isPaused) {
        state.pendingTimeout = setTimeout(() => poll(attempt), 300);
        return;
      }

      if (!document.body.contains(card)) {
        state.waitingManualConfirm = false;
        updateLoadingStatus();
        callback(true);
        return;
      }

      if (attempt > 8 && !hasOpenConfirmDialog()) {
        state.waitingManualConfirm = false;
        updateLoadingStatus();
        callback(false);
        return;
      }

      if (attempt >= 200) {
        state.waitingManualConfirm = false;
        updateLoadingStatus();
        callback(false);
        return;
      }

      state.pendingTimeout = setTimeout(() => poll(attempt + 1), 300);
    };

    poll(0);
  }

  function afterRemoveMenuClicked(card, callback) {
    // Wait briefly for LinkedIn's confirm dialog to mount, then auto-click or wait manually.
    state.pendingTimeout = setTimeout(() => {
      if (state.abortRequested || !state.isProcessing || state.isPaused) return;
      if (state.autoConfirm) {
        autoConfirmRemoval(card, callback);
      } else {
        waitForManualConfirm(card, callback);
      }
    }, CONFIRM_DELAY);
  }

  function removeSingleCard(card, callback) {
    const overflowBtn = getOverflowButton(card);
    if (!overflowBtn) {
      callback(false);
      return;
    }

    clickElement(overflowBtn);

    state.pendingTimeout = setTimeout(() => {
      pollForElement(
        findRemoveMenuItem,
        (removeItem) => {
          clickElement(removeItem);
          afterRemoveMenuClicked(card, callback);
        },
        () => callback(false),
        0,
        25,
        200
      );
    }, STEP_DELAY);
  }

  if (typeof module !== 'undefined' && typeof require !== 'undefined') {
    try {
      const fs = require('fs');
      const path = require('path');
      const cssContent = fs.readFileSync(path.join(__dirname, 'content.css'), 'utf8');
      const style = document.createElement('style');
      style.textContent = cssContent;
      document.head.appendChild(style);
    } catch (e) {
      console.warn('Failed to load CSS in test environment:', e);
    }
  }

  setupRouteWatcher();
  syncExtensionToRoute();
})();
