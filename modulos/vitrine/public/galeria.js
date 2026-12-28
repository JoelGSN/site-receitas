const CART_STORAGE_KEY = 'vitrine_pedido_v1';

const state = {
  submenus: [],
  photos: [],
  activeSubmenuId: 'all',
  currentPhoto: null,
  editingPhotoId: null,
  auth: { authenticated: false, user: null },
  pendingVisibilityIds: new Set(),
  cart: [],
};

const els = {
  siteNav: document.getElementById('siteNav'),
  submenuList: document.getElementById('submenuList'),
  submenuManageList: document.getElementById('submenuManageList'),
  photoFeed: document.getElementById('photoFeed'),
  emptyState: document.getElementById('emptyState'),
  photoCount: document.getElementById('photoCount'),
  feedTitle: document.getElementById('feedTitle'),
  feedSub: document.getElementById('feedSub'),

  heroActions: document.getElementById('heroActions'),
  btnOpenSubmenus: document.getElementById('btnOpenSubmenus'),
  submenusModal: document.getElementById('submenusModal'),
  closeSubmenusModal: document.getElementById('closeSubmenusModal'),
  btnCancelSubmenus: document.getElementById('btnCancelSubmenus'),

  btnOpenPostarFoto: document.getElementById('btnOpenPostarFoto'),
  postarFotoModal: document.getElementById('postarFotoModal'),
  closePostarFotoModal: document.getElementById('closePostarFotoModal'),
  btnCancelPostarFoto: document.getElementById('btnCancelPostarFoto'),

  submenuNameInput: document.getElementById('submenuNameInput'),
  btnCreateSubmenu: document.getElementById('btnCreateSubmenu'),
  submenuDescInput: document.getElementById('submenuDescInput'),

  photoForm: document.getElementById('photoForm'),
  photoFile: document.getElementById('photoFile'),
  photoPreviewWrap: document.getElementById('photoPreviewWrap'),
  photoPreview: document.getElementById('photoPreview'),
  photoTitle: document.getElementById('photoTitle'),
  photoSubmenuSearch: document.getElementById('photoSubmenuSearch'),
  photoSubmenu: document.getElementById('photoSubmenu'),
  photoDesc: document.getElementById('photoDesc'),
  btnPublish: document.getElementById('btnPublish'),
  formFeedback: document.getElementById('formFeedback'),
  submenuFeedback: document.getElementById('submenuFeedback'),

  lightboxModal: document.getElementById('lightboxModal'),
  closeLightbox: document.getElementById('closeLightbox'),
  lightboxImage: document.getElementById('lightboxImage'),
  lightboxSubmenu: document.getElementById('lightboxSubmenu'),
  lightboxTitle: document.getElementById('lightboxTitle'),
  lightboxDesc: document.getElementById('lightboxDesc'),
  lightboxDate: document.getElementById('lightboxDate'),
  btnEditPhoto: document.getElementById('btnEditPhoto'),
  btnDeletePhoto: document.getElementById('btnDeletePhoto'),
  btnAddToCartLightbox: document.getElementById('btnAddToCartLightbox'),
  toast: document.getElementById('toast'),

  btnOpenCart: document.getElementById('btnOpenCart'),
  cartBadge: document.getElementById('cartBadge'),
  cartModal: document.getElementById('cartModal'),
  closeCartModal: document.getElementById('closeCartModal'),
  cartList: document.getElementById('cartList'),
  cartEmpty: document.getElementById('cartEmpty'),
  cartFormWrap: document.getElementById('cartFormWrap'),
  cartCustomerName: document.getElementById('cartCustomerName'),
  cartCustomerPhone: document.getElementById('cartCustomerPhone'),
  cartNote: document.getElementById('cartNote'),
  cartWebsite: document.getElementById('cartWebsite'),
  cartFeedback: document.getElementById('cartFeedback'),
  btnClearCart: document.getElementById('btnClearCart'),
  btnSendCartWhatsapp: document.getElementById('btnSendCartWhatsapp'),
  cartAdminPanel: document.getElementById('cartAdminPanel'),
  cfgNtfyTopic: document.getElementById('cfgNtfyTopic'),
  btnGerarNtfy: document.getElementById('btnGerarNtfy'),
  btnSaveWhatsappConfig: document.getElementById('btnSaveWhatsappConfig'),
  cfgWhatsappFeedback: document.getElementById('cfgWhatsappFeedback'),
  btnVerTabelaPedidos: document.getElementById('btnVerTabelaPedidos'),
  btnOpenPedidosRecebidos: document.getElementById('btnOpenPedidosRecebidos'),
  pedidosRecebidosCount: document.getElementById('pedidosRecebidosCount'),
  pedidosAdminModal: document.getElementById('pedidosAdminModal'),
  closePedidosAdminModal: document.getElementById('closePedidosAdminModal'),
  btnClosePedidosAdmin: document.getElementById('btnClosePedidosAdmin'),
  pedidosSearchInput: document.getElementById('pedidosSearchInput'),
  btnRefreshPedidos: document.getElementById('btnRefreshPedidos'),
  btnExportPedidosCsv: document.getElementById('btnExportPedidosCsv'),
  pedidosTableBody: document.getElementById('pedidosTableBody'),
};

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message, type) {
  if (!els.toast) return;
  els.toast.textContent = message;
  els.toast.className = 'g-toast show ' + (type || '');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => { els.toast.classList.remove('show'); }, 3200);
}

async function api(url, options) {
  const opts = Object.assign({ credentials: 'same-origin' }, options || {});
  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || data.erro || 'Erro na requisi\u00e7\u00e3o.');
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function normalizeUploadUrl(rawUrl) {
  if (!rawUrl) return '';
  let url = String(rawUrl).trim().replace(/\\/g, '/');
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:') || url.startsWith('blob:')) return url;
  if (url.startsWith('/uploads/')) return url;
  if (url.startsWith('uploads/')) return '/' + url;
  if (url.startsWith('/')) return url;
  return '/uploads/' + url.replace(/^\/+/, '');
}

function formatDateBR(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('pt-BR');
}

function photoMatchesSubmenu(photo, submenuId) {
  if (photo == null) return false;
  if (photo.submenu_id == null || String(photo.submenu_id).trim() === '') return false;
  return String(photo.submenu_id) === String(submenuId);
}
function getVisibleSubmenus() {
  return state.submenus.filter((s) => s && s.id != null);
}
function getPhotosForSubmenu(id) {
  return state.photos.filter((p) => photoMatchesSubmenu(p, id));
}
function photoCountForSubmenu(id) {
  return getPhotosForSubmenu(id).length;
}

function getActiveSubmenuName() {
  if (state.activeSubmenuId === 'all') return 'Geral';
  const found = state.submenus.find((s) => String(s.id) === String(state.activeSubmenuId));
  return found ? found.nome : 'Geral';
}

function getFilteredPhotos() {
  if (state.activeSubmenuId === 'all') return [...state.photos];
  return getPhotosForSubmenu(state.activeSubmenuId);
}

function renderSubmenuSidebar() {
  if (!els.submenuList) return;
  const submenus = getVisibleSubmenus();
  const total = submenus.reduce((acc, item) => acc + photoCountForSubmenu(item.id), 0);
  const items = [
    { id: 'all', nome: 'Geral', count: total },
    ...submenus.map((sm) => ({ id: sm.id, nome: sm.nome, count: photoCountForSubmenu(sm.id) })),
  ];
  els.submenuList.innerHTML = items.map((item) => {
    const active = String(state.activeSubmenuId) === String(item.id) ? ' active' : '';
    return '<button type="button" class="g-submenu-item' + active + '" data-submenu-id="' + escapeHtml(item.id) + '">' +
      '<span class="g-submenu-name">' + escapeHtml(item.nome) + '</span>' +
      '<span class="g-count">' + item.count + '</span>' +
    '</button>';
  }).join('');
}

