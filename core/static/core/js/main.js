/* ─── PinVault Main JavaScript ─────────────────────────────────────────────── */

// ─── Theme ───────────────────────────────────────────────────────────────────
const ThemeManager = {
  init() {
    const saved = localStorage.getItem('pv-theme') || 'light';
    this.set(saved, false);
  },
  set(theme, animate = true) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('pv-theme', theme);
    const btn = document.querySelector('.theme-toggle');
    if (btn) btn.innerHTML = theme === 'dark' ? '☀️' : '🌙';
  },
  toggle() {
    const current = document.documentElement.getAttribute('data-theme') || 'light';
    this.set(current === 'dark' ? 'light' : 'dark');
  }
};

// ─── Toast ────────────────────────────────────────────────────────────────────
const Toast = {
  container: null,
  init() {
    this.container = document.querySelector('.toast-container');
    if (!this.container) {
      this.container = document.createElement('div');
      this.container.className = 'toast-container';
      document.body.appendChild(this.container);
    }
  },
  show(message, icon = '✓', duration = 3000) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.innerHTML = `<span class="toast-icon">${icon}</span><span>${message}</span>`;
    this.container.appendChild(toast);
    setTimeout(() => {
      toast.classList.add('out');
      setTimeout(() => toast.remove(), 300);
    }, duration);
  },
  success(msg) { this.show(msg, '✓'); },
  error(msg) { this.show(msg, '✕'); },
  info(msg) { this.show(msg, 'ℹ'); }
};

// ─── API Helpers ──────────────────────────────────────────────────────────────
async function apiPost(url, data = {}) {
  const csrfToken = document.cookie.match(/csrftoken=([^;]+)/)?.[1] || '';
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-CSRFToken': csrfToken,
    },
    body: JSON.stringify(data)
  });
  return res.json();
}

async function apiGet(url) {
  const res = await fetch(url);
  return res.json();
}

// ─── Pin Actions ──────────────────────────────────────────────────────────────
async function toggleLike(pinId, btn) {
  try {
    const data = await apiPost(`/api/pins/${pinId}/like/`);
    btn.classList.toggle('liked', data.liked);
    const countEl = btn.querySelector('.count');
    if (countEl) countEl.textContent = data.count;
    Toast.success(data.liked ? 'Liked!' : 'Unliked');
  } catch (e) {
    Toast.error('Please log in to like pins');
    setTimeout(() => window.location.href = '/login/', 1200);
  }
}

async function toggleSave(pinId, btn) {
  try {
    const data = await apiPost(`/api/pins/${pinId}/save/`);
    btn.classList.toggle('saved', data.saved);
    const countEl = btn.querySelector('.count');
    if (countEl) countEl.textContent = data.count;
    Toast.success(data.saved ? '✨ Saved to your board!' : 'Removed from saves');
  } catch (e) {
    Toast.error('Please log in to save pins');
    setTimeout(() => window.location.href = '/login/', 1200);
  }
}

async function toggleFollow(userId, btn) {
  try {
    const data = await apiPost(`/api/follow/${userId}/`);
    btn.classList.toggle('following', data.following);
    btn.textContent = data.following ? 'Following' : 'Follow';
    const countEl = document.querySelector('.followers-count');
    if (countEl) countEl.textContent = data.count;
    Toast.success(data.following ? 'Following!' : 'Unfollowed');
  } catch (e) {
    Toast.error('Something went wrong');
  }
}

