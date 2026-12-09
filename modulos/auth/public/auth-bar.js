(function () {
  function escapeHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function getCurrentPageKey() {
    var p = String(window.location.pathname || '/').toLowerCase();
    if (p === '/' || p === '/galeria.html') return 'vitrine';
    if (p === '/receitas.html') return 'receitas';
    if (p === '/index.html') return 'inicio';
    return '';
  }

  function getNextUrl() {
    return '/';
  }

  async function fetchAuth() {
    try {
      var res = await fetch('/api/auth/me', { credentials: 'same-origin', cache: 'no-store' });
      var data = await res.json();
      return { authenticated: !!(data && data.authenticated), user: (data && data.user) || null };
    } catch (_) {
      return { authenticated: false, user: null };
    }
  }

  function ensurePasswordModal() {
    if (document.getElementById('authPasswordModal')) return;
    var wrap = document.createElement('div');
    wrap.innerHTML = ''
      + '<div class="g-modal-overlay auth-modal-overlay" id="authPasswordModal" style="display:none;position:fixed;inset:0;background:rgba(44,36,28,.52);align-items:flex-start;justify-content:center;padding:24px 16px;overflow-y:auto;z-index:1200;">'
      + '  <div class="g-modal g-modal-card" role="dialog" aria-modal="true" aria-labelledby="authPasswordModalTitle" style="background:#fff;border:1.5px solid #d4c4b8;border-radius:18px;width:100%;max-width:560px;max-height:90vh;overflow:hidden;position:relative;box-shadow:0 20px 50px rgba(32,22,16,.28);display:flex;flex-direction:column;margin:auto;">'
      + '    <div class="g-modal-header" style="padding:24px 56px 16px 28px;border-bottom:1px solid #eadfd6;background:#fff;">'
      + '      <div class="g-modal-header-main">'
      + '        <p class="g-eyebrow" style="margin:0 0 8px;font-size:.78rem;font-weight:700;letter-spacing:.22em;text-transform:uppercase;color:#c86a4a;">CONTA</p>'
      + '        <h2 class="g-modal-title" id="authPasswordModalTitle" style="margin:0;font-family:Fraunces,Georgia,serif;font-size:2rem;line-height:1.15;color:#2c241c;">Trocar senha</h2>'
      + '      </div>'
      + '      <button class="g-modal-close" id="authClosePasswordModal" aria-label="Fechar" type="button" style="position:absolute;top:14px;right:14px;width:38px;height:38px;border-radius:50%;background:#fff;border:1.5px solid #cbb9ac;color:#2b211a;font-size:20px;font-weight:700;display:flex;align-items:center;justify-content:center;cursor:pointer;line-height:1;padding:0;">&times;</button>'
      + '    </div>'
      + '    <form id="authChangePasswordForm" class="g-form g-modal-form-layout" novalidate style="display:flex;flex-direction:column;flex:1 1 auto;min-height:0;overflow:hidden;margin:0;">'
      + '      <div class="g-modal-body g-modal-body-scroll" style="overflow-y:auto;flex:1 1 auto;min-height:0;padding:20px 28px 24px 28px;display:flex;flex-direction:column;gap:14px;">'
      + '        <div class="g-field" style="display:flex;flex-direction:column;gap:6px;"><label class="g-label" for="authCurrentPassword" style="font-size:.84rem;font-weight:700;color:#2c241c;">Senha atual</label><input type="password" id="authCurrentPassword" class="g-input" autocomplete="current-password" required style="width:100%;min-width:0;padding:11px 14px;font-size:.92rem;color:#2c241c;background:#fff;border:1px solid #d9cdc0;border-radius:10px;min-height:44px;"></div>'
      + '        <div class="g-field" style="display:flex;flex-direction:column;gap:6px;"><label class="g-label" for="authNewPassword" style="font-size:.84rem;font-weight:700;color:#2c241c;">Nova senha</label><input type="password" id="authNewPassword" class="g-input" autocomplete="new-password" placeholder="Mínimo de 6 caracteres" required style="width:100%;min-width:0;padding:11px 14px;font-size:.92rem;color:#2c241c;background:#fff;border:1px solid #d9cdc0;border-radius:10px;min-height:44px;"></div>'
      + '        <div class="g-field" style="display:flex;flex-direction:column;gap:6px;"><label class="g-label" for="authConfirmNewPassword" style="font-size:.84rem;font-weight:700;color:#2c241c;">Confirmar nova senha</label><input type="password" id="authConfirmNewPassword" class="g-input" autocomplete="new-password" required style="width:100%;min-width:0;padding:11px 14px;font-size:.92rem;color:#2c241c;background:#fff;border:1px solid #d9cdc0;border-radius:10px;min-height:44px;"></div>'
      + '        <p class="g-form-feedback" id="authPasswordFeedback" style="min-height:1.2em;margin:0;font-size:.88rem;color:#b54a3c;"></p>'
      + '      </div>'
      + '      <div class="g-modal-footer g-form-actions" style="padding:14px 28px;border-top:1.5px solid #e2d5ca;display:flex;justify-content:flex-end;align-items:center;gap:12px;background:#fff;">'
      + '        <button type="button" class="g-btn g-btn-ghost" id="authCancelPassword" style="display:inline-flex;align-items:center;justify-content:center;padding:12px 22px;font-size:.9rem;font-weight:700;border-radius:10px;border:1px solid #e6ddd3;background:transparent;color:#6a5f55;cursor:pointer;">Cancelar</button>'
      + '        <button type="submit" class="g-btn g-btn-primary" id="authSavePassword" style="display:inline-flex;align-items:center;justify-content:center;padding:12px 22px;font-size:.9rem;font-weight:700;border-radius:10px;border:1px solid transparent;background:#c86a4a;color:#fff;cursor:pointer;">Salvar nova senha</button>'
      + '      </div>'
      + '    </form>'
      + '  </div>'
      + '</div>';
    document.body.appendChild(wrap.firstElementChild);

    var modal = document.getElementById('authPasswordModal');
    var closeBtn = document.getElementById('authClosePasswordModal');
    var cancelBtn = document.getElementById('authCancelPassword');
    var form = document.getElementById('authChangePasswordForm');
    var feedback = document.getElementById('authPasswordFeedback');
    var submitBtn = document.getElementById('authSavePassword');

    function setFeedback(msg, ok) {
      feedback.textContent = msg || '';
      feedback.style.color = ok ? '#5f7a5a' : '#b54a3c';
    }
    function open() {
      form.reset();
      setFeedback('', false);
      modal.style.display = 'flex';
      document.body.style.overflow = 'hidden';
      var cur = document.getElementById('authCurrentPassword');
      if (cur) cur.focus();
    }
    function close() {
      modal.style.display = 'none';
      if (!document.querySelector('.g-modal-overlay.open')) document.body.style.overflow = '';
      setFeedback('', false);
    }

    closeBtn.addEventListener('click', close);
    cancelBtn.addEventListener('click', close);
    modal.addEventListener('click', function (e) { if (e.target === modal) { /* bloqueado */ } });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && modal.style.display === 'flex') close(); });

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      setFeedback('', false);
      var currentPassword = String(document.getElementById('authCurrentPassword').value || '');
      var newPassword = String(document.getElementById('authNewPassword').value || '');
      var confirmNewPassword = String(document.getElementById('authConfirmNewPassword').value || '');
      if (!currentPassword || !newPassword || !confirmNewPassword) { setFeedback('Preencha todos os campos.', false); return; }
      if (newPassword.length < 6) { setFeedback('A nova senha deve ter pelo menos 6 caracteres.', false); return; }
      if (newPassword !== confirmNewPassword) { setFeedback('A confirmação da nova senha não confere.', false); return; }
      if (currentPassword === newPassword) { setFeedback('A nova senha deve ser diferente da senha atual.', false); return; }
      submitBtn.disabled = true; submitBtn.textContent = 'Salvando...';
      try {
        var res = await fetch('/api/auth/change-password', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
          body: JSON.stringify({ currentPassword: currentPassword, newPassword: newPassword, confirmNewPassword: confirmNewPassword })
        });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok || !data.ok) { setFeedback(data.error || 'Não foi possível alterar a senha.', false); return; }
        setFeedback(data.message || 'Senha alterada com sucesso.', true);
        form.reset();
      } catch (_) {
        setFeedback('Não foi possível conectar. Tente novamente.', false);
      } finally {
        submitBtn.disabled = false; submitBtn.textContent = 'Salvar nova senha';
      }
    });

    window.__openAuthPasswordModal = open;
    window.__closeAuthPasswordModal = close;
  }

  function renderNav(authState) {
    var nav = document.getElementById('siteNav') || document.querySelector('.site-nav');
    if (!nav) return;
    var page = getCurrentPageKey();
    var auth = !!(authState && authState.authenticated);

    if (!auth) {
      // Visitor: on vitrine only "Vitrine de Fotos" and "Login". On other pages (shouldn't happen) keep minimal.
      if (page === 'vitrine' || page === '') {
        nav.innerHTML = ''
          + '<a class="site-nav-link ' + (page === 'vitrine' ? 'is-active' : '') + '" href="/" ' + (page === 'vitrine' ? 'aria-current="page"' : '') + '>Vitrine de Fotos</a>'
          + '<a class="site-nav-link nav-guest-only" id="btnLoginNav" href="/login.html">Login</a>';
      } else {
        nav.innerHTML = '<a class="site-nav-link nav-guest-only" id="btnLoginNav" href="/login.html">Login</a>';
      }
      return;
    }

    nav.innerHTML = ''
      + '<a class="site-nav-link ' + (page === 'inicio' ? 'is-active' : '') + '" href="/index.html"' + (page === 'inicio' ? ' aria-current="page"' : '') + '>Início</a>'
      + '<a class="site-nav-link ' + (page === 'receitas' ? 'is-active' : '') + '" href="/receitas.html"' + (page === 'receitas' ? ' aria-current="page"' : '') + '>Receitas</a>'
      + '<a class="site-nav-link ' + (page === 'vitrine' ? 'is-active' : '') + '" href="/"' + (page === 'vitrine' ? ' aria-current="page"' : '') + '>Vitrine de Fotos</a>'
      + '<button class="site-nav-link nav-logout-btn" id="btnOpenPassword" type="button">Trocar senha</button>'
      + '<button class="site-nav-link nav-logout-btn" id="btnLogout" type="button">Sair</button>';

    var btnOpenPassword = document.getElementById('btnOpenPassword');
    var btnLogout = document.getElementById('btnLogout');
    if (btnOpenPassword) btnOpenPassword.addEventListener('click', function () {
      ensurePasswordModal();
      if (window.__openAuthPasswordModal) window.__openAuthPasswordModal();
    });
    if (btnLogout) btnLogout.addEventListener('click', async function () {
      try { await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }); } catch (_) {}
      window.location.href = '/';
    });
  }

  async function init() {
    var nav = document.getElementById('siteNav') || document.querySelector('.site-nav');
    if (!nav) return;
    var auth = await fetchAuth();
    window.__AUTH__ = auth;
    try { document.body.classList.toggle('is-public-guest', !auth.authenticated); document.body.classList.toggle('is-authenticated', !!auth.authenticated); } catch(_) {}
    renderNav(auth);
    window.dispatchEvent(new CustomEvent('auth:ready', { detail: auth }));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