function renderSubmenuManageList() {
  if (!els.submenuManageList) return;
  if (!state.submenus.length) {
    els.submenuManageList.innerHTML = '<p class="g-hint" style="margin:6px 0 0;">Nenhuma categoria cadastrada ainda.</p>';
    return;
  }
  els.submenuManageList.innerHTML = state.submenus.map((s) => {
    const visivel = Number(s.visivel) !== 0;
    const desc = escapeHtml(s.descricao || '');
    return `
    <div class="g-manage-pill ${visivel ? '' : 'is-hidden-cat'}" data-submenu-row="${escapeHtml(s.id)}">
      <div class="g-manage-pill-top">
        <span class="g-manage-pill-name">${escapeHtml(s.nome)}</span>
        <span class="g-manage-pill-actions">
          <label class="cat-vis-wrap cat-vis-wrap-manage" title="Vis\u00edvel para visitantes (marque para exibir / desmarque para ocultar)">
            <input type="checkbox" class="cat-visibility-flag" data-toggle-visibilidade="${escapeHtml(s.id)}" ${visivel ? 'checked' : ''} aria-label="Categoria vis\u00edvel para visitantes">
            <span class="cat-vis-text">${visivel ? 'Vis\u00edvel' : 'Oculta'}</span>
          </label>
          <button type="button" data-delete-submenu="${escapeHtml(s.id)}" aria-label="Excluir categoria ${escapeHtml(s.nome)}" title="Excluir categoria">&times;</button>
        </span>
      </div>
      <div class="g-manage-pill-desc-row">
        <input type="text" class="g-input g-input-sm g-submenu-desc-edit" data-submenu-desc="${escapeHtml(s.id)}" value="${desc}" maxlength="180" placeholder="Descri\u00e7\u00e3o / aviso do grupo (opcional)">
        <button type="button" class="g-btn g-btn-ghost g-btn-xs" data-save-submenu="${escapeHtml(s.id)}">Salvar</button>
      </div>
    </div>`;
  }).join('');
}

function renderSubmenuSelect() {
  if (!els.photoSubmenu) return;
  const term = String((els.photoSubmenuSearch && els.photoSubmenuSearch.value) || '').trim().toLowerCase();
  const filtered = state.submenus.filter((s) => String(s.nome || '').toLowerCase().includes(term));
  const current = String(els.photoSubmenu.value || '');
  const options = ['<option value="">Sem categoria</option>']
    .concat(filtered.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.nome)}</option>`));
  els.photoSubmenu.innerHTML = options.join('');
  if (current && Array.from(els.photoSubmenu.options).some((o) => o.value === current)) {
    els.photoSubmenu.value = current;
  } else if (current) {
    const opt = document.createElement('option');
    opt.value = current;
    opt.textContent = 'Categoria original (indispon\u00edvel)';
    els.photoSubmenu.appendChild(opt);
    els.photoSubmenu.value = current;
  }
}

function normalizeFocusY(value) {
  const v = String(value == null ? '' : value).trim().toLowerCase();
  if (v === 'top' || v === 'bottom' || v === 'center') return v;
  return 'center';
}

function loadCart() {
  try { localStorage.removeItem(CART_STORAGE_KEY); } catch (_) {}
  state.cart = [];
}

function saveCart() {
  // Carrinho não persiste em cache: fechou a página, limpa tudo.
}

function isInCart(id) {
  const n = Number(id);
  return state.cart.some((item) => Number(item.id) === n);
}

function getCartCount() {
  return state.cart.length;
}

function updateCartBadge() {
  if (!els.cartBadge) return;
  const count = getCartCount();
  els.cartBadge.textContent = String(count);
  els.cartBadge.classList.toggle('is-empty', count === 0);
  if (els.btnOpenCart) {
    const label = count === 1 ? 'Abrir pedido (1 item)' : `Abrir pedido (${count} itens)`;
    els.btnOpenCart.setAttribute('aria-label', label);
  }
}

function setCartFeedback(message, type) {
  if (!els.cartFeedback) return;
  els.cartFeedback.textContent = message || '';
  els.cartFeedback.className = 'g-form-feedback' + (type === 'success' ? ' success' : '');
}

function syncCartWithPhotos() {
  if (!state.cart.length || !state.photos.length) return;
  let changed = false;
  state.cart = state.cart.map((item) => {
    const photo = state.photos.find((p) => Number(p.id) === Number(item.id));
    if (!photo) return item;
    const titulo = String(photo.titulo || item.titulo || 'Item').slice(0, 160);
    const submenu_nome = String(photo.submenu_nome || '').slice(0, 120);
    if (titulo !== item.titulo || submenu_nome !== item.submenu_nome) {
      changed = true;
      return { ...item, titulo, submenu_nome };
    }
    return item;
  });
  if (changed) saveCart();
}

function renderCart() {
  if (!els.cartList || !els.cartEmpty) return;
  const items = state.cart;
  if (!items.length) {
    els.cartList.innerHTML = '';
    els.cartEmpty.classList.add('show');
    if (els.cartFormWrap) els.cartFormWrap.classList.add('is-hidden');
    if (els.btnSendCartWhatsapp) els.btnSendCartWhatsapp.disabled = true;
    if (els.btnClearCart) els.btnClearCart.disabled = true;
    return;
  }
  els.cartEmpty.classList.remove('show');
  if (els.cartFormWrap) els.cartFormWrap.classList.remove('is-hidden');
  if (els.btnSendCartWhatsapp) els.btnSendCartWhatsapp.disabled = false;
  if (els.btnClearCart) els.btnClearCart.disabled = false;
  els.cartList.innerHTML = items.map((item) => {
    const nome = escapeHtml(item.titulo || 'Item');
    const cat = escapeHtml(item.submenu_nome || 'Sem categoria');
    return `
      <div class="g-cart-item" data-cart-id="${escapeHtml(item.id)}">
        <div class="g-cart-item-info">
          <p class="g-cart-item-name">${nome}</p>
          <p class="g-cart-item-cat">${cat}</p>
        </div>
        <button type="button" class="g-cart-item-remove" data-cart-remove="${escapeHtml(item.id)}" aria-label="Remover ${nome}" title="Remover">&times;</button>
      </div>`;
  }).join('');
}

let savedOrdersCache = [];

async function loadWhatsappConfig() {
  try {
    const cfg = await api('/api/galeria/config-whatsapp', { cache: 'no-store' });
    if (isAuthenticated()) {
      if (els.cfgNtfyTopic) els.cfgNtfyTopic.value = (cfg && cfg.ntfyTopic) || '';
    }
  } catch (_) {
    // ignora falha silenciosa
  }
}

function formatPedidoDataHoraBR(raw) {
  const s = String(raw || '').trim();
  if (!s) return '-';
  let iso = s;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(s)) {
    iso = s.replace(' ', 'T') + 'Z';
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return s;
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d).replace(',', '');
}

function formatPedidosTableRows() {
  if (!els.pedidosTableBody) return;
  const tableEl = els.pedidosTableBody.closest('table');
  const q = String((els.pedidosSearchInput && els.pedidosSearchInput.value) || '').trim().toLowerCase();
  const filtrados = q
    ? savedOrdersCache.filter((p) =>
        String(p.cliente_nome || '').toLowerCase().includes(q) ||
        String(p.cliente_contato || '').toLowerCase().includes(q) ||
        String(p.observacao || '').toLowerCase().includes(q) ||
        (p.itens || []).some((it) => String(it).toLowerCase().includes(q))
      )
    : savedOrdersCache;

  const setTableBodiesHtml = (html) => {
    if (!tableEl) {
      els.pedidosTableBody.innerHTML = html;
      return;
    }
    tableEl.querySelectorAll('tbody').forEach((tb) => {
      if (tb !== els.pedidosTableBody) tb.remove();
    });
    els.pedidosTableBody.innerHTML = '';
    els.pedidosTableBody.insertAdjacentHTML('afterend', html);
  };

  if (!filtrados.length) {
    if (tableEl) {
      tableEl.querySelectorAll('tbody').forEach((tb) => {
        if (tb !== els.pedidosTableBody) tb.remove();
      });
    }
    els.pedidosTableBody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:20px;">Nenhum pedido encontrado.</td></tr>';
    return;
  }

  const groupsHtml = filtrados.map((p) => {
    const itens = (p.itens && p.itens.length) ? p.itens : ['-'];
    const span = itens.length;
    const dataBr = formatPedidoDataHoraBR(p.criado_em);
    const telDigits = String(p.cliente_contato || '').replace(/\D/g, '');
    const telWa = telDigits.length >= 10
      ? `<a class="g-order-phone-link" href="https://wa.me/${telDigits.startsWith('55') ? telDigits : '55' + telDigits}" target="_blank" rel="noopener noreferrer">${escapeHtml(p.cliente_contato)}</a>`
      : escapeHtml(p.cliente_contato || '-');

    const rowsHtml = itens.map((it, idx) => `
      <tr>
        ${idx === 0 ? `<td rowspan="${span}"><span class="g-order-id-badge">#${escapeHtml(p.id)}</span></td>` : ''}
        ${idx === 0 ? `<td rowspan="${span}" style="white-space:nowrap;">${escapeHtml(dataBr)}</td>` : ''}
        ${idx === 0 ? `<td rowspan="${span}"><strong>${escapeHtml(p.cliente_nome || '-')}</strong></td>` : ''}
        ${idx === 0 ? `<td rowspan="${span}" style="white-space:nowrap;">${telWa}</td>` : ''}
        <td><span class="g-order-item-pill">${escapeHtml(it)}</span></td>
        ${idx === 0 ? `<td rowspan="${span}">${escapeHtml(p.observacao || '-')}</td>` : ''}
        ${idx === 0 ? `<td rowspan="${span}"><button type="button" class="g-btn g-btn-danger g-btn-sm" data-delete-saved-order="${escapeHtml(p.id)}">Excluir</button></td>` : ''}
      </tr>
    `).join('');

    return `<tbody class="g-order-group">${rowsHtml}</tbody>`;
  }).join('');

  setTableBodiesHtml(groupsHtml);
}

async function loadSavedOrders() {
  if (!isAuthenticated()) return;
  try {
    const data = await api('/api/galeria/pedidos-salvos', { cache: 'no-store' });
    savedOrdersCache = (data && data.pedidos) || [];
    if (els.pedidosRecebidosCount) {
      els.pedidosRecebidosCount.textContent = String(savedOrdersCache.length);
    }
    formatPedidosTableRows();
  } catch (err) {
    if (els.pedidosTableBody) {
      els.pedidosTableBody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:20px;">${escapeHtml(err.message || 'Erro ao carregar pedidos.')}</td></tr>`;
    }
  }
}

