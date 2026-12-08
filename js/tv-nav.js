/**
 * Spatial TV Remote & D-Pad Keyboard Navigation Engine
 * Chỉ kích hoạt giao diện & điều hướng D-Pad khi chạy trên Smart TV (hoặc ?tv=1)
 */
const TVNavigator = {
  isTVMode: false,
  currentFocus: null,
  focusableSelector: '.tv-focusable:not([disabled]):not(.hidden)',

  detectSmartTV() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('tv') === '1') return true;
    if (params.get('tv') === '0') return false;

    const ua = navigator.userAgent || '';
    const tvRegex = /SmartTV|SMART-TV|Tizen|Web0S|WebOS|Android TV|GoogleTV|BRAVIA|AFT|CrKey|AppleTV|NetCast|Viera|HbbTV|MiTV|SHIELD|Roku|Vizio|Hisense|TCL|Opera TV|Bada|PlayStation|Xbox/i;
    return tvRegex.test(ua);
  },

  init() {
    this.isTVMode = this.detectSmartTV();
    document.body.classList.toggle('tv-mode', this.isTVMode);

    window.addEventListener('keydown', (e) => this.handleKeyDown(e));

    if (!this.isTVMode) return;

    // Chỉ lắng nghe hover đồng bộ focus khi đang ở chế độ TV
    document.addEventListener('mouseover', (e) => {
      const target = e.target.closest(this.focusableSelector);
      if (target && target !== this.currentFocus) {
        if (this.currentFocus) {
          this.currentFocus.classList.remove('tv-focused');
        }
        this.currentFocus = target;
      }
    });

    setTimeout(() => {
      if (!this.currentFocus) {
        const first = document.querySelector(this.focusableSelector);
        if (first) this.setFocus(first, false);
      }
    }, 400);
  },

  getFocusableElements() {
    const guideModal = document.getElementById('tv-guide-modal');
    const root = (guideModal && !guideModal.classList.contains('hidden')) ? guideModal : document;

    return Array.from(root.querySelectorAll(this.focusableSelector)).filter(el => {
      return el.offsetParent !== null && !el.closest('.hidden');
    });
  },

  setFocus(el, shouldScroll = true) {
    if (!this.isTVMode || !el) return;
    if (this.currentFocus) {
      this.currentFocus.classList.remove('tv-focused');
    }
    this.currentFocus = el;
    el.classList.add('tv-focused');
    el.focus({ preventScroll: true });

    if (shouldScroll) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
  },

  handleKeyDown(e) {
    const active = document.activeElement;
    const tag = active ? active.tagName : '';
    const key = e.key;

    // Phím tắt media cơ bản (Space / F) dùng được cho cả PC và TV khi xem qua Plyr
    if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
      if (window.location.hash.startsWith('#watch') && window.PlayerController && !window.PlayerController.isEmbedActive()) {
        if (key === ' ' || key === 'Spacebar') {
          e.preventDefault();
          window.PlayerController.togglePlay();
          return;
        }
        if (key === 'f' || key === 'F') {
          e.preventDefault();
          window.PlayerController.toggleFullscreen();
          return;
        }
      }
    }

    // Nếu không phải TV: chỉ xử lý phím ESC đóng modal (nếu có), không chặn mũi tên/Enter
    if (!this.isTVMode) {
      if (key === 'Escape') {
        const guideModal = document.getElementById('tv-guide-modal');
        if (guideModal && !guideModal.classList.contains('hidden')) {
          guideModal.classList.add('hidden');
        }
      }
      return;
    }

    // ── Logic điều khiển dành riêng cho TV Mode ──
    if (tag === 'INPUT') {
      if (key === 'Escape' || key === 'ArrowDown') {
        active.blur();
        const firstCard = document.querySelector('.movie-card.tv-focusable, .episode-btn.tv-focusable');
        if (firstCard) this.setFocus(firstCard);
        e.preventDefault();
      }
      return;
    }

    if (tag === 'SELECT' && ['ArrowUp', 'ArrowDown', 'Enter'].includes(key)) {
      return;
    }

    const isDirection = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key);
    if (isDirection) {
      e.preventDefault();
      this.navigateDirection(key);
      return;
    }

    if (key === 'Enter') {
      if (this.currentFocus) {
        e.preventDefault();
        this.currentFocus.click();
      }
      return;
    }

    if (key === 'Escape' || key === 'Backspace' || key === 'BrowserBack') {
      const guideModal = document.getElementById('tv-guide-modal');
      if (guideModal && !guideModal.classList.contains('hidden')) {
        e.preventDefault();
        guideModal.classList.add('hidden');
        const guideBtn = document.getElementById('tv-guide-btn');
        if (guideBtn) this.setFocus(guideBtn, false);
        return;
      }
      if (window.location.hash.startsWith('#watch')) {
        e.preventDefault();
        window.history.back();
      }
    }
  },

  navigateDirection(direction) {
    const elements = this.getFocusableElements();
    if (!elements.length) return;

    if (!this.currentFocus || !elements.includes(this.currentFocus)) {
      this.setFocus(elements[0]);
      return;
    }

    const currentRect = this.currentFocus.getBoundingClientRect();
    const currentCenter = {
      x: currentRect.left + currentRect.width / 2,
      y: currentRect.top + currentRect.height / 2
    };

    let bestCandidate = null;
    let minDistance = Infinity;

    for (const el of elements) {
      if (el === this.currentFocus) continue;
      const rect = el.getBoundingClientRect();
      const center = {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2
      };

      const dx = center.x - currentCenter.x;
      const dy = center.y - currentCenter.y;

      let isValid = false;
      let primaryDist = 0;
      let secondaryDist = 0;

      switch (direction) {
        case 'ArrowRight':
          isValid = dx > 8;
          primaryDist = dx;
          secondaryDist = Math.abs(dy);
          break;
        case 'ArrowLeft':
          isValid = dx < -8;
          primaryDist = -dx;
          secondaryDist = Math.abs(dy);
          break;
        case 'ArrowDown':
          isValid = dy > 8;
          primaryDist = dy;
          secondaryDist = Math.abs(dx);
          break;
        case 'ArrowUp':
          isValid = dy < -8;
          primaryDist = -dy;
          secondaryDist = Math.abs(dx);
          break;
      }

      if (isValid) {
        const score = primaryDist + (secondaryDist * 2.2);
        if (score < minDistance) {
          minDistance = score;
          bestCandidate = el;
        }
      }
    }

    if (bestCandidate) {
      this.setFocus(bestCandidate);
    }
  }
};