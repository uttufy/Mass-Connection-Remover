/**
 * @jest-environment jsdom
 */

const fs = require('fs');
const path = require('path');

const htmlContent = fs.readFileSync(path.join(__dirname, 'mock-linkedin.html'), 'utf8');
const mockScriptMatch = htmlContent.match(/<script>([\s\S]*?)<\/script>/);
const mockInteractionScript = mockScriptMatch ? mockScriptMatch[1] : '';

describe('LinkedIn Mass Connection Remover E2E Tests', () => {
  beforeEach(() => {
    // Reset modules and timers
    jest.resetModules();
    jest.useFakeTimers();

    // Content script only activates on the LinkedIn connections route
    window.history.replaceState({}, '', '/mynetwork/invite-connect/connections/');
    
    // Setup mock DOM
    document.documentElement.innerHTML = htmlContent;

    // Execute embedded mock LinkedIn interaction handlers
    if (mockInteractionScript) {
      // eslint-disable-next-line no-eval
      eval(mockInteractionScript);
    }

    // Set up mock chrome runtime object
    global.chrome = {
      runtime: {
        id: 'test-extension-id',
        sendMessage: jest.fn(),
        getURL: jest.fn((path) => `chrome-extension://test/${path}`),
        onMessage: {
          addListener: jest.fn(),
          removeListener: jest.fn()
        }
      },
      storage: {
        local: {
          get: jest.fn((keys, cb) => cb({
            lnAutoConfirmPopup: true,
            lnPanelHidden: false,
            lnPanelPosition: null
          })),
          set: jest.fn((values, cb) => { if (cb) cb(); })
        }
      }
    };

    // Require content.js dynamically so it binds to the current DOM
    require('../content/content.js');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  // TIER 1: FEATURE COVERAGE
  describe('Tier 1: Feature Coverage', () => {
    
    describe('DOM Injection', () => {
      test('1. Checkboxes are injected beside connection list items', () => {
        const cards = document.querySelectorAll('.mn-connection-card');
        expect(cards.length).toBeGreaterThan(0);
        cards.forEach(card => {
          const checkbox = card.querySelector('.ln-mass-remove-checkbox');
          expect(checkbox).not.toBeNull();
          expect(checkbox.tagName).toBe('INPUT');
          expect(checkbox.type).toBe('checkbox');
        });
      });

      test('2. Checkbox elements have class ln-mass-remove-checkbox', () => {
        const checkboxes = document.querySelectorAll('.ln-mass-remove-checkbox');
        expect(checkboxes.length).toBeGreaterThan(0);
        checkboxes.forEach(cb => {
          expect(cb.classList.contains('ln-mass-remove-checkbox')).toBe(true);
        });
      });

      test('3. Floating control panel ln-mass-remove-panel is visible', () => {
        const panel = document.getElementById('ln-mass-remove-panel');
        expect(panel).not.toBeNull();
        expect(document.body.contains(panel)).toBe(true);
      });

      test('4. Control panel contains Search input, Action button, Pause/Resume button, and Select/Deselect All buttons', () => {
        const panel = document.getElementById('ln-mass-remove-panel');
        expect(panel).not.toBeNull();
        
        const searchInput = panel.querySelector('.ln-mass-remove-search');
        const actionBtn = panel.querySelector('.ln-mass-remove-action-btn');
        const pauseBtn = panel.querySelector('.ln-mass-remove-pause-btn');
        const selectAllBtn = panel.querySelector('.ln-mass-remove-select-all-btn');
        const deselectAllBtn = panel.querySelector('.ln-mass-remove-deselect-all-btn');

        expect(searchInput).not.toBeNull();
        expect(actionBtn).not.toBeNull();
        expect(pauseBtn).not.toBeNull();
        expect(selectAllBtn).not.toBeNull();
        expect(deselectAllBtn).not.toBeNull();
      });

      test('5. Control panel progress bar container is present', () => {
        const panel = document.getElementById('ln-mass-remove-panel');
        expect(panel).not.toBeNull();
        const progressBar = panel.querySelector('.ln-mass-remove-progress-bar');
        expect(progressBar).not.toBeNull();
      });
    });

    describe('Selection & Control', () => {
      test('6. "Select All" selects all visible connections', () => {
        const selectAllBtn = document.querySelector('.ln-mass-remove-select-all-btn');
        expect(selectAllBtn).not.toBeNull();
        selectAllBtn.click();

        const checkboxes = document.querySelectorAll('.ln-mass-remove-checkbox');
        expect(checkboxes.length).toBeGreaterThan(0);
        checkboxes.forEach(cb => {
          expect(cb.checked).toBe(true);
        });
      });

      test('7. "Deselect All" deselects all visible connections', () => {
        const selectAllBtn = document.querySelector('.ln-mass-remove-select-all-btn');
        const deselectAllBtn = document.querySelector('.ln-mass-remove-deselect-all-btn');
        expect(selectAllBtn).not.toBeNull();
        expect(deselectAllBtn).not.toBeNull();

        selectAllBtn.click();
        deselectAllBtn.click();

        const checkboxes = document.querySelectorAll('.ln-mass-remove-checkbox');
        checkboxes.forEach(cb => {
          expect(cb.checked).toBe(false);
        });
      });

      test('8. Individual checkbox toggle works', () => {
        const checkbox = document.querySelector('.ln-mass-remove-checkbox');
        expect(checkbox).not.toBeNull();
        
        checkbox.click();
        expect(checkbox.checked).toBe(true);
        
        checkbox.click();
        expect(checkbox.checked).toBe(false);
      });

      test('9. Selection counter updates correctly', () => {
        const selectAllBtn = document.querySelector('.ln-mass-remove-select-all-btn');
        const counter = document.querySelector('.ln-mass-remove-counter');
        expect(selectAllBtn).not.toBeNull();
        expect(counter).not.toBeNull();

        expect(counter.textContent).toContain('0');
        selectAllBtn.click();
        expect(counter.textContent).toContain('20');
      });

      test('10. Action button is enabled only when >=1 connection is selected', () => {
        const actionBtn = document.querySelector('.ln-mass-remove-action-btn');
        expect(actionBtn).not.toBeNull();
        expect(actionBtn.disabled).toBe(true);

        const checkbox = document.querySelector('.ln-mass-remove-checkbox');
        checkbox.click();
        expect(actionBtn.disabled).toBe(false);

        checkbox.click();
        expect(actionBtn.disabled).toBe(true);
      });
    });

    describe('Search & Filter', () => {
      test('11. Search input filters cards by name', () => {
        const searchInput = document.querySelector('.ln-mass-remove-search');
        expect(searchInput).not.toBeNull();

        searchInput.value = 'Alice';
        searchInput.dispatchEvent(new Event('input'));

        const cards = document.querySelectorAll('.mn-connection-card');
        const visibleCards = Array.from(cards).filter(card => !card.classList.contains('hidden'));
        expect(visibleCards.length).toBe(1);
        expect(visibleCards[0].textContent).toContain('Alice Smith');
      });

      test('12. Search input filters cards by headline/occupation', () => {
        const searchInput = document.querySelector('.ln-mass-remove-search');
        expect(searchInput).not.toBeNull();

        searchInput.value = 'Recruiter';
        searchInput.dispatchEvent(new Event('input'));

        const cards = document.querySelectorAll('.mn-connection-card');
        const visibleCards = Array.from(cards).filter(card => !card.classList.contains('hidden'));
        expect(visibleCards.length).toBe(5);
      });

      test('13. Non-matching cards are hidden', () => {
        const searchInput = document.querySelector('.ln-mass-remove-search');
        expect(searchInput).not.toBeNull();

        searchInput.value = 'Alice';
        searchInput.dispatchEvent(new Event('input'));

        const cards = document.querySelectorAll('.mn-connection-card');
        cards.forEach(card => {
          const name = card.querySelector('.mn-connection-card__name').textContent;
          if (name.includes('Alice')) {
            expect(card.classList.contains('hidden')).toBe(false);
          } else {
            expect(card.classList.contains('hidden')).toBe(true);
          }
        });
      });

      test('14. Clearing search restores visibility', () => {
        const searchInput = document.querySelector('.ln-mass-remove-search');
        expect(searchInput).not.toBeNull();

        searchInput.value = 'Alice';
        searchInput.dispatchEvent(new Event('input'));
        
        searchInput.value = '';
        searchInput.dispatchEvent(new Event('input'));

        const cards = document.querySelectorAll('.mn-connection-card');
        const hiddenCards = Array.from(cards).filter(card => card.classList.contains('hidden'));
        expect(hiddenCards.length).toBe(0);
      });

      test('15. Dynamic name matching works case-insensitively', () => {
        const searchInput = document.querySelector('.ln-mass-remove-search');
        expect(searchInput).not.toBeNull();

        searchInput.value = 'alice';
        searchInput.dispatchEvent(new Event('input'));

        const cards = document.querySelectorAll('.mn-connection-card');
        const visibleCards = Array.from(cards).filter(card => !card.classList.contains('hidden'));
        expect(visibleCards.length).toBe(1);
        expect(visibleCards[0].textContent).toContain('Alice Smith');
      });
    });

    describe('Batch Removal', () => {
      test('16. Clicking "Remove Selected" triggers action', () => {
        const checkbox = document.querySelector('.ln-mass-remove-checkbox');
        checkbox.click();
        
        const actionBtn = document.querySelector('.ln-mass-remove-action-btn');
        actionBtn.click();

        expect(actionBtn.disabled).toBe(true);
      });

      test('17. First step clicks 3-dots button', () => {
        const checkbox = document.querySelector('.ln-mass-remove-checkbox');
        checkbox.click();
        
        const actionBtn = document.querySelector('.ln-mass-remove-action-btn');
        actionBtn.click();

        const dropdown = document.querySelector('.mn-connection-card__dropdown-option');
        expect(dropdown).not.toBeNull();
        expect(dropdown.textContent).toBe('Remove connection');
      });

      test('18. Second step clicks "Remove connection" dropdown option', () => {
        const checkbox = document.querySelector('.ln-mass-remove-checkbox');
        checkbox.click();
        
        const actionBtn = document.querySelector('.ln-mass-remove-action-btn');
        actionBtn.click();

        jest.advanceTimersByTime(1000);

        const modal = document.querySelector('.artdeco-modal');
        expect(modal).not.toBeNull();
        const confirmBtn = modal.querySelector('.artdeco-modal__confirm-btn');
        expect(confirmBtn).not.toBeNull();
        expect(confirmBtn.textContent).toBe('Remove');
      });

      test('19. Third step clicks confirm button in modal', () => {
        const checkbox = document.querySelector('.ln-mass-remove-checkbox');
        checkbox.click();
        
        const actionBtn = document.querySelector('.ln-mass-remove-action-btn');
        actionBtn.click();

        jest.advanceTimersByTime(2000);

        expect(document.querySelector('.artdeco-modal')).toBeNull();
      });

      test('20. Target card is removed from DOM', () => {
        const card = document.querySelector('.mn-connection-card');
        const cardId = card.id;
        
        const checkbox = card.querySelector('.ln-mass-remove-checkbox');
        checkbox.click();
        
        const actionBtn = document.querySelector('.ln-mass-remove-action-btn');
        actionBtn.click();

        jest.advanceTimersByTime(3000);

        expect(document.getElementById(cardId)).toBeNull();
      });
    });

    describe('Execution Controls & Safety', () => {
      test('21. Randomized delay defaults to 2-5 seconds', () => {
        const card = document.querySelector('.mn-connection-card');
        card.querySelector('.ln-mass-remove-checkbox').click();
        
        const actionBtn = document.querySelector('.ln-mass-remove-action-btn');
        actionBtn.click();

        jest.advanceTimersByTime(1900);
        expect(document.getElementById(card.id)).not.toBeNull();

        jest.advanceTimersByTime(3200);
        expect(document.getElementById(card.id)).toBeNull();
      });

      test('22. "Pause" halts the removal sequence', () => {
        const checkboxes = document.querySelectorAll('.ln-mass-remove-checkbox');
        checkboxes[0].click();
        checkboxes[1].click();

        const actionBtn = document.querySelector('.ln-mass-remove-action-btn');
        actionBtn.click();

        const pauseBtn = document.querySelector('.ln-mass-remove-pause-btn');
        pauseBtn.click();

        jest.advanceTimersByTime(10000);
        expect(document.getElementById(checkboxes[0].closest('.mn-connection-card').id)).not.toBeNull();
        expect(document.getElementById(checkboxes[1].closest('.mn-connection-card').id)).not.toBeNull();
      });

      test('23. "Resume" restarts the removal sequence', () => {
        const checkboxes = document.querySelectorAll('.ln-mass-remove-checkbox');
        checkboxes[0].click();

        const actionBtn = document.querySelector('.ln-mass-remove-action-btn');
        actionBtn.click();

        const pauseBtn = document.querySelector('.ln-mass-remove-pause-btn');
        pauseBtn.click();

        pauseBtn.click(); // Resume

        jest.advanceTimersByTime(5000);
        expect(document.getElementById(checkboxes[0].closest('.mn-connection-card').id)).toBeNull();
      });

      test('24. Progress bar displays correct counts', () => {
        const checkboxes = document.querySelectorAll('.ln-mass-remove-checkbox');
        checkboxes[0].click();
        checkboxes[1].click();

        const actionBtn = document.querySelector('.ln-mass-remove-action-btn');
        actionBtn.click();

        const progressBar = document.querySelector('.ln-mass-remove-progress-bar');
        expect(progressBar.textContent).toContain('0 / 2');

        jest.advanceTimersByTime(5000);
        expect(progressBar.textContent).toContain('1 / 2');

        jest.advanceTimersByTime(5000);
        expect(progressBar.textContent).toContain('2 / 2');
      });

      test('25. Control panel UI updates states (e.g. button labels)', () => {
        const pauseBtn = document.querySelector('.ln-mass-remove-pause-btn');
        const checkboxes = document.querySelectorAll('.ln-mass-remove-checkbox');
        checkboxes[0].click();

        const actionBtn = document.querySelector('.ln-mass-remove-action-btn');
        actionBtn.click();

        expect(pauseBtn.textContent).toBe('Pause');
        pauseBtn.click();
        expect(pauseBtn.textContent).toBe('Resume');
      });
    });
  });

  // TIER 2: BOUNDARY & CORNER CASES
  describe('Tier 2: Boundary & Corner Cases', () => {

    describe('DOM Injection', () => {
      test('26. No duplicate checkboxes injected on re-run', () => {
        // Re-inject/run content script
        require('../content/content.js');
        const cards = document.querySelectorAll('.mn-connection-card');
        cards.forEach(card => {
          const checkboxes = card.querySelectorAll('.ln-mass-remove-checkbox');
          expect(checkboxes.length).toBe(1);
        });
      });

      test('27. Gracefully handles missing name/occupation fields on connection cards', () => {
        const card = document.querySelector('.mn-connection-card');
        const nameEl = card.querySelector('.mn-connection-card__name');
        if (nameEl) nameEl.remove();
        const occEl = card.querySelector('.mn-connection-card__occupation');
        if (occEl) occEl.remove();

        require('../content/content.js');
        expect(card.querySelector('.ln-mass-remove-checkbox')).not.toBeNull();
      });

      test('28. Panel does not overflow layout boundaries', () => {
        const panel = document.getElementById('ln-mass-remove-panel');
        expect(panel).not.toBeNull();
        const styles = window.getComputedStyle(panel);
        expect(styles.position).toBe('fixed');
        expect(styles.bottom || styles.top).toBeDefined();
        expect(styles.right || styles.left).toBeDefined();
      });

      test('29. Buttons remain disabled if no connection cards are present in DOM', () => {
        document.querySelectorAll('.mn-connection-card').forEach(el => el.remove());
        jest.resetModules();
        require('../content/content.js');
        
        const actionBtn = document.querySelector('.ln-mass-remove-action-btn');
        expect(actionBtn.disabled).toBe(true);
      });

      test('30. Detects and injects checkboxes on newly added cards (dynamic loading)', () => {
        const newCard = document.createElement('div');
        newCard.className = 'mn-connection-card';
        newCard.id = 'card-new';
        newCard.innerHTML = `
          <div class="mn-connection-card__name">New Guy</div>
          <div class="mn-connection-card__occupation">Software Engineer</div>
          <button class="mn-connection-card__action-btn">...</button>
        `;
        document.getElementById('connections-container').appendChild(newCard);
        
        jest.runOnlyPendingTimers();
        expect(newCard.querySelector('.ln-mass-remove-checkbox')).not.toBeNull();
      });
    });

    describe('Selection & Control', () => {
      test('31. "Select All" when all selected does not crash or double-count', () => {
        const selectAllBtn = document.querySelector('.ln-mass-remove-select-all-btn');
        const counter = document.querySelector('.ln-mass-remove-counter');
        
        selectAllBtn.click();
        selectAllBtn.click();
        
        expect(counter.textContent).toContain('20');
      });

      test('32. "Deselect All" when none selected does not crash', () => {
        const deselectAllBtn = document.querySelector('.ln-mass-remove-deselect-all-btn');
        const counter = document.querySelector('.ln-mass-remove-counter');
        
        deselectAllBtn.click();
        expect(counter.textContent).toContain('0');
      });

      test('33. Multi-toggle updates selection and counts correctly', () => {
        const checkboxes = document.querySelectorAll('.ln-mass-remove-checkbox');
        const counter = document.querySelector('.ln-mass-remove-counter');
        
        checkboxes[0].click();
        checkboxes[1].click();
        checkboxes[0].click();
        
        expect(counter.textContent).toContain('1');
      });

      test('34. Selection works when some cards are hidden', () => {
        const searchInput = document.querySelector('.ln-mass-remove-search');
        searchInput.value = 'Alice';
        searchInput.dispatchEvent(new Event('input'));
        
        const aliceCard = document.getElementById('card-1');
        const cb = aliceCard.querySelector('.ln-mass-remove-checkbox');
        cb.click();
        
        const counter = document.querySelector('.ln-mass-remove-counter');
        expect(counter.textContent).toContain('1');
      });

      test('35. Selection state is cleared upon successful removal', () => {
        const checkbox = document.querySelector('.ln-mass-remove-checkbox');
        checkbox.click();
        
        const actionBtn = document.querySelector('.ln-mass-remove-action-btn');
        actionBtn.click();
        
        jest.advanceTimersByTime(5000);
        
        const counter = document.querySelector('.ln-mass-remove-counter');
        expect(counter.textContent).toContain('0');
      });
    });

    describe('Search & Filter', () => {
      test('36. Search query with regex special characters does not crash', () => {
        const searchInput = document.querySelector('.ln-mass-remove-search');
        searchInput.value = '.*+?^${}()|[]\\';
        
        expect(() => {
          searchInput.dispatchEvent(new Event('input'));
        }).not.toThrow();
      });

      test('37. Long search query with no matches handles empty state', () => {
        const searchInput = document.querySelector('.ln-mass-remove-search');
        searchInput.value = 'thisisaverylongsearchquerythatmatchesnothingatall';
        searchInput.dispatchEvent(new Event('input'));
        
        const visibleCards = Array.from(document.querySelectorAll('.mn-connection-card'))
          .filter(card => !card.classList.contains('hidden'));
        expect(visibleCards.length).toBe(0);
      });

      test('38. "Select All" does not select hidden cards', () => {
        const searchInput = document.querySelector('.ln-mass-remove-search');
        searchInput.value = 'Alice';
        searchInput.dispatchEvent(new Event('input'));
        
        const selectAllBtn = document.querySelector('.ln-mass-remove-select-all-btn');
        selectAllBtn.click();
        
        const checkboxes = document.querySelectorAll('.ln-mass-remove-checkbox');
        const checkedBoxes = Array.from(checkboxes).filter(cb => cb.checked);
        expect(checkedBoxes.length).toBe(1);
      });

      test('39. Filtering does not clear existing selections of now-hidden cards', () => {
        const checkboxes = document.querySelectorAll('.ln-mass-remove-checkbox');
        checkboxes[0].click(); // select Alice
        
        const searchInput = document.querySelector('.ln-mass-remove-search');
        searchInput.value = 'Bob'; // Hide Alice
        searchInput.dispatchEvent(new Event('input'));
        
        const counter = document.querySelector('.ln-mass-remove-counter');
        expect(counter.textContent).toContain('1');
      });

      test('40. Dynamic/new cards are filtered if search is active', () => {
        const searchInput = document.querySelector('.ln-mass-remove-search');
        searchInput.value = 'Alice';
        searchInput.dispatchEvent(new Event('input'));
        
        const newCard = document.createElement('div');
        newCard.className = 'mn-connection-card';
        newCard.innerHTML = `
          <div class="mn-connection-card__name">Bob Newbie</div>
          <div class="mn-connection-card__occupation">Engineer</div>
          <button class="mn-connection-card__action-btn">...</button>
        `;
        document.getElementById('connections-container').appendChild(newCard);
        
        jest.runOnlyPendingTimers();
        expect(newCard.classList.contains('hidden')).toBe(true);
      });
    });

    describe('Batch Removal', () => {
      test('41. Skips card gracefully if 3-dots menu is missing', () => {
        const card = document.querySelector('.mn-connection-card');
        const actionBtn = card.querySelector('.mn-connection-card__action-btn');
        if (actionBtn) actionBtn.remove();
        
        card.querySelector('.ln-mass-remove-checkbox').click();
        
        const removeBtn = document.querySelector('.ln-mass-remove-action-btn');
        removeBtn.click();
        
        expect(() => {
          jest.advanceTimersByTime(5000);
        }).not.toThrow();
        expect(document.getElementById(card.id)).not.toBeNull();
      });

      test('42. Handles missing "Remove connection" dropdown option without crashing', () => {
        const card = document.querySelector('.mn-connection-card');
        card.querySelector('.ln-mass-remove-checkbox').click();
        
        const observer = new MutationObserver(() => {
          const dropdown = document.querySelector('.mn-connection-card__dropdown-option');
          if (dropdown) dropdown.remove();
        });
        observer.observe(document.body, { childList: true, subtree: true });
        
        const removeBtn = document.querySelector('.ln-mass-remove-action-btn');
        removeBtn.click();
        
        expect(() => {
          jest.advanceTimersByTime(5000);
        }).not.toThrow();
        observer.disconnect();
      });

      test('43. Handles missing confirm button in modal without crashing', () => {
        const card = document.querySelector('.mn-connection-card');
        card.querySelector('.ln-mass-remove-checkbox').click();
        
        const observer = new MutationObserver(() => {
          const btn = document.querySelector('.artdeco-modal__confirm-btn');
          if (btn) btn.remove();
        });
        observer.observe(document.body, { childList: true, subtree: true });
        
        const removeBtn = document.querySelector('.ln-mass-remove-action-btn');
        removeBtn.click();
        
        expect(() => {
          jest.advanceTimersByTime(5000);
        }).not.toThrow();
        observer.disconnect();
      });

      test('44. Aborts removal if modal confirmation is rejected or closed', () => {
        const card = document.querySelector('.mn-connection-card');
        card.querySelector('.ln-mass-remove-checkbox').click();
        
        const removeBtn = document.querySelector('.ln-mass-remove-action-btn');
        removeBtn.click();
        
        jest.advanceTimersByTime(1000);
        
        const cancelBtn = document.querySelector('.artdeco-modal__cancel-btn');
        expect(cancelBtn).not.toBeNull();
        cancelBtn.click();
        
        jest.advanceTimersByTime(5000);
        expect(document.getElementById(card.id)).not.toBeNull();
      });

      test('45. Sequential execution (never runs parallel removals)', () => {
        const checkboxes = document.querySelectorAll('.ln-mass-remove-checkbox');
        checkboxes[0].click();
        checkboxes[1].click();
        
        const removeBtn = document.querySelector('.ln-mass-remove-action-btn');
        removeBtn.click();
        
        jest.advanceTimersByTime(500);
        const modals = document.querySelectorAll('.artdeco-modal');
        expect(modals.length).toBeLessThanOrEqual(1);
        
        jest.advanceTimersByTime(2500);
        const modals2 = document.querySelectorAll('.artdeco-modal');
        expect(modals2.length).toBeLessThanOrEqual(1);
      });
    });

    describe('Execution Controls & Safety', () => {
      test('46. Pausing during active timeout cancels pending timeout', () => {
        const checkbox = document.querySelector('.ln-mass-remove-checkbox');
        checkbox.click();
        
        const removeBtn = document.querySelector('.ln-mass-remove-action-btn');
        removeBtn.click();
        
        jest.advanceTimersByTime(500);
        const pauseBtn = document.querySelector('.ln-mass-remove-pause-btn');
        pauseBtn.click();
        
        jest.advanceTimersByTime(5000);
        expect(document.getElementById(checkbox.closest('.mn-connection-card').id)).not.toBeNull();
      });

      test('47. Resuming schedules next removal correctly', () => {
        const card = document.querySelector('.mn-connection-card');
        card.querySelector('.ln-mass-remove-checkbox').click();
        
        const removeBtn = document.querySelector('.ln-mass-remove-action-btn');
        removeBtn.click();
        
        jest.advanceTimersByTime(500);
        const pauseBtn = document.querySelector('.ln-mass-remove-pause-btn');
        pauseBtn.click(); // pause
        
        pauseBtn.click(); // resume
        
        jest.advanceTimersByTime(5000);
        expect(document.getElementById(card.id)).toBeNull();
      });

      test('48. Multiple pause clicks do not cause multiple intervals', () => {
        const card = document.querySelector('.mn-connection-card');
        card.querySelector('.ln-mass-remove-checkbox').click();
        
        const removeBtn = document.querySelector('.ln-mass-remove-action-btn');
        removeBtn.click();
        
        const pauseBtn = document.querySelector('.ln-mass-remove-pause-btn');
        pauseBtn.click(); // pause
        pauseBtn.click(); // resume
        pauseBtn.click(); // pause
        
        jest.advanceTimersByTime(5000);
        expect(document.getElementById(card.id)).not.toBeNull();
      });

      test('49. Action button is disabled during active removal', () => {
        const checkbox = document.querySelector('.ln-mass-remove-checkbox');
        checkbox.click();
        
        const removeBtn = document.querySelector('.ln-mass-remove-action-btn');
        removeBtn.click();
        
        expect(removeBtn.disabled).toBe(true);
      });

      test('50. Progress bar handles partial or skipped removals', () => {
        const checkboxes = document.querySelectorAll('.ln-mass-remove-checkbox');
        checkboxes[0].click();
        checkboxes[1].click();
        
        const card1 = checkboxes[0].closest('.mn-connection-card');
        card1.querySelector('.mn-connection-card__action-btn').remove();
        
        const removeBtn = document.querySelector('.ln-mass-remove-action-btn');
        removeBtn.click();
        
        jest.advanceTimersByTime(10000);
        
        const progressBar = document.querySelector('.ln-mass-remove-progress-bar');
        expect(progressBar.textContent).toContain('2 / 2');
      });
    });
  });

  // TIER 3: CROSS-FEATURE COMBINATIONS
  describe('Tier 3: Cross-Feature Combinations', () => {
    test('51. Filter cards + Select All: selects only visible filtered cards', () => {
      const searchInput = document.querySelector('.ln-mass-remove-search');
      searchInput.value = 'Recruiter';
      searchInput.dispatchEvent(new Event('input'));
      
      const selectAllBtn = document.querySelector('.ln-mass-remove-select-all-btn');
      selectAllBtn.click();
      
      const checkboxes = document.querySelectorAll('.ln-mass-remove-checkbox');
      const selectedCards = Array.from(checkboxes).filter(cb => cb.checked);
      
      expect(selectedCards.length).toBe(5);
      selectedCards.forEach(cb => {
        const card = cb.closest('.mn-connection-card');
        expect(card.querySelector('.mn-connection-card__occupation').textContent).toContain('Recruiter');
      });
    });

    test('52. Select all + filter + Remove: verified removal behavior on hidden cards', () => {
      const selectAllBtn = document.querySelector('.ln-mass-remove-select-all-btn');
      selectAllBtn.click();
      
      const searchInput = document.querySelector('.ln-mass-remove-search');
      searchInput.value = 'Recruiter';
      searchInput.dispatchEvent(new Event('input'));
      
      const removeBtn = document.querySelector('.ln-mass-remove-action-btn');
      removeBtn.click();
      
      jest.advanceTimersByTime(100000);
      
      const cards = document.querySelectorAll('.mn-connection-card');
      expect(cards.length).toBe(0);
    });

    test('53. Pause + search/filter during run + Resume: verifies execution', () => {
      const selectAllBtn = document.querySelector('.ln-mass-remove-select-all-btn');
      selectAllBtn.click();
      
      const removeBtn = document.querySelector('.ln-mass-remove-action-btn');
      removeBtn.click();
      
      jest.advanceTimersByTime(1000);
      
      const pauseBtn = document.querySelector('.ln-mass-remove-pause-btn');
      pauseBtn.click(); // pause
      
      const searchInput = document.querySelector('.ln-mass-remove-search');
      searchInput.value = 'Alice';
      searchInput.dispatchEvent(new Event('input'));
      
      pauseBtn.click(); // resume
      
      jest.advanceTimersByTime(100000);
      
      const cards = document.querySelectorAll('.mn-connection-card');
      expect(cards.length).toBe(0);
    });

    test('54. Selection + dynamic load: verify dynamic cards are not pre-selected', () => {
      const selectAllBtn = document.querySelector('.ln-mass-remove-select-all-btn');
      selectAllBtn.click();
      
      const container = document.getElementById('connections-container');
      const newCard = document.createElement('div');
      newCard.className = 'mn-connection-card';
      newCard.id = 'card-dyn';
      newCard.innerHTML = `
        <div class="mn-connection-card__name">New Guy</div>
        <div class="mn-connection-card__occupation">Tester</div>
        <button class="mn-connection-card__action-btn">...</button>
      `;
      container.appendChild(newCard);
      
      jest.runOnlyPendingTimers();
      
      const checkbox = newCard.querySelector('.ln-mass-remove-checkbox');
      expect(checkbox).not.toBeNull();
      expect(checkbox.checked).toBe(false);
    });

    test('55. Removal + Pause + Deselect All: verify remaining are deselected and skipped on resume', () => {
      const selectAllBtn = document.querySelector('.ln-mass-remove-select-all-btn');
      selectAllBtn.click();
      
      const removeBtn = document.querySelector('.ln-mass-remove-action-btn');
      removeBtn.click();
      
      jest.advanceTimersByTime(3000);
      
      const pauseBtn = document.querySelector('.ln-mass-remove-pause-btn');
      pauseBtn.click(); // pause
      
      const deselectAllBtn = document.querySelector('.ln-mass-remove-deselect-all-btn');
      deselectAllBtn.click();
      
      pauseBtn.click(); // resume
      
      jest.advanceTimersByTime(100000);
      
      const cards = document.querySelectorAll('.mn-connection-card');
      expect(cards.length).toBeGreaterThan(0);
    });
  });

  // TIER 4: REAL-WORLD SCENARIOS
  describe('Tier 4: Real-World Scenarios', () => {
    test('56. "Clean Sweep": select all and remove all 20 connections', () => {
      const selectAllBtn = document.querySelector('.ln-mass-remove-select-all-btn');
      selectAllBtn.click();
      
      const removeBtn = document.querySelector('.ln-mass-remove-action-btn');
      removeBtn.click();
      
      jest.advanceTimersByTime(150000);
      
      const cards = document.querySelectorAll('.mn-connection-card');
      expect(cards.length).toBe(0);
    });

    test('57. "Targeted Purge": filter for "Recruiter", select all matched, remove only them', () => {
      const searchInput = document.querySelector('.ln-mass-remove-search');
      searchInput.value = 'Recruiter';
      searchInput.dispatchEvent(new Event('input'));
      
      const selectAllBtn = document.querySelector('.ln-mass-remove-select-all-btn');
      selectAllBtn.click();
      
      const removeBtn = document.querySelector('.ln-mass-remove-action-btn');
      removeBtn.click();
      
      jest.advanceTimersByTime(50000);
      
      searchInput.value = '';
      searchInput.dispatchEvent(new Event('input'));
      
      const cards = document.querySelectorAll('.mn-connection-card');
      expect(cards.length).toBe(15);
      cards.forEach(card => {
        expect(card.querySelector('.mn-connection-card__occupation').textContent).not.toContain('Recruiter');
      });
    });

    test('58. "Interrupted Removal": remove 10 connections, pause, manually change selection, resume, verify changes respected', () => {
      const selectAllBtn = document.querySelector('.ln-mass-remove-select-all-btn');
      selectAllBtn.click();
      
      const removeBtn = document.querySelector('.ln-mass-remove-action-btn');
      removeBtn.click();
      
      jest.advanceTimersByTime(50000); // 10 removals
      
      const pauseBtn = document.querySelector('.ln-mass-remove-pause-btn');
      pauseBtn.click(); // pause
      
      const checkboxes = document.querySelectorAll('.ln-mass-remove-checkbox');
      const selectedBeforeDeselect = Array.from(checkboxes).filter(cb => cb.checked);
      
      selectedBeforeDeselect[0].click();
      selectedBeforeDeselect[1].click();
      
      pauseBtn.click(); // resume
      
      jest.advanceTimersByTime(100000);
      
      const cards = document.querySelectorAll('.mn-connection-card');
      expect(cards.length).toBe(2);
    });

    test('59. "Stale DOM Recovery": connection card deleted externally mid-run', () => {
      const checkboxes = document.querySelectorAll('.ln-mass-remove-checkbox');
      checkboxes[0].click();
      checkboxes[1].click();
      
      const removeBtn = document.querySelector('.ln-mass-remove-action-btn');
      removeBtn.click();
      
      const secondCard = checkboxes[1].closest('.mn-connection-card');
      secondCard.remove();
      
      expect(() => {
        jest.advanceTimersByTime(15000);
      }).not.toThrow();
    });

    test('60. "Dynamic Scroll & Bulk Remove": dynamically load more, filter, select, and bulk remove', () => {
      const container = document.getElementById('connections-container');
      const newCard = document.createElement('div');
      newCard.className = 'mn-connection-card';
      newCard.id = 'card-scroll';
      newCard.innerHTML = `
        <div class="mn-connection-card__name">Scroll Recruiter</div>
        <div class="mn-connection-card__occupation">Recruiter at Tesla</div>
        <button class="mn-connection-card__action-btn">...</button>
      `;
      container.appendChild(newCard);
      
      jest.runOnlyPendingTimers();
      
      const searchInput = document.querySelector('.ln-mass-remove-search');
      searchInput.value = 'Recruiter';
      searchInput.dispatchEvent(new Event('input'));
      
      const selectAllBtn = document.querySelector('.ln-mass-remove-select-all-btn');
      selectAllBtn.click();
      
      const removeBtn = document.querySelector('.ln-mass-remove-action-btn');
      removeBtn.click();
      
      jest.advanceTimersByTime(50000);
      
      searchInput.value = '';
      searchInput.dispatchEvent(new Event('input'));
      const cards = document.querySelectorAll('.mn-connection-card');
      expect(cards.length).toBe(15);
    });
  });
});

describe('Modern LinkedIn SDUI DOM', () => {
  const modernHtml = fs.readFileSync(path.join(__dirname, 'mock-linkedin-modern.html'), 'utf8');
  const modernScriptMatch = modernHtml.match(/<script>([\s\S]*?)<\/script>/);
  const modernScript = modernScriptMatch ? modernScriptMatch[1] : '';

  beforeEach(() => {
    jest.resetModules();
    jest.useFakeTimers();
    window.history.replaceState({}, '', '/mynetwork/invite-connect/connections/');
    document.documentElement.innerHTML = modernHtml;
    if (modernScript) {
      // eslint-disable-next-line no-eval
      eval(modernScript);
    }
    global.chrome = {
      runtime: {
        id: 'test-extension-id',
        sendMessage: jest.fn(),
        getURL: jest.fn((path) => `chrome-extension://test/${path}`),
        onMessage: { addListener: jest.fn(), removeListener: jest.fn() }
      },
      storage: {
        local: {
          get: jest.fn((keys, cb) => cb({
            lnAutoConfirmPopup: true,
            lnPanelHidden: false,
            lnPanelPosition: null
          })),
          set: jest.fn((values, cb) => { if (cb) cb(); })
        }
      }
    };
    require('../content/content.js');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('61. Injects checkboxes into modern LazyColumn connection rows', () => {
    const cards = document.querySelectorAll('[data-display-contents="true"]');
    expect(cards.length).toBe(3);
    cards.forEach(card => {
      expect(card.querySelector('.ln-mass-remove-checkbox')).not.toBeNull();
      expect(card.hasAttribute('data-ln-mass-card')).toBe(true);
    });
  });

  test('62. Search filters modern cards by profile name', () => {
    const searchInput = document.querySelector('.ln-mass-remove-search');
    searchInput.value = 'Alice';
    searchInput.dispatchEvent(new Event('input'));

    const visible = Array.from(document.querySelectorAll('[data-display-contents="true"]'))
      .filter(c => !c.classList.contains('hidden'));
    expect(visible.length).toBe(1);
    expect(visible[0].textContent).toContain('Alice Smith');
  });

  test('63. Modern removal path removes selected card', () => {
    const card = document.getElementById('modern-card-1');
    card.querySelector('.ln-mass-remove-checkbox').click();

    document.querySelector('.ln-mass-remove-action-btn').click();
    jest.advanceTimersByTime(5000);

    expect(document.getElementById('modern-card-1')).toBeNull();
  });
});