function exportPedidosCsv() {
  if (!savedOrdersCache.length) {
    showToast('Nenhum pedido para exportar.', 'error');
    return;
  }
  const sep = ';';
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const headers = ['ID Pedido', 'Data/Hora', 'Solicitante', 'Telefone', 'Item Escolhido', 'Observações'];
  const rows = [];
  for (const p of savedOrdersCache) {
    const itens = (p.itens && p.itens.length) ? p.itens : [''];
    const dataBr = formatPedidoDataHoraBR(p.criado_em);
    for (const item of itens) {
      rows.push([
        p.id,
        dataBr,
        p.cliente_nome || '',
        p.cliente_contato || '',
        item,
        p.observacao || '',
      ]);
    }
  }
  const lines = [headers.map(esc).join(sep), ...rows.map((r) => r.map(esc).join(sep))];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `pedidos_vitrine_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function openPedidosAdminModal() {
  if (!isAuthenticated()) return;
  closeCartModal();
  loadSavedOrders();
  openModal(els.pedidosAdminModal);
}

function closePedidosAdminModal() {
  closeModal(els.pedidosAdminModal);
}

function openCartModal() {
  setCartFeedback('', '');
  if (els.cfgWhatsappFeedback) els.cfgWhatsappFeedback.textContent = '';
  const auth = isAuthenticated();
  if (els.cartAdminPanel) els.cartAdminPanel.classList.toggle('g-is-hidden', !auth);
  renderCart();
  loadWhatsappConfig();
  if (auth) loadSavedOrders();
  openModal(els.cartModal);
}

function closeCartModal() {
  closeModal(els.cartModal);
}

function addToCart(photo) {
  if (!photo) return;
  const id = Number(photo.id);
  if (!Number.isInteger(id) || id <= 0) return;
  if (isInCart(id)) {
    showToast('Este item j\u00E1 est\u00E1 no seu pedido.', 'success');
    updateCartButtons();
    return;
  }
  if (state.cart.length >= 20) {
    showToast('Seu pedido pode ter no m\u00E1ximo 20 itens.', 'error');
    return;
  }
  state.cart.push({
    id,
    titulo: String(photo.titulo || 'Item').slice(0, 160),
    submenu_nome: String(photo.submenu_nome || '').slice(0, 120),
  });
  saveCart();
  updateCartBadge();
  renderCart();
  updateCartButtons();
  showToast('Item adicionado ao pedido.', 'success');
}

function removeFromCart(id) {
  const n = Number(id);
  const before = state.cart.length;
  state.cart = state.cart.filter((item) => Number(item.id) !== n);
  if (state.cart.length === before) return;
  saveCart();
  updateCartBadge();
  renderCart();
  updateCartButtons();
}

function clearCart() {
  if (!state.cart.length) return;
  if (!window.confirm('Limpar todos os itens do pedido?')) return;
  state.cart = [];
  saveCart();
  updateCartBadge();
  renderCart();
  updateCartButtons();
  setCartFeedback('', '');
}

function updateCartButtons() {
  // Atualiza botoes nos cards
  if (els.photoFeed) {
    els.photoFeed.querySelectorAll('[data-cart-toggle-id]').forEach((btn) => {
      const id = Number(btn.getAttribute('data-cart-toggle-id'));
      const added = isInCart(id);
      btn.classList.toggle('is-added', added);
      btn.setAttribute('aria-pressed', added ? 'true' : 'false');
      const label = btn.querySelector('.g-cart-btn-label');
      const icon = btn.querySelector('.g-cart-btn-icon');
      if (label) label.textContent = added ? 'Adicionado ao pedido' : 'Adicionar ao pedido';
      if (icon) icon.innerHTML = added ? '&#10003;' : '&#128722;';
    });
  }
  // Atualiza botao do lightbox
  if (els.btnAddToCartLightbox && state.currentPhoto) {
    const added = isInCart(state.currentPhoto.id);
    els.btnAddToCartLightbox.textContent = added ? 'Adicionado ao pedido' : 'Adicionar ao pedido';
    els.btnAddToCartLightbox.classList.toggle('is-added', added);
  }
}

async function handleSendCartWhatsapp() {
  setCartFeedback('', '');
  if (!state.cart.length) {
    setCartFeedback('Adicione ao menos um item ao pedido.', 'error');
    return;
  }
  const clienteNome = String((els.cartCustomerName && els.cartCustomerName.value) || '').trim().slice(0, 80);
  const clienteContato = String((els.cartCustomerPhone && els.cartCustomerPhone.value) || '').trim().slice(0, 40);
  const observacao = String((els.cartNote && els.cartNote.value) || '').trim().slice(0, 300);
  const website = String((els.cartWebsite && els.cartWebsite.value) || '').trim(); // honeypot
  const itemIds = state.cart.map((it) => Number(it.id)).filter((n) => Number.isInteger(n) && n > 0);

  if (clienteNome.length < 2) {
    setCartFeedback('Informe seu nome para enviar o pedido.', 'error');
    if (els.cartCustomerName) els.cartCustomerName.focus();
    return;
  }
  if (clienteContato.replace(/\D/g, '').length < 8) {
    setCartFeedback('Informe um telefone/WhatsApp válido para contato.', 'error');
    if (els.cartCustomerPhone) els.cartCustomerPhone.focus();
    return;
  }
  if (observacao.length < 2) {
    setCartFeedback('Informe as observações do pedido.', 'error');
    if (els.cartNote) els.cartNote.focus();
    return;
  }

  if (els.btnSendCartWhatsapp) { els.btnSendCartWhatsapp.disabled = true; els.btnSendCartWhatsapp.textContent = 'Enviando...'; }
  try {
    const res = await fetch('/api/galeria/pedido-whatsapp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemIds, clienteNome, clienteContato, observacao, website }),
    });
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      let msg = (data && data.error) ? String(data.error) : '';
      if (!msg) {
        if (res.status === 429) msg = 'Muitas tentativas em pouco tempo. Aguarde alguns minutos antes de tentar novamente.';
        else if (res.status === 400) msg = 'N\u00E3o foi poss\u00EDvel enviar o pedido. Verifique os itens selecionados.';
        else if (res.status === 503) msg = 'O canal de atendimento via WhatsApp ainda n\u00E3o est\u00E1 configurado no servidor.';
        else msg = 'N\u00E3o foi poss\u00EDvel preparar o pedido. Tente novamente.';
      }
      setCartFeedback(msg, 'error');
      showToast(msg, 'error');
      return;
    }

    if (data && data.mode === 'saved') {
      const msg = String(data.message || 'Pedido salvo no site com sucesso!');
      state.cart = [];
      updateCartBadge();
      renderCart();
      updateCartButtons();
      if (els.cartCustomerName) els.cartCustomerName.value = '';
      if (els.cartCustomerPhone) els.cartCustomerPhone.value = '';
      if (els.cartNote) els.cartNote.value = '';
      setCartFeedback(msg, 'success');
      showToast(msg, 'success');
      if (isAuthenticated()) loadSavedOrders();
      return;
    }

    const url = data && data.url ? String(data.url) : '';
    if (!url) {
      const msg = 'Resposta inv\u00E1lida do servidor.';
      setCartFeedback(msg, 'error');
      showToast(msg, 'error');
      return;
    }
    setCartFeedback('Abrindo o WhatsApp...', 'success');
    window.open(url, '_blank', 'noopener,noreferrer');
  } catch (_err) {
    const msg = 'N\u00E3o foi poss\u00EDvel conectar ao servidor. Tente novamente.';
    setCartFeedback(msg, 'error');
    showToast(msg, 'error');
  } finally {
    if (els.btnSendCartWhatsapp) {
      els.btnSendCartWhatsapp.disabled = getCartCount() === 0;
      els.btnSendCartWhatsapp.textContent = 'Enviar Pedido';
    }
  }
}

function renderPhotoCard(p) {
  const safeTitle = escapeHtml(p.titulo || 'Sem t\u00edtulo');
  const safeDesc = escapeHtml(p.descricao || '').replace(/\n/g, '<br>');
  const img = normalizeUploadUrl(p.imagem_url || p.url || (p.arquivo ? '/uploads/' + String(p.arquivo).replace(/^\/+/, '') : ''));
  const canManage = isAuthenticated();
  const visivel = p.submenu_id == null ? true : Number(p.submenu_visivel) !== 0;
  const hiddenBadge = (canManage && p.submenu_id != null && !visivel) ? '<span class="g-card-hidden">Oculta</span>' : '';
  const focusY = normalizeFocusY(p.foco_y);
  const inCart = isInCart(p.id);
  const cartBtnClass = inCart ? 'g-card-cart-btn is-added' : 'g-card-cart-btn';
  const cartBtnLabel = inCart ? 'Adicionado ao pedido' : 'Adicionar ao pedido';
  const cartBtnIcon = inCart ? '&#10003;' : '&#128722;';
  const cartPressed = inCart ? 'true' : 'false';

  return `
  <article class="g-card ${(!visivel && canManage) ? 'is-hidden-cat' : ''}" data-photo-id="${p.id}" data-submenu-id="${p.submenu_id == null ? '' : String(p.submenu_id)}" role="button" tabindex="0" aria-label="Abrir foto ${safeTitle}">
    <div class="g-card-media">
      <img src="${escapeHtml(img)}" alt="${safeTitle}" loading="lazy" style="object-position:${focusY};">
    </div>
    <div class="g-card-body">
      <div class="g-card-topline">
        <span class="g-tag">${escapeHtml(p.submenu_nome || 'Sem categoria')}</span>
        ${hiddenBadge}
      </div>
      <h3 class="g-card-title">${safeTitle}</h3>
      <p class="g-card-desc">${safeDesc || '<span class="muted">Sem descri\u00e7\u00e3o</span>'}</p>
      <button type="button" class="${cartBtnClass}" data-cart-toggle-id="${escapeHtml(p.id)}" aria-pressed="${cartPressed}" aria-label="${cartBtnLabel}: ${safeTitle}">
        <span class="g-cart-btn-icon" aria-hidden="true">${cartBtnIcon}</span>
        <span class="g-cart-btn-label">${cartBtnLabel}</span>
      </button>
    </div>
  </article>`;
}
function renderFeed() {
  if (!els.photoFeed) return;
  const list = getFilteredPhotos();
  const activeName = getActiveSubmenuName();
  const totalGeral = getVisibleSubmenus().reduce((acc, s) => acc + photoCountForSubmenu(s.id), 0);
  if (els.feedTitle) els.feedTitle.textContent = activeName;
  if (els.feedSub) els.feedSub.textContent = activeName === 'Geral' ? 'Todas as fotos publicadas' : `Fotos em "${activeName}"`;
  if (els.photoCount) els.photoCount.textContent = String(state.activeSubmenuId === 'all' ? totalGeral : list.length);

  if (!list.length) {
    els.photoFeed.classList.remove('is-grouped');
    els.photoFeed.innerHTML = '';
    if (els.emptyState) els.emptyState.classList.add('show');
    return;
  }
  if (els.emptyState) els.emptyState.classList.remove('show');

  if (state.activeSubmenuId !== 'all') {
    const activeSub = state.submenus.find((sm) => String(sm.id) === String(state.activeSubmenuId));
    const desc = activeSub && activeSub.descricao ? String(activeSub.descricao).trim() : '';
    els.photoFeed.classList.remove('is-grouped');
    const descHtml = desc ? `<div class="g-group-desc-wrap"><p class="g-group-desc">${escapeHtml(desc)}</p></div>` : '';
    els.photoFeed.innerHTML = descHtml + list.map(renderPhotoCard).join('');
    return;
  }
  const groups = [];
  getVisibleSubmenus().forEach((s) => {
    const photos = getPhotosForSubmenu(s.id);
    if (photos.length) groups.push({ name: s.nome, desc: s.descricao || '', photos });
  });

  const showGrouped = groups.length > 1 || (state.activeSubmenuId === 'all' && groups.length === 1);
  if (showGrouped) {
    els.photoFeed.classList.add('is-grouped');
    els.photoFeed.innerHTML = groups.map((group) => {
      const countLabel = group.photos.length === 1 ? '1 foto' : `${group.photos.length} fotos`;
      const descHtml = group.desc ? `<p class="g-group-desc">${escapeHtml(group.desc)}</p>` : '';
      return `
      <section class="g-section-group">
        <div class="g-section-header">
          <h3 class="g-section-title">${escapeHtml(group.name)}</h3>
          <span class="g-section-count">${countLabel}</span>
        </div>
        ${descHtml}
        <div class="g-feed g-feed-cards">
          ${group.photos.map(renderPhotoCard).join('')}
        </div>
      </section>`;
    }).join('');
    return;
  }

  els.photoFeed.classList.remove('is-grouped');
  els.photoFeed.innerHTML = list.map(renderPhotoCard).join('');
}
function renderAll() {
  renderSubmenuSidebar();
  renderSubmenuManageList();
  renderSubmenuSelect();
  renderFeed();
}

async function loadSubmenus() {
  const data = await api('/api/galeria/submenus', { cache: 'no-store' });
  state.submenus = Array.isArray(data) ? data : (Array.isArray(data && data.submenus) ? data.submenus : []);
}

async function loadPhotos() {
  const data = await api('/api/galeria/fotos', { cache: 'no-store' });
  state.photos = Array.isArray(data) ? data : (Array.isArray(data && data.fotos) ? data.fotos : []);
}

async function refreshAll() {
  const [subRes, photoRes] = await Promise.allSettled([loadSubmenus(), loadPhotos()]);
  if (subRes.status === 'rejected') throw subRes.reason;
  if (photoRes.status === 'rejected') throw photoRes.reason;
  if (state.activeSubmenuId !== 'all' && !state.submenus.some((s) => Number(s.id) === Number(state.activeSubmenuId))) {
    state.activeSubmenuId = 'all';
  }
  syncCartWithPhotos();
  renderAll();
  updateCartBadge();
  renderCart();
  updateCartButtons();
}

function setFeedback(message, type) {
  if (!els.formFeedback) return;
  els.formFeedback.textContent = message || '';
  els.formFeedback.className = 'g-form-feedback' + (type === 'success' ? ' success' : '');
}

function setSubmenuFeedback(message, type) {
  if (!els.submenuFeedback) return;
  els.submenuFeedback.textContent = message || '';
  els.submenuFeedback.className = 'g-form-feedback' + (type === 'success' ? ' success' : '');
}


function resetPhotoForm() {
  if (els.photoForm) els.photoForm.reset();
  if (els.photoFile) els.photoFile.value = '';
  if (els.photoPreview) { els.photoPreview.removeAttribute('src'); els.photoPreview.alt = 'Pr\u00e9-visualiza\u00e7\u00e3o'; }
  if (els.photoPreviewWrap) els.photoPreviewWrap.classList.remove('show');
  if (els.photoSubmenuSearch) els.photoSubmenuSearch.value = '';
  if (els.photoSubmenu) els.photoSubmenu.value = '';
  renderSubmenuSelect();
  setFeedback('', '');
}

async function handleCreateSubmenu() {
  const nome = String((els.submenuNameInput && els.submenuNameInput.value) || '').trim();
  setSubmenuFeedback('', '');
  if (!nome) {
    setSubmenuFeedback('Informe o nome da categoria.', 'error');
    showToast('Informe o nome da categoria.', 'error');
    return;
  }
  if (els.btnCreateSubmenu) { els.btnCreateSubmenu.disabled = true; els.btnCreateSubmenu.textContent = 'Criando...'; }
  const descricao = String((els.submenuDescInput && els.submenuDescInput.value) || '').trim();
  try {
    await api('/api/galeria/submenus', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nome, descricao, visivel: 1 }),
    });
    if (els.submenuNameInput) els.submenuNameInput.value = '';
    if (els.submenuDescInput) els.submenuDescInput.value = '';
    setSubmenuFeedback('Categoria criada com sucesso.', 'success');
    showToast('Categoria criada.', 'success');
    await refreshAll();
  } catch (err) {
    setSubmenuFeedback(err.message || 'Erro ao criar categoria.', 'error');
    showToast(err.message || 'Erro ao criar categoria.', 'error');
  } finally {
    if (els.btnCreateSubmenu) { els.btnCreateSubmenu.disabled = false; els.btnCreateSubmenu.textContent = 'Criar Categoria'; }
  }
}

function openModal(modal) {
  if (!modal) return;
  modal.classList.add('open');
  document.body.style.overflow = 'hidden';
}

function closeModal(modal) {
  if (!modal) return;
  modal.classList.remove('open');
  if (!document.querySelector('.g-modal-overlay.open')) document.body.style.overflow = '';
}

function openSubmenusModal() {
  setSubmenuFeedback('', '');
  renderSubmenuManageList();
  openModal(els.submenusModal);
}

function closeSubmenusModal() {
  closeModal(els.submenusModal);
}

function openPostarFotoModal(photo) {
  renderSubmenuSelect();
  setFeedback('', '');
  if (els.photoSubmenuSearch) els.photoSubmenuSearch.value = '';
  if (photo && photo.id) {
    state.editingPhotoId = Number(photo.id);
    if (els.photoTitle) els.photoTitle.value = photo.titulo || '';
    if (els.photoDesc) els.photoDesc.value = photo.descricao || '';
    if (els.photoSubmenu) els.photoSubmenu.value = photo.submenu_id ? String(photo.submenu_id) : '';
    if (els.photoPreview && photo.imagem_url) {
      els.photoPreview.src = photo.imagem_url;
      if (els.photoPreviewWrap) els.photoPreviewWrap.classList.add('show');
    }
    if (els.photoFile) els.photoFile.value = '';
    const titleEl = document.getElementById('postarFotoModalTitle');
    const eyebrow = document.getElementById('postarFotoEyebrow');
    if (titleEl) titleEl.textContent = 'Editar postagem';
    if (eyebrow) eyebrow.textContent = 'EDI\u00c7\u00c3O';
    if (els.btnPublish) els.btnPublish.textContent = 'Salvar altera\u00e7\u00f5es';
  } else {
    state.editingPhotoId = null;
    resetPhotoForm();
    const titleEl = document.getElementById('postarFotoModalTitle');
    const eyebrow = document.getElementById('postarFotoEyebrow');
    if (titleEl) titleEl.textContent = 'Postar Foto';
    if (eyebrow) eyebrow.textContent = 'NOVA PUBLICA\u00c7\u00c3O';
    if (els.btnPublish) els.btnPublish.textContent = 'Publicar Foto';
  }
  openModal(els.postarFotoModal);
}

function closePostarFotoModal() {
  closeModal(els.postarFotoModal);
}

function openLightbox(photo) {
  state.currentPhoto = photo;
  if (!photo) return;
  if (els.lightboxImage) {
    els.lightboxImage.src = photo.imagem_url || '';
    els.lightboxImage.alt = photo.titulo || 'Foto';
  }
  if (els.lightboxSubmenu) els.lightboxSubmenu.textContent = photo.submenu_nome || 'Sem categoria';
  if (els.lightboxTitle) els.lightboxTitle.textContent = photo.titulo || 'Sem t\u00edtulo';
  if (els.lightboxDesc) els.lightboxDesc.textContent = photo.descricao || 'Sem descri\u00e7\u00e3o.';
  if (els.lightboxDate) {
    const d = formatDateBR(photo.criado_em);
    els.lightboxDate.textContent = d ? `Publicada em ${d}` : '';
  }
  const canEdit = isAuthenticated();
  if (els.btnEditPhoto) {
    els.btnEditPhoto.hidden = !canEdit;
    els.btnEditPhoto.style.display = canEdit ? '' : 'none';
  }
  if (els.btnDeletePhoto) {
    els.btnDeletePhoto.hidden = !canEdit;
    els.btnDeletePhoto.style.display = canEdit ? '' : 'none';
  }
  if (els.btnAddToCartLightbox) {
    const added = isInCart(photo.id);
    els.btnAddToCartLightbox.hidden = false;
    els.btnAddToCartLightbox.style.display = '';
    els.btnAddToCartLightbox.textContent = added ? 'Adicionado ao pedido' : 'Adicionar ao pedido';
    els.btnAddToCartLightbox.classList.toggle('is-added', added);
  }
  openModal(els.lightboxModal);
}

function closeLightbox() {
  closeModal(els.lightboxModal);
  state.currentPhoto = null;
  if (els.lightboxImage) { els.lightboxImage.removeAttribute('src'); els.lightboxImage.alt = ''; }
}


async function handleDeleteSubmenu(id) {
  if (!isAuthenticated()) return;
  const sub = state.submenus.find((sm) => Number(sm.id) === Number(id));
  const nome = sub ? sub.nome : 'esta categoria';
  if (!window.confirm(`Excluir a categoria "${nome}"? As fotos continuam existindo e ir\u00e3o para "Geral".`)) return;
  try {
    await api(`/api/galeria/submenus/${id}`, { method: 'DELETE' });
    if (String(state.activeSubmenuId) === String(id)) state.activeSubmenuId = 'all';
    await refreshAll();
    showToast('Categoria exclu\u00edda.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function handleSaveSubmenuMeta(id) {
  if (!isAuthenticated()) return;
  const subId = Number(id);
  if (!Number.isInteger(subId) || subId <= 0) return;
  const row = els.submenuManageList ? els.submenuManageList.querySelector('[data-submenu-row="' + subId + '"]') : null;
  const sub = state.submenus.find((sm) => Number(sm.id) === subId);
  if (!sub) return;
  const nome = String((sub && sub.nome) || '').trim();
  const descEl = row ? row.querySelector('[data-submenu-desc]') : null;
  const descricao = String((descEl && descEl.value) || '').trim();
  try {
    const data = await api('/api/galeria/submenus/' + subId, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nome, descricao })
    });
    state.submenus = state.submenus.map((sm) => Number(sm.id) === subId ? Object.assign({}, sm, { descricao: (data && data.descricao) != null ? String(data.descricao) : descricao, nome: (data && data.nome) || nome }) : sm);
    renderSubmenuSidebar();
    renderSubmenuManageList();
    renderFeed();
    showToast('Categoria atualizada.', 'success');
  } catch (err) {
    showToast(err.message || 'Erro ao atualizar categoria.', 'error');
  }
}

async function handleToggleSubmenuVisibility(id, visivel, checkboxEl) {
  if (!isAuthenticated()) return;
  const subId = Number(id);
  if (!Number.isInteger(subId) || subId <= 0) return;
  const key = String(subId);
  if (state.pendingVisibilityIds.has(key)) return;
  state.pendingVisibilityIds.add(key);
  if (checkboxEl) checkboxEl.disabled = true;
  try {
    const res = await fetch('/api/galeria/submenus/' + encodeURIComponent(subId) + '/visibilidade', {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ visivel: visivel ? 1 : 0 })
    });
    const text = await res.text();
    let data = {};
    try { data = JSON.parse(text); } catch (_) {}
    if (!res.ok) {
      if (checkboxEl) checkboxEl.checked = !visivel;
      throw new Error((data && data.error) || ('HTTP ' + res.status));
    }
    const updatedVisivel = Number(data && data.visivel) === 0 ? 0 : 1;
    state.submenus = state.submenus.map((sm) => Number(sm.id) === subId ? Object.assign({}, sm, { visivel: updatedVisivel }) : sm);
    renderSubmenuSidebar();
    renderSubmenuManageList();
    renderSubmenuSelect();
    renderFeed();
    showToast(updatedVisivel ? 'Categoria vis\u00edvel para visitantes.' : 'Categoria oculta para visitantes.', 'success');
  } catch (err) {
    if (checkboxEl) checkboxEl.checked = !visivel;
    showToast(err.message || 'Erro ao atualizar visibilidade da categoria.', 'error');
  } finally {
    state.pendingVisibilityIds.delete(key);
    if (checkboxEl) checkboxEl.disabled = false;
  }
}

async function handlePublishPhoto(e) {
  e.preventDefault();
  if (!isAuthenticated()) { showToast('Fa\u00e7a login para publicar fotos.', 'error'); return; }
  setFeedback('', '');
  const file = els.photoFile && els.photoFile.files && els.photoFile.files[0];
  const titulo = String((els.photoTitle && els.photoTitle.value) || '').trim();
  const submenuId = String((els.photoSubmenu && els.photoSubmenu.value) || '').trim();
  const descricao = String((els.photoDesc && els.photoDesc.value) || '').trim();
  const isEdit = Boolean(state.editingPhotoId);

  if (!isEdit && !file) { setFeedback('Selecione uma imagem.', 'error'); return; }
  if (!titulo) { setFeedback('Informe o t\u00edtulo da foto.', 'error'); return; }

  const fd = new FormData();
  if (file) fd.append('imagem', file);
  fd.append('titulo', titulo);
  fd.append('submenu_id', submenuId);
  fd.append('descricao', descricao);

  if (els.btnPublish) { els.btnPublish.disabled = true; els.btnPublish.textContent = isEdit ? 'Salvando...' : 'Publicando...'; }
  try {
    if (isEdit) {
      await api(`/api/galeria/fotos/${state.editingPhotoId}`, { method: 'PUT', body: fd, cache: 'no-store' });
      await refreshAll();
      showToast('Postagem atualizada.', 'success');
    } else {
      await api('/api/galeria/fotos', { method: 'POST', body: fd, cache: 'no-store' });
      await refreshAll();
      showToast('Foto publicada.', 'success');
    }
    const wasEditing = isEdit;
    resetPhotoForm();
    closePostarFotoModal();
    if (wasEditing) closeLightbox();
  } catch (err) {
    setFeedback(err.message || (isEdit ? 'Erro ao salvar.' : 'Erro ao publicar.'), 'error');
    showToast(err.message, 'error');
  } finally {
    if (els.btnPublish) { els.btnPublish.disabled = false; els.btnPublish.textContent = state.editingPhotoId ? 'Salvar altera\u00e7\u00f5es' : 'Publicar Foto'; }
  }
}

async function handleDeletePhoto() {
  if (!isAuthenticated() || !state.currentPhoto) return;
  const nome = state.currentPhoto.titulo || 'esta foto';
  if (!window.confirm(`Excluir a postagem "${nome}"?`)) return;
  try {
    await api(`/api/galeria/fotos/${state.currentPhoto.id}`, { method: 'DELETE', cache: 'no-store' });
    await refreshAll();
    closeLightbox();
    showToast('Foto exclu\u00edda.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function bindEvents() {
  if (els.btnOpenSubmenus) els.btnOpenSubmenus.addEventListener('click', () => { if (!isAuthenticated()) return; openSubmenusModal(); });
  if (els.closeSubmenusModal) els.closeSubmenusModal.addEventListener('click', closeSubmenusModal);
  if (els.btnCancelSubmenus) els.btnCancelSubmenus.addEventListener('click', closeSubmenusModal);

  if (els.btnOpenPostarFoto) els.btnOpenPostarFoto.addEventListener('click', () => { if (!isAuthenticated()) return; openPostarFotoModal(); });
  if (els.closePostarFotoModal) els.closePostarFotoModal.addEventListener('click', closePostarFotoModal);
  if (els.btnCancelPostarFoto) els.btnCancelPostarFoto.addEventListener('click', closePostarFotoModal);

  if (els.closeLightbox) els.closeLightbox.addEventListener('click', closeLightbox);
  if (els.lightboxModal) {
    els.lightboxModal.addEventListener('click', (e) => {
      if (e.target === els.lightboxModal) closeLightbox();
    });
  }

  if (els.btnOpenCart) els.btnOpenCart.addEventListener('click', openCartModal);
  if (els.closeCartModal) els.closeCartModal.addEventListener('click', closeCartModal);
  if (els.cartModal) {
    els.cartModal.addEventListener('click', (e) => {
      if (e.target === els.cartModal) closeCartModal();
    });
  }
  if (els.btnClearCart) els.btnClearCart.addEventListener('click', clearCart);
  if (els.btnSendCartWhatsapp) els.btnSendCartWhatsapp.addEventListener('click', handleSendCartWhatsapp);
  if (els.btnGerarNtfy) {
    els.btnGerarNtfy.addEventListener('click', () => {
      const rand = Math.random().toString(36).slice(2, 10);
      if (els.cfgNtfyTopic) els.cfgNtfyTopic.value = `vitrine-pedidos-${rand}`;
    });
  }
  if (els.btnSaveWhatsappConfig) {
    els.btnSaveWhatsappConfig.addEventListener('click', async () => {
      if (!isAuthenticated()) return;
      if (els.cfgWhatsappFeedback) {
        els.cfgWhatsappFeedback.textContent = '';
        els.cfgWhatsappFeedback.className = 'g-form-feedback';
      }
      try {
        const res = await api('/api/galeria/config-whatsapp', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            whatsappNumero: '',
            ntfyTopic: (els.cfgNtfyTopic && els.cfgNtfyTopic.value) || '',
          }),
        });
        await loadWhatsappConfig();
        if (els.cfgWhatsappFeedback) {
          els.cfgWhatsappFeedback.textContent = res.ntfyTopic
            ? `Notificação ativa no tópico "${res.ntfyTopic}".`
            : 'Notificação no celular desativada (pedidos continuam salvos na tabela).';
          els.cfgWhatsappFeedback.className = 'g-form-feedback success';
        }
      } catch (err) {
        if (els.cfgWhatsappFeedback) {
          els.cfgWhatsappFeedback.textContent = err.message || 'Erro ao salvar configuração.';
          els.cfgWhatsappFeedback.className = 'g-form-feedback';
        }
      }
    });
  }
  if (els.btnVerTabelaPedidos) els.btnVerTabelaPedidos.addEventListener('click', openPedidosAdminModal);
  if (els.btnOpenPedidosRecebidos) els.btnOpenPedidosRecebidos.addEventListener('click', () => { if (isAuthenticated()) openPedidosAdminModal(); });
  if (els.closePedidosAdminModal) els.closePedidosAdminModal.addEventListener('click', closePedidosAdminModal);
  if (els.btnClosePedidosAdmin) els.btnClosePedidosAdmin.addEventListener('click', closePedidosAdminModal);
  if (els.pedidosAdminModal) {
    els.pedidosAdminModal.addEventListener('click', (e) => {
      if (e.target === els.pedidosAdminModal) closePedidosAdminModal();
    });
  }
  if (els.btnRefreshPedidos) els.btnRefreshPedidos.addEventListener('click', loadSavedOrders);
  if (els.pedidosSearchInput) els.pedidosSearchInput.addEventListener('input', formatPedidosTableRows);
  if (els.btnExportPedidosCsv) els.btnExportPedidosCsv.addEventListener('click', exportPedidosCsv);
  if (els.pedidosAdminModal) {
    els.pedidosAdminModal.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-delete-saved-order]');
      if (!btn || !isAuthenticated()) return;
      const id = btn.getAttribute('data-delete-saved-order');
      if (!id || !window.confirm(`Excluir o pedido #${id}?`)) return;
      try {
        await api(`/api/galeria/pedidos-salvos/${encodeURIComponent(id)}`, { method: 'DELETE' });
        loadSavedOrders();
      } catch (err) {
        showToast(err.message || 'Erro ao excluir pedido.', 'error');
      }
    });
  }
  if (els.cartList) {
    els.cartList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cart-remove]');
      if (!btn) return;
      removeFromCart(btn.getAttribute('data-cart-remove'));
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeLightbox();
      closeSubmenusModal();
      closePostarFotoModal();
      closeCartModal();
    }
  });

  if (els.submenuList) {
    els.submenuList.addEventListener('click', (e) => {
      if (e.target.closest('[data-toggle-visibilidade]') || e.target.closest('.cat-vis-wrap') || e.target.closest('.cat-vis-label')) return;
      const btn = e.target.closest('[data-submenu-id]');
      if (!btn) return;
      const val = btn.getAttribute('data-submenu-id');
      if (val === 'all') state.activeSubmenuId = 'all';
      else state.activeSubmenuId = Number(val);
      renderSubmenuSidebar();
      renderFeed();
    });
    els.submenuList.addEventListener('change', (e) => {
      const toggle = e.target.closest('[data-toggle-visibilidade]');
      if (!toggle) return;
      e.stopPropagation();
      handleToggleSubmenuVisibility(toggle.getAttribute('data-toggle-visibilidade'), toggle.checked, toggle);
    });
  }

  if (els.submenuManageList) {
    els.submenuManageList.addEventListener('click', (e) => {
      const saveBtn = e.target.closest('[data-save-submenu]');
      if (saveBtn) {
        handleSaveSubmenuMeta(saveBtn.getAttribute('data-save-submenu'));
        return;
      }
      if (e.target.closest('[data-toggle-visibilidade]') || e.target.closest('.cat-vis-wrap') || e.target.closest('.cat-vis-label') || e.target.closest('[data-submenu-desc]')) return;
      const btn = e.target.closest('[data-delete-submenu]');
      if (!btn) return;
      handleDeleteSubmenu(btn.getAttribute('data-delete-submenu'));
    });
    els.submenuManageList.addEventListener('change', (e) => {
      const toggle = e.target.closest('[data-toggle-visibilidade]');
      if (!toggle) return;
      e.stopPropagation();
      handleToggleSubmenuVisibility(toggle.getAttribute('data-toggle-visibilidade'), toggle.checked, toggle);
    });
  }

  if (els.btnCreateSubmenu) els.btnCreateSubmenu.addEventListener('click', handleCreateSubmenu);
  if (els.submenuNameInput) {
    els.submenuNameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); handleCreateSubmenu(); }
    });
  }

  if (els.photoSubmenuSearch) {
    els.photoSubmenuSearch.addEventListener('input', renderSubmenuSelect);
  }

  if (els.photoFile) {
    els.photoFile.addEventListener('change', () => {
      const file = els.photoFile.files && els.photoFile.files[0];
      if (!file) {
        if (els.photoPreviewWrap) els.photoPreviewWrap.classList.remove('show');
        if (els.photoPreview) els.photoPreview.removeAttribute('src');
        return;
      }
      const url = URL.createObjectURL(file);
      if (els.photoPreview) {
        els.photoPreview.onload = () => URL.revokeObjectURL(url);
        els.photoPreview.src = url;
      }
      if (els.photoPreviewWrap) els.photoPreviewWrap.classList.add('show');
    });
  }

  if (els.photoForm) els.photoForm.addEventListener('submit', handlePublishPhoto);
  if (els.btnDeletePhoto) els.btnDeletePhoto.addEventListener('click', () => { if (!isAuthenticated()) return; handleDeletePhoto(); });
  if (els.btnEditPhoto) els.btnEditPhoto.addEventListener('click', () => {
    if (!isAuthenticated() || !state.currentPhoto) return;
    const photo = state.currentPhoto;
    closeLightbox();
    openPostarFotoModal(photo);
  });


  if (els.photoFeed) {
    els.photoFeed.addEventListener('click', (e) => {
      const cartBtn = e.target.closest('[data-cart-toggle-id]');
      if (cartBtn) {
        e.preventDefault();
        e.stopPropagation();
        const id = Number(cartBtn.getAttribute('data-cart-toggle-id'));
        if (!Number.isFinite(id)) return;
        if (isInCart(id)) {
          removeFromCart(id);
          showToast('Item removido do pedido.', 'success');
        } else {
          const photo = state.photos.find((p) => Number(p.id) === id);
          if (photo) addToCart(photo);
        }
        return;
      }
      const card = e.target.closest('[data-photo-id]');
      if (!card) return;
      const id = Number(card.getAttribute('data-photo-id'));
      if (!Number.isFinite(id)) return;
      const photo = state.photos.find((p) => Number(p.id) === id);
      if (photo) openLightbox(photo);
    });
    els.photoFeed.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (e.target.closest('[data-cart-toggle-id]')) return;
      const card = e.target.closest('[data-photo-id]');
      if (!card) return;
      e.preventDefault();
      const id = Number(card.getAttribute('data-photo-id'));
      if (!Number.isFinite(id)) return;
      const photo = state.photos.find((p) => Number(p.id) === id);
      if (photo) openLightbox(photo);
    });
  }

  if (els.btnAddToCartLightbox) {
    els.btnAddToCartLightbox.addEventListener('click', () => {
      if (!state.currentPhoto) return;
      const id = Number(state.currentPhoto.id);
      if (isInCart(id)) {
        removeFromCart(id);
        showToast('Item removido do pedido.', 'success');
      } else {
        addToCart(state.currentPhoto);
      }
      updateCartButtons();
      // mantem lightbox aberto para continuar navegando
      if (els.btnAddToCartLightbox) {
        const added = isInCart(id);
        els.btnAddToCartLightbox.textContent = added ? 'Adicionado ao pedido' : 'Adicionar ao pedido';
        els.btnAddToCartLightbox.classList.toggle('is-added', added);
      }
    });
  }
}