// ─── Infinite Scroll + Masonry Feed ──────────────────────────────────────────
const Feed = {
  page: 1,
  loading: false,
  finished: false,
  category: 'all',
  search: '',
  container: null,
  trigger: null,

  init() {
    this.container = document.querySelector('.masonry-container');
    this.trigger = document.querySelector('.load-more-trigger');
    if (!this.container) return;
    this.load();
    this.observeTrigger();
    this.bindCategories();
    this.bindSearch();
  },

  observeTrigger() {
    if (!this.trigger) return;
    const observer = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting && !this.loading && !this.finished) {
        this.load();
      }
    }, { threshold: 0.1 });
    observer.observe(this.trigger);
  },

  bindCategories() {
    document.querySelectorAll('.cat-pill').forEach(pill => {
      pill.addEventListener('click', () => {
        document.querySelectorAll('.cat-pill').forEach(p => p.classList.remove('active'));
        pill.classList.add('active');
        this.category = pill.dataset.category;
        this.reset();
      });
    });
  },

  bindSearch() {
    const input = document.querySelector('#searchInput');
    if (!input) return;
    let timer;
    input.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        this.search = input.value.trim();
        this.reset();
      }, 400);
    });
  },

  reset() {
    this.page = 1;
    this.finished = false;
    this.container.innerHTML = '';
    this.load();
  },

  buildUrl() {
    const params = new URLSearchParams();
    params.set('page', this.page);
    if (this.category !== 'all') params.set('category', this.category);
    if (this.search) params.set('search', this.search);
    return `/api/pins/?${params.toString()}`;
  },

  async load() {
    if (this.loading || this.finished) return;
    this.loading = true;
    if (this.trigger) this.trigger.innerHTML = '<div class="spinner"></div>';

    try {
      const data = await apiGet(this.buildUrl());
      if (!data.results || data.results.length === 0) {
        if (this.page === 1) {
          this.container.innerHTML = `
            <div class="empty-state" style="column-span:all">
              <div class="empty-icon">🎨</div>
              <h3>No pins found</h3>
              <p>Try a different category or search term</p>
            </div>`;
        }
        this.finished = true;
      } else {
        data.results.forEach(pin => this.renderPin(pin));
        this.page++;
        if (!data.next) this.finished = true;
      }
    } catch (e) {
      console.error('Feed error:', e);
    } finally {
      this.loading = false;
      if (this.trigger) {
        this.trigger.innerHTML = this.finished
          ? '<p style="color:var(--text-muted);font-size:13px;">You\'ve seen it all ✨</p>'
          : '';
      }
    }
  },

  renderPin(pin) {
    const card = document.createElement('div');
    card.className = 'pin-card';
    card.style.animationDelay = `${Math.random() * 0.2}s`;

    const avatarUrl = pin.author?.profile?.avatar_url || '/static/core/img/default-avatar.svg';
    const authorName = pin.author?.username || 'Unknown';

    card.innerHTML = `
      <div class="pin-card-img-wrap">
        <img src="${pin.image_url}" alt="${pin.title}" loading="lazy"
             onerror="this.src='/static/core/img/placeholder.svg'">
        <div class="pin-card-overlay">
          <div class="pin-overlay-actions">
            <button class="pin-action-btn ${pin.is_liked ? 'liked' : ''}"
                    onclick="event.stopPropagation(); toggleLike(${pin.id}, this)" title="Like">
              ♥
            </button>
            <button class="pin-action-btn ${pin.is_saved ? 'saved' : ''}"
                    onclick="event.stopPropagation(); toggleSave(${pin.id}, this)" title="Save">
              🔖
            </button>
          </div>
        </div>
      </div>
      <div class="pin-card-body">
        <div class="pin-card-title">${pin.title}</div>
        <div class="pin-card-meta">
          <a href="/profile/${authorName}/" class="pin-card-author" onclick="event.stopPropagation()">
            <img src="${avatarUrl}" alt="${authorName}" class="pin-author-avatar">
            <span class="truncate">${authorName}</span>
          </a>
          <div class="pin-card-stats">
            <span class="pin-stat">♥ ${pin.likes_count}</span>
          </div>
        </div>
      </div>
    `;

    card.addEventListener('click', () => {
      window.location.href = `/pin/${pin.id}/`;
    });

    this.container.appendChild(card);
  }
};

