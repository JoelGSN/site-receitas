const state = {
  submenus: [],
  photos: [],
  activeSubmenuId: 'all', // 'all' = Geral
  currentPhoto: null,
  editingPhotoId: null,
  auth: { authenticated: false, user: null },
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
  toast: document.getElementById('toast'),

  passwordModal: document.getElementById('passwordModal'),
  closePasswordModal: document.getElementById('closePasswordModal'),
  btnCancelPassword: document.getElementById('btnCancelPassword'),
  changePasswordForm: document.getElementById('changePasswordForm'),
  currentPassword: document.getElementById('currentPassword'),
  newPassword: document.getElementById('newPassword'),
  confirmNewPassword: document.getElementById('confirmNewPassword'),
  passwordFeedback: document.getElementById('passwordFeedback'),
  btnSavePassword: document.getElementById('btnSavePassword'),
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
    const err = new Error(data.error || data.erro || 'Erro na requisição.');
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function formatDateBR(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('pt-BR');
}

function photoCountForSubmenu(id) {
  return state.photos.filter((p) => Number(p.submenu_id) === Number(id)).length;
}

function getActiveSubmenuName() {
  if (state.activeSubmenuId === 'all') return 'Geral';
  const found = state.submenus.find((s) => Number(s.id) === Number(state.activeSubmenuId));
  return found ? found.nome : 'Geral';
}

function getFilteredPhotos() {
  if (state.activeSubmenuId === 'all') return state.photos;
  return state.photos.filter((p) => Number(p.submenu_id) === Number(state.activeSubmenuId));
}

function renderSubmenuSidebar() {
  if (!els.submenuList) return;
  const total = state.photos.length;
  const items = [
    { id: 'all', nome: 'Geral', count: total },
    ...state.submenus.map((s) => ({ id: s.id, nome: s.nome, count: photoCountForSubmenu(s.id) })),
  ];
  els.submenuList.innerHTML = items.map((item) => {
    const active = String(state.activeSubmenuId) === String(item.id) ? ' active' : '';
    return `
      <button type="button" class="g-submenu-item${active}" data-submenu-id="${escapeHtml(item.id)}">
        <span class="g-submenu-name">${escapeHtml(item.nome)}</span>
        <span class="g-count">${item.count}</span>
      </button>`;
  }).join('');
}

function renderSubmenuManageList() {
  if (!els.submenuManageList) return;
  if (!state.submenus.length) {
    els.submenuManageList.innerHTML = '<p class="g-hint" style="margin:6px 0 0;">Nenhum submenu criado ainda.</p>';
    return;
  }
  els.submenuManageList.innerHTML = state.submenus.map((s) => `
    <span class="g-manage-pill">
      <span>${escapeHtml(s.nome)}</span>
      <button type="button" data-delete-submenu="${escapeHtml(s.id)}" aria-label="Remover submenu ${escapeHtml(s.nome)}" title="Remover">&times;</button>
    </span>`).join('');
}

function renderSubmenuSelect() {
  if (!els.photoSubmenu) return;
  const term = String((els.photoSubmenuSearch && els.photoSubmenuSearch.value) || '').trim().toLowerCase();
  const filtered = state.submenus.filter((s) => String(s.nome || '').toLowerCase().includes(term));
  const current = String(els.photoSubmenu.value || '');
  const options = ['<option value="">Geral (sem submenu)</option>']
    .concat(filtered.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.nome)}</option>`));
  els.photoSubmenu.innerHTML = options.join('');
  if (current && Array.from(els.photoSubmenu.options).some((o) => o.value === current)) {
    els.photoSubmenu.value = current;
  }
}

function renderPhotoCard(p) {
  const tag = p.submenu_nome ? escapeHtml(p.submenu_nome) : 'Geral';
  const title = escapeHtml(p.titulo || 'Sem título');
  const desc = escapeHtml(p.descricao || 'Sem descrição.');
  const img = escapeHtml(p.imagem_url || "");
  return `
      <article class="g-card" data-photo-id="${escapeHtml(p.id)}" tabindex="0" role="button" aria-label="Abrir foto ${title}">
        <div class="g-card-media">
          <img src="${img}" alt="${title}" loading="lazy" />
        </div>
        <div class="g-card-body">
          <p class="g-tag">${tag}</p>
          <h3 class="g-card-title">${title}</h3>
          <p class="g-card-desc">${desc}</p>
        </div>
      </article>`;
}

function renderFeed() {
  if (!els.photoFeed) return;
  const list = getFilteredPhotos();
  const activeName = getActiveSubmenuName();
  if (els.feedTitle) els.feedTitle.textContent = activeName;
  if (els.feedSub) els.feedSub.textContent = activeName === "Geral" ? "Todas as fotos publicadas" : `Fotos em "${activeName}"`;
  if (els.photoCount) els.photoCount.textContent = String(list.length);

  if (!list.length) {
    els.photoFeed.classList.remove("is-grouped");
    els.photoFeed.innerHTML = "";
    if (els.emptyState) els.emptyState.classList.add("show");
    return;
  }
  if (els.emptyState) els.emptyState.classList.remove("show");

  if (state.activeSubmenuId !== "all") {
    els.photoFeed.classList.remove("is-grouped");
    els.photoFeed.innerHTML = list.map(renderPhotoCard).join("");
    return;
  }

  const groups = [];
  state.submenus.forEach((s) => {
    const photos = state.photos.filter((p) => Number(p.submenu_id) === Number(s.id));
    if (photos.length) groups.push({ name: s.nome, photos });
  });
  const semSubmenu = state.photos.filter((p) => !p.submenu_id);
  if (semSubmenu.length) groups.push({ name: "Geral / Outros", photos: semSubmenu });

  els.photoFeed.classList.add("is-grouped");
  els.photoFeed.innerHTML = groups.map((group) => {
    const countLabel = group.photos.length === 1 ? "1 foto" : `${group.photos.length} fotos`;
    return `
      <section class="g-section-group">
        <div class="g-section-header">
          <h3 class="g-section-title">${escapeHtml(group.name)}</h3>
          <span class="g-section-count">${countLabel}</span>
        </div>
        <div class="g-feed g-feed-cards">
          ${group.photos.map(renderPhotoCard).join("")}
        </div>
      </section>`;
  }).join("");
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
  renderAll();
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

function setPasswordFeedback(message, type) {
  if (!els.passwordFeedback) return;
  els.passwordFeedback.textContent = message || '';
  els.passwordFeedback.className = 'g-form-feedback' + (type === 'success' ? ' success' : '');
}

function resetPhotoForm() {
  if (els.photoForm) els.photoForm.reset();
  if (els.photoFile) els.photoFile.value = '';
  if (els.photoPreview) { els.photoPreview.removeAttribute('src'); els.photoPreview.alt = 'Pré-visualização'; }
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
    setSubmenuFeedback('Informe o nome do submenu.', 'error');
    showToast('Informe o nome do submenu.', 'error');
    return;
  }
  if (els.btnCreateSubmenu) { els.btnCreateSubmenu.disabled = true; els.btnCreateSubmenu.textContent = 'Criando...'; }
  try {
    await api('/api/galeria/submenus', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nome }),
    });
    if (els.submenuNameInput) els.submenuNameInput.value = '';
    setSubmenuFeedback('Submenu criado com sucesso.', 'success');
    showToast('Submenu criado.', 'success');
    await refreshAll();
  } catch (err) {
    setSubmenuFeedback(err.message || 'Erro ao criar submenu.', 'error');
    showToast(err.message || 'Erro ao criar submenu.', 'error');
  } finally {
    if (els.btnCreateSubmenu) { els.btnCreateSubmenu.disabled = false; els.btnCreateSubmenu.textContent = 'Criar Submenu'; }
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
    if (titleEl) titleEl.textContent = 'Editar postagem';
    const eyebrow = document.getElementById('postarFotoEyebrow');
    if (eyebrow) eyebrow.textContent = 'EDIÇÃO';
    if (els.btnPublish) els.btnPublish.textContent = 'Salvar alterações';
  } else {
    state.editingPhotoId = null;
    resetPhotoForm();
    const titleEl = document.getElementById('postarFotoModalTitle');
    if (titleEl) titleEl.textContent = 'Postar Foto';
    const eyebrow = document.getElementById('postarFotoEyebrow');
    if (eyebrow) eyebrow.textContent = 'NOVA PUBLICAÇÃO';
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
  if (els.lightboxImage) { els.lightboxImage.src = photo.imagem_url || ''; els.lightboxImage.alt = photo.titulo || 'Foto'; }
  if (els.lightboxSubmenu) els.lightboxSubmenu.textContent = photo.submenu_nome || 'Geral';
  if (els.lightboxTitle) els.lightboxTitle.textContent = photo.titulo || 'Sem t?tulo';
  if (els.lightboxDesc) els.lightboxDesc.textContent = photo.descricao || 'Sem descri??o.';
  if (els.lightboxDate) {
    const d = formatDateBR(photo.criado_em);
    els.lightboxDate.textContent = d ? `Publicada em ${d}` : '';
  }
  const canEdit = isAuthenticated();
  if (els.btnEditPhoto) { els.btnEditPhoto.hidden = !canEdit; els.btnEditPhoto.style.display = canEdit ? '' : 'none'; }
  if (els.btnDeletePhoto) { els.btnDeletePhoto.hidden = !canEdit; els.btnDeletePhoto.style.display = canEdit ? '' : 'none'; }
  openModal(els.lightboxModal);
}

function closeLightbox() {
  closeModal(els.lightboxModal);
  state.currentPhoto = null;
  if (els.lightboxImage) { els.lightboxImage.removeAttribute('src'); els.lightboxImage.alt = ''; }
}

function openPasswordModal() {
  if (!isAuthenticated()) return;
  setPasswordFeedback('', '');
  if (els.changePasswordForm) els.changePasswordForm.reset();
  openModal(els.passwordModal);
  if (els.currentPassword) els.currentPassword.focus();
}

function closePasswordModal() {
  closeModal(els.passwordModal);
  if (els.changePasswordForm) els.changePasswordForm.reset();
  setPasswordFeedback('', '');
}

async function handleDeleteSubmenu(id) {
  if (!isAuthenticated()) return;
  const sub = state.submenus.find((s) => Number(s.id) === Number(id));
  const nome = sub ? sub.nome : 'este submenu';
  if (!window.confirm(`Excluir o submenu "${nome}"? As fotos continuam existindo e irão para "Geral".`)) return;
  try {
    await api(`/api/galeria/submenus/${id}`, { method: 'DELETE' });
    if (String(state.activeSubmenuId) === String(id)) state.activeSubmenuId = 'all';
    await refreshAll();
    showToast('Submenu excluído.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function handlePublishPhoto(e) {
  e.preventDefault();
  if (!isAuthenticated()) { showToast('Faça login para publicar fotos.', 'error'); return; }
  setFeedback('', '');
  const file = els.photoFile && els.photoFile.files && els.photoFile.files[0];
  const titulo = String((els.photoTitle && els.photoTitle.value) || '').trim();
  const submenuId = String((els.photoSubmenu && els.photoSubmenu.value) || '').trim();
  const descricao = String((els.photoDesc && els.photoDesc.value) || '').trim();
  const isEdit = Boolean(state.editingPhotoId);

  if (!isEdit && !file) { setFeedback('Selecione uma imagem.', 'error'); return; }
  if (!titulo) { setFeedback('Informe o título da foto.', 'error'); return; }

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
    if (els.btnPublish) { els.btnPublish.disabled = false; els.btnPublish.textContent = state.editingPhotoId ? 'Salvar alterações' : 'Publicar Foto'; }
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
    showToast('Foto excluída.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function bindEvents() {
  if (els.btnOpenSubmenus) els.btnOpenSubmenus.addEventListener('click', () => { if (!isAuthenticated()) return; openSubmenusModal(); });
  if (els.closeSubmenusModal) els.closeSubmenusModal.addEventListener('click', closeSubmenusModal);
  if (els.btnCancelSubmenus) els.btnCancelSubmenus.addEventListener('click', closeSubmenusModal);
  if (els.submenusModal) els.submenusModal.addEventListener('click', (e) => { if (e.target === els.submenusModal) { /* bloqueado */ } });

  if (els.btnOpenPostarFoto) els.btnOpenPostarFoto.addEventListener('click', () => { if (!isAuthenticated()) return; openPostarFotoModal(); });
  if (els.closePostarFotoModal) els.closePostarFotoModal.addEventListener('click', closePostarFotoModal);
  if (els.btnCancelPostarFoto) els.btnCancelPostarFoto.addEventListener('click', closePostarFotoModal);
  if (els.postarFotoModal) els.postarFotoModal.addEventListener('click', (e) => { if (e.target === els.postarFotoModal) { /* bloqueado */ } });

  if (els.closeLightbox) els.closeLightbox.addEventListener('click', closeLightbox);
  if (els.lightboxModal) els.lightboxModal.addEventListener('click', (e) => { if (e.target === els.lightboxModal) { /* bloqueado */ } });

  if (els.closePasswordModal) els.closePasswordModal.addEventListener('click', closePasswordModal);
  if (els.btnCancelPassword) els.btnCancelPassword.addEventListener('click', closePasswordModal);
  if (els.passwordModal) els.passwordModal.addEventListener('click', (e) => { if (e.target === els.passwordModal) { /* bloqueado */ } });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeLightbox(); closeSubmenusModal(); closePostarFotoModal(); closePasswordModal(); }
  });

  if (els.submenuList) {
    els.submenuList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-submenu-id]');
      if (!btn) return;
      const val = btn.getAttribute('data-submenu-id');
      state.activeSubmenuId = (val === 'all') ? 'all' : Number(val);
      renderSubmenuSidebar();
      renderFeed();
    });
  }

  if (els.submenuManageList) {
    els.submenuManageList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-delete-submenu]');
      if (!btn) return;
      handleDeleteSubmenu(btn.getAttribute('data-delete-submenu'));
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

  if (els.changePasswordForm) els.changePasswordForm.addEventListener('submit', handleChangePassword);
}

function isAuthenticated() {
  return !!(state.auth && state.auth.authenticated);
}

function renderNav() {
  if (!els.siteNav) return;
  if (!isAuthenticated()) {
    els.siteNav.innerHTML = '<a class="site-nav-link nav-guest-only" id="btnLoginNav" href="/login.html">Login</a>';
    return;
  }
  els.siteNav.innerHTML = ''
    + '<a class="site-nav-link is-active" href="/" aria-current="page">Vitrine de Fotos</a>'
    + '<a class="site-nav-link" href="/receitas.html">Receitas</a>'
    + '<button class="site-nav-link nav-logout-btn" id="btnOpenPassword" type="button">Trocar senha</button>'
    + '<button class="site-nav-link nav-logout-btn" id="btnLogout" type="button">Sair</button>';

  const btnOpenPassword = document.getElementById('btnOpenPassword');
  const btnLogout = document.getElementById('btnLogout');
  if (btnOpenPassword) btnOpenPassword.addEventListener('click', openPasswordModal);
  if (btnLogout) btnLogout.addEventListener('click', handleLogout);
}

function removeAdminElsForGuest() {
  if (isAuthenticated()) return;
  const toRemove = [els.btnOpenSubmenus, els.btnOpenPostarFoto, els.btnEditPhoto, els.btnDeletePhoto];
  toRemove.forEach((el) => { if (el && el.parentNode) el.parentNode.removeChild(el); });
  if (els.heroActions && !els.heroActions.querySelector('button,a')) {
    els.heroActions.remove();
  }
  // remove admin modals from DOM for visitors (only vitrine feed/sidebar/lightbox remain)
  const adminModals = [els.submenusModal, els.postarFotoModal, els.passwordModal];
  adminModals.forEach((m) => { if (m && m.parentNode) m.parentNode.removeChild(m); });
}

function applyAuthUI() {
  const auth = isAuthenticated();
  document.body.classList.toggle('is-public-guest', !auth);
  document.body.classList.toggle('is-authenticated', auth);
  renderNav();
  if (!auth) removeAdminElsForGuest();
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
  applyAuthUI();
}

async function handleLogout() {
  try {
    await api('/api/auth/logout', { method: 'POST' });
  } catch (_) { /* ignora */ }
  window.location.href = '/';
}

async function handleChangePassword(e) {
  e.preventDefault();
  if (!isAuthenticated()) return;
  setPasswordFeedback('', '');
  const currentPassword = String((els.currentPassword && els.currentPassword.value) || '');
  const newPassword = String((els.newPassword && els.newPassword.value) || '');
  const confirmNewPassword = String((els.confirmNewPassword && els.confirmNewPassword.value) || '');

  if (!currentPassword || !newPassword || !confirmNewPassword) {
    setPasswordFeedback('Preencha todos os campos.', 'error');
    return;
  }
  if (newPassword.length < 6) {
    setPasswordFeedback('A nova senha deve ter pelo menos 6 caracteres.', 'error');
    return;
  }
  if (newPassword !== confirmNewPassword) {
    setPasswordFeedback('A confirmação da nova senha não confere.', 'error');
    return;
  }
  if (currentPassword === newPassword) {
    setPasswordFeedback('A nova senha deve ser diferente da senha atual.', 'error');
    return;
  }

  if (els.btnSavePassword) { els.btnSavePassword.disabled = true; els.btnSavePassword.textContent = 'Salvando...'; }
  try {
    const data = await api('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword, confirmNewPassword })
    });
    setPasswordFeedback((data && data.message) || 'Senha alterada com sucesso.', 'success');
    if (els.changePasswordForm) els.changePasswordForm.reset();
    showToast('Senha alterada com sucesso.', 'success');
  } catch (err) {
    setPasswordFeedback(err.message || 'Não foi possível alterar a senha.', 'error');
  } finally {
    if (els.btnSavePassword) { els.btnSavePassword.disabled = false; els.btnSavePassword.textContent = 'Salvar nova senha'; }
  }
}

async function init() {
  bindEvents();
  await loadAuthState();
  try {
    await refreshAll();
  } catch (err) {
    showToast(err.message || 'Erro ao carregar a vitrine.', 'error');
  }
}

init();
