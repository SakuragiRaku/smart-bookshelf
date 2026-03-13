// app.js - 賢くなる本棚 メインロジック

(function() {
  'use strict';

  const BOOKS_KEY = 'smart-bookshelf-books';
  const GOAL_KEY = 'smart-bookshelf-goal';
  const GENRE_COLORS = {
    '小説': '#e74c3c', 'ビジネス': '#3498db', '自己啓発': '#f39c12',
    '技術': '#2ecc71', '科学': '#9b59b6', '歴史': '#e67e22',
    '哲学': '#1abc9c', 'エッセイ': '#e91e63', '漫画': '#ff6b6b', 'その他': '#95a5a6',
  };

  let currentFilter = 'all';
  let editingBookId = null;
  let currentRating = 0;

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  // ===== データ管理 =====
  function getBooks() {
    try { return JSON.parse(localStorage.getItem(BOOKS_KEY) || '[]'); }
    catch { return []; }
  }

  function saveBooks(books) {
    localStorage.setItem(BOOKS_KEY, JSON.stringify(books));
  }

  function getGoal() {
    return parseInt(localStorage.getItem(GOAL_KEY) || '24');
  }

  function saveGoal(goal) {
    localStorage.setItem(GOAL_KEY, String(goal));
  }

  // ===== 初期化 =====
  function init() {
    setupEventListeners();
    renderShelf();
    loadApiKey();
  }

  // ===== 本棚 =====
  function renderShelf() {
    const books = getBooks();
    const search = ($('#search-input')?.value || '').toLowerCase();

    let filtered = books;
    if (currentFilter !== 'all') {
      filtered = filtered.filter(b => b.status === currentFilter);
    }
    if (search) {
      filtered = filtered.filter(b =>
        b.title.toLowerCase().includes(search) ||
        b.author.toLowerCase().includes(search)
      );
    }

    const grid = $('#book-grid');

    if (filtered.length === 0) {
      grid.innerHTML = `
        <div class="empty-shelf" style="grid-column: 1 / -1;">
          <span class="empty-icon">📚</span>
          <p>${books.length === 0 ? '本を追加しよう!' : '該当する本がありません'}</p>
        </div>
      `;
      return;
    }

    const statusIcons = { want: '📌', reading: '📖', done: '✅' };

    grid.innerHTML = filtered.map(book => {
      const color = GENRE_COLORS[book.genre] || '#95a5a6';
      const stars = book.rating > 0 ? '★'.repeat(book.rating) + '☆'.repeat(5 - book.rating) : '';

      return `
        <div class="book-card" data-id="${book.id}">
          <div class="book-spine" style="background: ${color}"></div>
          <div class="book-card-status">${statusIcons[book.status] || ''}</div>
          <div class="book-card-title">${escapeHtml(book.title)}</div>
          <div class="book-card-author">${escapeHtml(book.author)}</div>
          ${stars ? `<div class="book-card-rating">${stars}</div>` : ''}
        </div>
      `;
    }).join('');
  }

  // ===== 本の追加/編集 =====
  function openModal(bookId = null) {
    editingBookId = bookId;
    const modal = $('#book-modal');
    modal.classList.remove('hidden');

    if (bookId) {
      const book = getBooks().find(b => b.id === bookId);
      if (!book) return;
      $('#modal-title').textContent = '📖 本を編集';
      $('#book-title').value = book.title;
      $('#book-author').value = book.author;
      $('#book-genre').value = book.genre;
      $('#book-status').value = book.status;
      $('#book-memo').value = book.memo || '';
      setRating(book.rating || 0);
    } else {
      $('#modal-title').textContent = '📖 本を登録';
      $('#book-title').value = '';
      $('#book-author').value = '';
      $('#book-genre').value = '';
      $('#book-status').value = 'want';
      $('#book-memo').value = '';
      setRating(0);
    }

    setTimeout(() => $('#book-title').focus(), 100);
  }

  function closeModal() {
    $('#book-modal').classList.add('hidden');
    editingBookId = null;
  }

  function saveBook() {
    const title = $('#book-title').value.trim();
    const author = $('#book-author').value.trim();
    const genre = $('#book-genre').value;
    const status = $('#book-status').value;
    const memo = $('#book-memo').value.trim();

    if (!title) { alert('タイトルを入力してください'); return; }

    const books = getBooks();
    const now = new Date().toISOString();

    if (editingBookId) {
      const idx = books.findIndex(b => b.id === editingBookId);
      if (idx >= 0) {
        books[idx] = { ...books[idx], title, author, genre, status, memo, rating: currentRating, updatedAt: now };
        if (status === 'done' && !books[idx].doneDate) {
          books[idx].doneDate = now.slice(0, 10);
        }
      }
    } else {
      books.push({
        id: Date.now(),
        title, author, genre, status, memo,
        rating: currentRating,
        createdAt: now,
        updatedAt: now,
        doneDate: status === 'done' ? now.slice(0, 10) : null,
      });
    }

    saveBooks(books);
    closeModal();
    renderShelf();
  }

  function deleteBook(id) {
    if (!confirm('この本を削除しますか?')) return;
    const books = getBooks().filter(b => b.id !== id);
    saveBooks(books);
    renderShelf();
  }

  // ===== 星評価 =====
  function setRating(value) {
    currentRating = value;
    $$('.star').forEach(s => {
      s.classList.toggle('active', parseInt(s.dataset.value) <= value);
    });
  }

  // ===== AIおすすめ =====
  async function getRecommendations() {
    const books = getBooks().filter(b => b.status === 'done');

    if (books.length === 0) {
      alert('読了した本が必要です。本を読んで記録を付けてからお試しください。');
      return;
    }

    $('#rec-loading').classList.remove('hidden');
    $('#rec-list').innerHTML = '';
    $('#rec-count').textContent = `読了${books.length}冊のデータを元に分析中...`;

    const bookList = books.map(b =>
      `- 「${b.title}」${b.author ? '(' + b.author + ')' : ''} [${b.genre || '不明'}] 評価:${b.rating}/5${b.memo ? ' 感想:' + b.memo.slice(0, 100) : ''}`
    ).join('\n');

    const prompt = `あなたは読書アドバイザーです。以下のユーザーの読書記録を分析して、おすすめの本を5冊提案してください。

ユーザーの読書記録(${books.length}冊):
${bookList}

以下のJSON形式で出力してください。他のテキストは含めないでください。

{
  "analysis": "ユーザーの読書傾向の簡単な分析(2-3文)",
  "recommendations": [
    {
      "title": "おすすめの本のタイトル",
      "author": "著者名",
      "reason": "この本をおすすめする理由(ユーザーの読書傾向と紐づけて説明)"
    }
  ]
}

注意:
- ユーザーが高評価した本や好みのジャンルを重視して提案してください
- ${books.length <= 5 ? 'まだ記録が少ないので、ジャンルベースの汎用的なおすすめでOKです' : '記録が充実しているので、評価や感想の傾向も分析して精密な提案をしてください'}
- 実在する本のみ提案してください
- おすすめ理由は「あなたが○○を高評価したので」のように具体的に`;

    try {
      const response = await AIConfig.callGemini(prompt, { jsonMode: true, temperature: 0.8 });
      const data = JSON.parse(response);

      $('#rec-loading').classList.add('hidden');
      $('#rec-count').textContent = data.analysis || '';

      $('#rec-list').innerHTML = data.recommendations.map((r, i) => `
        <div class="rec-card">
          <div class="rec-book-title">${i + 1}. ${escapeHtml(r.title)}</div>
          <div class="rec-book-author">${escapeHtml(r.author)}</div>
          <div class="rec-reason">💡 ${escapeHtml(r.reason)}</div>
        </div>
      `).join('');
    } catch (error) {
      $('#rec-loading').classList.add('hidden');
      alert('おすすめの生成に失敗しました:\n' + error.message);
    }
  }

  // ===== 統計 =====
  function renderStats() {
    const books = getBooks();
    const done = books.filter(b => b.status === 'done');
    const reading = books.filter(b => b.status === 'reading');

    $('#stat-total').textContent = books.length;
    $('#stat-done').textContent = done.length;
    $('#stat-reading').textContent = reading.length;

    const rated = done.filter(b => b.rating > 0);
    const avgRating = rated.length > 0
      ? (rated.reduce((s, b) => s + b.rating, 0) / rated.length).toFixed(1)
      : '-';
    $('#stat-avg-rating').textContent = avgRating !== '-' ? '⭐' + avgRating : '-';

    // 目標
    const goal = getGoal();
    $('#goal-input').value = goal;
    const thisYear = new Date().getFullYear();
    const doneThisYear = done.filter(b => b.doneDate && b.doneDate.startsWith(String(thisYear))).length;
    const pct = Math.min(100, Math.round((doneThisYear / goal) * 100));
    $('#goal-fill').style.width = pct + '%';
    $('#goal-text').textContent = `${doneThisYear} / ${goal}冊 (${pct}%)`;

    drawMonthlyChart(done);
    drawGenreChart(books);
  }

  function drawMonthlyChart(done) {
    const canvas = $('#monthly-chart');
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    canvas.width = canvas.offsetWidth * dpr;
    canvas.height = 200 * dpr;
    ctx.scale(dpr, dpr);
    const w = canvas.offsetWidth;
    const h = 200;
    const pad = { top: 20, right: 10, bottom: 30, left: 30 };

    ctx.clearRect(0, 0, w, h);

    const year = new Date().getFullYear();
    const monthly = Array(12).fill(0);
    done.forEach(b => {
      if (b.doneDate && b.doneDate.startsWith(String(year))) {
        const m = parseInt(b.doneDate.slice(5, 7)) - 1;
        monthly[m]++;
      }
    });

    const max = Math.max(...monthly, 3);
    const barW = (w - pad.left - pad.right) / 12 * 0.6;
    const gap = (w - pad.left - pad.right) / 12;

    const style = getComputedStyle(document.documentElement);
    const textColor = style.getPropertyValue('--text-muted').trim();
    const accentColor = style.getPropertyValue('--accent').trim();
    const gridColor = style.getPropertyValue('--border').trim();

    // グリッド
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 0.5;
    for (let i = 0; i <= 3; i++) {
      const y = pad.top + (h - pad.top - pad.bottom) * (1 - i / 3);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(w - pad.right, y);
      ctx.stroke();
    }

    // バー
    monthly.forEach((count, i) => {
      const x = pad.left + gap * i + (gap - barW) / 2;
      const barH = (count / max) * (h - pad.top - pad.bottom);
      const y = h - pad.bottom - barH;

      ctx.fillStyle = accentColor;
      ctx.beginPath();
      ctx.roundRect(x, y, barW, barH, [3, 3, 0, 0]);
      ctx.fill();

      ctx.fillStyle = textColor;
      ctx.font = '10px Inter';
      ctx.textAlign = 'center';
      ctx.fillText(`${i + 1}月`, x + barW / 2, h - pad.bottom + 16);

      if (count > 0) {
        ctx.fillText(count, x + barW / 2, y - 4);
      }
    });
  }

  function drawGenreChart(books) {
    const canvas = $('#genre-chart');
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const size = Math.min(canvas.offsetWidth, 250);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    ctx.clearRect(0, 0, size, size);

    const genreCounts = {};
    books.forEach(b => {
      const g = b.genre || 'その他';
      genreCounts[g] = (genreCounts[g] || 0) + 1;
    });

    const total = books.length;
    if (total === 0) return;

    const cx = size / 2;
    const cy = size / 2;
    const r = size / 2 - 30;
    let startAngle = -Math.PI / 2;

    Object.entries(genreCounts).sort((a, b) => b[1] - a[1]).forEach(([genre, count]) => {
      const slice = (count / total) * Math.PI * 2;

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, startAngle, startAngle + slice);
      ctx.fillStyle = GENRE_COLORS[genre] || '#95a5a6';
      ctx.fill();

      if (slice > 0.4) {
        const mid = startAngle + slice / 2;
        const lx = cx + (r * 0.6) * Math.cos(mid);
        const ly = cy + (r * 0.6) * Math.sin(mid);
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 11px Inter, Noto Sans JP';
        ctx.textAlign = 'center';
        ctx.fillText(genre, lx, ly + 4);
      }

      startAngle += slice;
    });
  }

  // ===== APIキー =====
  function loadApiKey() {
    if (typeof AIConfig !== 'undefined' && AIConfig.hasApiKey()) {
      $('#api-key-input').value = '••••••••';
      showApiStatus('設定済み ✓', 'success');
    }
  }

  function saveApiKey_() {
    const key = $('#api-key-input').value.trim();
    if (!key || key === '••••••••') return;
    AIConfig.setApiKey(key);
    showApiStatus('保存しました ✓', 'success');
    $('#api-key-input').value = '••••••••';
  }

  function showApiStatus(text, type) {
    const el = $('#api-status');
    el.textContent = text;
    el.className = 'api-status ' + type;
  }

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  // ===== イベント =====
  function setupEventListeners() {
    // ナビ
    $$('.nav-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        $$('.nav-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        $$('.view').forEach(v => v.classList.remove('active'));
        $(`#view-${btn.dataset.view}`).classList.add('active');
        if (btn.dataset.view === 'stats') renderStats();
        if (btn.dataset.view === 'shelf') renderShelf();
      });
    });

    // ステータスフィルター
    $$('.status-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        $$('.status-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        currentFilter = tab.dataset.status;
        renderShelf();
      });
    });

    // 検索
    $('#search-input').addEventListener('input', renderShelf);

    // 本カードクリック
    $('#book-grid').addEventListener('click', (e) => {
      const card = e.target.closest('.book-card');
      if (!card) return;
      openModal(parseInt(card.dataset.id));
    });

    // FAB
    $('#add-book-btn').addEventListener('click', () => openModal());

    // モーダル
    $('#modal-cancel').addEventListener('click', closeModal);
    $('#modal-save').addEventListener('click', saveBook);
    $('#book-modal').addEventListener('click', (e) => {
      if (e.target.id === 'book-modal') closeModal();
    });

    // 星評価
    $('#stars').addEventListener('click', (e) => {
      const star = e.target.closest('.star');
      if (!star) return;
      setRating(parseInt(star.dataset.value));
    });

    // AI
    $('#get-recommendations').addEventListener('click', () => {
      if (!AIConfig.hasApiKey()) {
        alert('先にGemini APIキーを設定してください（⚙️ 設定から）');
        return;
      }
      getRecommendations();
    });

    // 設定
    $('#save-api-key').addEventListener('click', saveApiKey_);

    // 年間目標
    $('#goal-input')?.addEventListener('change', (e) => {
      saveGoal(parseInt(e.target.value) || 24);
      renderStats();
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