// ─── Upload Page ──────────────────────────────────────────────────────────────
const Upload = {
  init() {
    const dropZone = document.querySelector('.drop-zone');
    const fileInput = document.querySelector('#imageInput');
    const preview = document.querySelector('.upload-img-preview');
    if (!dropZone) return;

    // Click to select
    dropZone.addEventListener('click', () => fileInput?.click());

    // File selected
    fileInput?.addEventListener('change', e => {
      const file = e.target.files[0];
      if (file) this.previewFile(file, preview, dropZone);
    });

    // Drag events
    ['dragenter', 'dragover'].forEach(evt =>
      dropZone.addEventListener(evt, e => { e.preventDefault(); dropZone.classList.add('dragging'); })
    );
    ['dragleave', 'drop'].forEach(evt =>
      dropZone.addEventListener(evt, e => { e.preventDefault(); dropZone.classList.remove('dragging'); })
    );
    dropZone.addEventListener('drop', e => {
      const file = e.dataTransfer.files[0];
      if (file && file.type.startsWith('image/')) {
        fileInput.files = e.dataTransfer.files;
        this.previewFile(file, preview, dropZone);
      }
    });

    // Char counters
    document.querySelectorAll('[data-maxlength]').forEach(el => {
      const counter = el.parentElement.querySelector('.char-counter');
      if (counter) {
        el.addEventListener('input', () => {
          counter.textContent = `${el.value.length}/${el.dataset.maxlength}`;
        });
      }
    });
  },

  previewFile(file, preview, dropZone) {
    const reader = new FileReader();
    reader.onload = e => {
      if (preview) {
        preview.src = e.target.result;
        preview.classList.remove('hidden');
        dropZone.style.opacity = '0';
        dropZone.style.pointerEvents = 'none';
        // Show change overlay
        const overlay = document.createElement('button');
        overlay.className = 'pin-save-btn';
        overlay.style.cssText = 'position:absolute;bottom:16px;left:50%;transform:translateX(-50%);z-index:2;';
        overlay.textContent = 'Change image';
        overlay.onclick = () => {
          document.querySelector('#imageInput')?.click();
        };
        preview.parentElement.appendChild(overlay);
      }
    };
    reader.readAsDataURL(file);
  }
};

// ─── Avatar Upload Preview ────────────────────────────────────────────────────
function initAvatarPreview() {
  const input = document.querySelector('#avatarInput');
  const preview = document.querySelector('.avatar-upload-preview');
  if (!input || !preview) return;
  input.addEventListener('change', e => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = ev => { preview.src = ev.target.result; };
      reader.readAsDataURL(file);
    }
  });
}

// ─── Comments ─────────────────────────────────────────────────────────────────
const Comments = {
  pinId: null,

  init() {
    const wrapper = document.querySelector('.comments-section');
    if (!wrapper) return;
    this.pinId = wrapper.dataset.pinId;
    this.loadComments();

    const form = document.querySelector('.comment-form');
    const input = document.querySelector('.comment-input');
    const submit = document.querySelector('.comment-submit');

    if (form && input && submit) {
      submit.addEventListener('click', () => this.postComment(input));
      input.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          this.postComment(input);
        }
      });
    }
  },

  async loadComments() {
    try {
      const comments = await apiGet(`/api/pins/${this.pinId}/comments/`);
      const list = document.querySelector('.comments-list');
      if (!list) return;
      list.innerHTML = '';
      if (comments.length === 0) {
        list.innerHTML = '<p style="color:var(--text-muted);font-size:13px;">No comments yet. Be the first!</p>';
      } else {
        comments.forEach(c => this.renderComment(c, list));
      }
    } catch (e) { console.error(e); }
  },

  async postComment(input) {
    const text = input.value.trim();
    if (!text) return;
    try {
      const comment = await apiPost(`/api/pins/${this.pinId}/comments/`, { text });
      if (comment.id) {
        input.value = '';
        const list = document.querySelector('.comments-list');
        if (list) {
          const noComments = list.querySelector('p');
          if (noComments) noComments.remove();
          this.renderComment(comment, list, true);
        }
        Toast.success('Comment posted!');
      } else {
        Toast.error(comment.error || 'Failed to post comment');
      }
    } catch (e) {
      Toast.error('Please log in to comment');
      setTimeout(() => window.location.href = '/login/', 1200);
    }
  },

  renderComment(comment, list, prepend = false) {
    const avatarUrl = comment.user?.profile?.avatar_url || '/static/core/img/default-avatar.svg';
    const el = document.createElement('div');
    el.className = 'comment-item';
    const date = new Date(comment.created_at);
    const timeStr = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    el.innerHTML = `
      <img src="${avatarUrl}" alt="${comment.user?.username}" class="comment-avatar">
      <div class="comment-bubble">
        <div class="comment-author">${comment.user?.username}</div>
        <div class="comment-text">${this.escapeHtml(comment.text)}</div>
        <div class="comment-time">${timeStr}</div>
      </div>
    `;
    if (prepend) list.prepend(el);
    else list.appendChild(el);
  },

  escapeHtml(str) {
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
};