function isAuthenticated() {
  return !!(state.auth && state.auth.authenticated);
}

function renderNav() {
  // Navega\u00e7\u00e3o padronizada por /auth/auth-bar.js
}

function removeAdminElsForGuest() {
  if (isAuthenticated()) return;
  const toRemove = [els.btnOpenPedidosRecebidos, els.btnOpenSubmenus, els.btnOpenPostarFoto, els.btnEditPhoto, els.btnDeletePhoto];
  toRemove.forEach((el) => { if (el && el.parentNode) el.parentNode.removeChild(el); });
  if (els.heroActions && !els.heroActions.querySelector('button,a')) {
    els.heroActions.remove();
  }
  // Mant\u00e9m apenas vitrine/feed/sidebar/lightbox para visitantes
  [els.submenusModal, els.postarFotoModal, els.pedidosAdminModal].forEach((m) => { if (m && m.parentNode) m.parentNode.removeChild(m); });
}

function applyAuthUI() {
  const auth = isAuthenticated();
  document.body.classList.toggle('is-public-guest', !auth);
  document.body.classList.toggle('is-authenticated', auth);
  if (auth) {
    if (els.btnOpenPedidosRecebidos) { els.btnOpenPedidosRecebidos.hidden = false; els.btnOpenPedidosRecebidos.style.display = ''; }
    if (els.btnOpenSubmenus) { els.btnOpenSubmenus.hidden = false; els.btnOpenSubmenus.style.display = ''; }
    loadSavedOrders();
    if (els.btnOpenPostarFoto) { els.btnOpenPostarFoto.hidden = false; els.btnOpenPostarFoto.style.display = ''; }
    if (els.btnEditPhoto) { els.btnEditPhoto.hidden = false; els.btnEditPhoto.style.display = ''; }
    if (els.btnDeletePhoto) { els.btnDeletePhoto.hidden = false; els.btnDeletePhoto.style.display = ''; }
  } else {
    removeAdminElsForGuest();
  }
}