// ─── Profile Tabs ─────────────────────────────────────────────────────────────
function initProfileTabs() {
  const tabs = document.querySelectorAll('.profile-tab');
  const panes = document.querySelectorAll('.profile-tab-pane');
  if (!tabs.length) return;

  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      const target = tab.dataset.tab;
      panes.forEach(pane => {
        pane.classList.toggle('hidden', pane.dataset.pane !== target);
      });

      // Load content if needed
      if (target === 'pins') loadProfilePins('pins');
      if (target === 'saved') loadProfilePins('saved');
    });
  });

  // Load initial tab
  const activeTab = document.querySelector('.profile-tab.active');
  if (activeTab) activeTab.click();
}

async function loadProfilePins(type) {
  const userId = document.querySelector('.profile-page')?.dataset.userId;
  if (!userId) return;
  const container = document.querySelector(`[data-pane="${type}"] .masonry-container`);
  if (!container || container.dataset.loaded) return;

  const params = new URLSearchParams();
  if (type === 'saved') params.set('saved', '1');
  else params.set('user', userId);

  try {
    const data = await apiGet(`/api/pins/?${params.toString()}`);
    container.dataset.loaded = '1';
    if (!data.results?.length) {
      container.innerHTML = '<div class="empty-state" style="column-span:all"><div class="empty-icon">📌</div><h3>No pins yet</h3></div>';
    } else {
      data.results.forEach(pin => Feed.renderPin.call({ container }, pin));
    }
  } catch (e) { console.error(e); }
}

// Attach feed renderPin context helper
Feed.renderPinTo = function(pin, container) {
  const tempContainer = this.container;
  this.container = container;
  this.renderPin(pin);
  this.container = tempContainer;
};

// ─── Search Sync ──────────────────────────────────────────────────────────────
function syncNavSearch() {
  const navInput = document.querySelector('.nav-search input');
  const mainInput = document.querySelector('#searchInput');
  if (navInput && mainInput) {
    navInput.addEventListener('input', () => {
      mainInput.value = navInput.value;
      mainInput.dispatchEvent(new Event('input'));
    });
  }
}

// ─── Init ─────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  ThemeManager.init();
  Toast.init();
  Feed.init();
  Upload.init();
  Comments.init();
  initAvatarPreview();
  initProfileTabs();
  syncNavSearch();

  // Theme toggle
  document.querySelectorAll('.theme-toggle').forEach(btn => {
    btn.addEventListener('click', () => ThemeManager.toggle());
  });

  // Page fade in
  document.body.classList.add('page-enter');

  // Smooth scroll
  document.querySelectorAll('a[href^="#"]').forEach(a => {
    a.addEventListener('click', e => {
      e.preventDefault();
      const target = document.querySelector(a.getAttribute('href'));
      if (target) target.scrollIntoView({ behavior: 'smooth' });
    });
  });
});