async function loadAuthState() {
  try {
    const data = await api('/api/auth/me', { cache: 'no-store' });
    state.auth = {
      authenticated: !!(data && data.authenticated),
      user: data && data.user ? data.user : null,
    };
  } catch (_) {
    state.auth = { authenticated: false, user: null };
  }
  window.__AUTH__ = state.auth;
  applyAuthUI();
}

function setPasswordFeedback(message, type) {
  if (!els.passwordFeedback) return;
  els.passwordFeedback.textContent = message || '';
  els.passwordFeedback.className = 'g-form-feedback' + (type === 'success' ? ' success' : '');
}

async function handleLogout() {
  try { await api('/api/auth/logout', { method: 'POST' }); } catch (_) {}
  window.location.href = '/';
}

async function handleChangePassword(e) {
  e.preventDefault();
  if (!isAuthenticated()) return;
  setPasswordFeedback('', '');
  const currentPassword = String((els.currentPassword && els.currentPassword.value) || '');
  const newPassword = String((els.newPassword && els.newPassword.value) || '');
  const confirmNewPassword = String((els.confirmNewPassword && els.confirmNewPassword.value) || '');
  if (!currentPassword || !newPassword || !confirmNewPassword) { setPasswordFeedback('Preencha todos os campos.', 'error'); return; }
  if (newPassword.length < 6) { setPasswordFeedback('A nova senha deve ter pelo menos 6 caracteres.', 'error'); return; }
  if (newPassword !== confirmNewPassword) { setPasswordFeedback('A confirma\u00e7\u00e3o da nova senha n\u00e3o confere.', 'error'); return; }
  if (currentPassword === newPassword) { setPasswordFeedback('A nova senha deve ser diferente da senha atual.', 'error'); return; }
  if (els.btnSavePassword) { els.btnSavePassword.disabled = true; els.btnSavePassword.textContent = 'Salvando...'; }
  try {
    const data = await api('/api/auth/change-password', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword, confirmNewPassword })
    });
    setPasswordFeedback((data && data.message) || 'Senha alterada com sucesso.', 'success');
    if (els.changePasswordForm) els.changePasswordForm.reset();
    showToast('Senha alterada com sucesso.', 'success');
  } catch (err) {
    setPasswordFeedback(err.message || 'N\u00e3o foi poss\u00edvel alterar a senha.', 'error');
  } finally {
    if (els.btnSavePassword) { els.btnSavePassword.disabled = false; els.btnSavePassword.textContent = 'Salvar nova senha'; }
  }
}

async function init() {
  bindEvents();
  loadCart();
  updateCartBadge();
  renderCart();
  await loadAuthState();
  loadWhatsappConfig();
  try {
    await refreshAll();
  } catch (err) {
    console.error('[vitrine] erro ao carregar:', err);
    showToast((err && err.message) || 'Erro ao carregar a vitrine.', 'error');
  }
}

init();


