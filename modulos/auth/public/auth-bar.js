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
      + '<div class="g-modal-overlay auth-modal-overlay" id="authPasswordModal">'
      + '  <div class="g-modal g-modal-card auth-modal-card" role="dialog" aria-modal="true" aria-labelledby="authPasswordModalTitle">'
      + '    <div class="g-modal-header auth-modal-header">'
      + '      <div class="g-modal-header-main">'
      + '        <p class="g-eyebrow auth-modal-eyebrow">CONTA</p>'
      + '        <h2 class="g-modal-title auth-modal-title" id="authPasswordModalTitle">Trocar senha</h2>'
      + '      </div>'
      + '      <button class="g-modal-close auth-modal-close" id="authClosePasswordModal" aria-label="Fechar" type="button">&times;</button>'
      + '    </div>'
      + '    <form id="authChangePasswordForm" class="g-form g-modal-form-layout auth-modal-form" novalidate>'
      + '      <div class="g-modal-body g-modal-body-scroll auth-modal-body">'
      + '        <div class="g-field auth-modal-field"><label class="g-label auth-modal-label" for="authCurrentPassword">Senha atual</label><input type="password" id="authCurrentPassword" class="g-input auth-modal-input" autocomplete="current-password" required></div>'
      + '        <div class="g-field auth-modal-field"><label class="g-label auth-modal-label" for="authNewPassword">Nova senha</label><input type="password" id="authNewPassword" class="g-input auth-modal-input" autocomplete="new-password" placeholder="M\u00EDnimo de 6 caracteres" required></div>'
      + '        <div class="g-field auth-modal-field"><label class="g-label auth-modal-label" for="authConfirmNewPassword">Confirmar nova senha</label><input type="password" id="authConfirmNewPassword" class="g-input auth-modal-input" autocomplete="new-password" required></div>'
      + '        <p class="g-form-feedback auth-modal-feedback" id="authPasswordFeedback"></p>'
      + '      </div>'
      + '      <div class="g-modal-footer g-form-actions auth-modal-footer">'
      + '        <button type="button" class="g-btn g-btn-ghost auth-btn auth-btn-ghost" id="authCancelPassword">Cancelar</button>'
      + '        <button type="submit" class="g-btn g-btn-primary auth-btn auth-btn-primary" id="authSavePassword">Salvar nova senha</button>'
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
      feedback.classList.toggle('is-ok', Boolean(ok));
    }
    function open() {
      form.reset();
      setFeedback('', false);
      modal.classList.add('is-open');
      document.body.style.overflow = 'hidden';
      var cur = document.getElementById('authCurrentPassword');
      if (cur) cur.focus();
    }
    function close() {
      modal.classList.remove('is-open');
      if (!document.querySelector('.g-modal-overlay.open')) document.body.style.overflow = '';
      setFeedback('', false);
    }

    closeBtn.addEventListener('click', close);
    cancelBtn.addEventListener('click', close);
    modal.addEventListener('click', function (e) { if (e.target === modal) { /* bloqueado */ } });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && modal.classList.contains('is-open')) close(); });

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      setFeedback('', false);
      var currentPassword = String(document.getElementById('authCurrentPassword').value || '');
      var newPassword = String(document.getElementById('authNewPassword').value || '');
      var confirmNewPassword = String(document.getElementById('authConfirmNewPassword').value || '');
      if (!currentPassword || !newPassword || !confirmNewPassword) { setFeedback('Preencha todos os campos.', false); return; }
      if (newPassword.length < 6) { setFeedback('A nova senha deve ter pelo menos 6 caracteres.', false); return; }
      if (newPassword !== confirmNewPassword) { setFeedback('A confirma\u00E7\u00E3o da nova senha n\u00E3o confere.', false); return; }
      if (currentPassword === newPassword) { setFeedback('A nova senha deve ser diferente da senha atual.', false); return; }
      submitBtn.disabled = true; submitBtn.textContent = 'Salvando...';
      try {
        var res = await fetch('/api/auth/change-password', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
          body: JSON.stringify({ currentPassword: currentPassword, newPassword: newPassword, confirmNewPassword: confirmNewPassword })
        });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok || !data.ok) { setFeedback(data.error || 'N\u00E3o foi poss\u00EDvel alterar a senha.', false); return; }
        setFeedback(data.message || 'Senha alterada com sucesso.', true);
        form.reset();
      } catch (_) {
        setFeedback('N\u00E3o foi poss\u00EDvel conectar. Tente novamente.', false);
      } finally {
        submitBtn.disabled = false; submitBtn.textContent = 'Salvar nova senha';
      }
    });

    window.__openAuthPasswordModal = open;
    window.__closeAuthPasswordModal = close;
  }

  function ensureActionsContainer(nav) {
    var inner = nav.closest('.site-topbar-inner') || nav.parentElement;
    if (!inner) return null;
    var actions = inner.querySelector('#siteTopbarActions');
    if (!actions) {
      actions = document.createElement('div');
      actions.className = 'site-topbar-actions';
      actions.id = 'siteTopbarActions';
      inner.appendChild(actions);
    }
    // Move login/cart para o container de acoes (direita), preservando o botao de pedido
    var login = nav.querySelector('#btnLoginNav');
    if (login && login.parentElement !== actions) actions.appendChild(login);
    var cart = document.getElementById('btnOpenCart');
    if (cart && cart.parentElement !== actions) actions.insertBefore(cart, actions.firstChild);
    return actions;
  }

  function renderNav(authState) {
    var nav = document.getElementById('siteNav') || document.querySelector('.site-nav');
    if (!nav) return;
    var page = getCurrentPageKey();
    var auth = !!(authState && authState.authenticated);
    var actions = ensureActionsContainer(nav);

    // Limpa acoes de sessao anteriores (mantem Pedido e Login se existirem)
    if (actions) {
      Array.prototype.slice.call(actions.querySelectorAll('[data-auth-action="1"]')).forEach(function (el) { el.remove(); });
    }

    if (!auth) {
      nav.innerHTML = ''
        + '<a class="site-nav-link ' + ((page === 'vitrine' || page === '') ? 'is-active' : '') + '" href="/" ' + ((page === 'vitrine' || page === '') ? 'aria-current="page"' : '') + '>Vitrine de Fotos</a>';
      if (actions) {
        var cartBtn = document.getElementById('btnOpenCart');
        if (cartBtn && cartBtn.parentElement !== actions) actions.insertBefore(cartBtn, actions.firstChild);
        var loginLink = actions.querySelector('#btnLoginNav');
        if (!loginLink) {
          loginLink = document.createElement('a');
          loginLink.className = 'site-nav-link nav-guest-only';
          loginLink.id = 'btnLoginNav';
          loginLink.href = '/login.html';
          loginLink.textContent = 'Login';
          actions.appendChild(loginLink);
        } else {
          loginLink.style.display = '';
        }
      }
      return;
    }

    nav.innerHTML = ''
      + '<a class="site-nav-link ' + (page === 'inicio' ? 'is-active' : '') + '" href="/index.html"' + (page === 'inicio' ? ' aria-current="page"' : '') + '>In\u00EDcio</a>'
      + '<a class="site-nav-link ' + (page === 'receitas' ? 'is-active' : '') + '" href="/receitas.html"' + (page === 'receitas' ? ' aria-current="page"' : '') + '>Receitas</a>'
      + '<a class="site-nav-link ' + (page === 'vitrine' ? 'is-active' : '') + '" href="/"' + (page === 'vitrine' ? ' aria-current="page"' : '') + '>Vitrine de Fotos</a>';

    if (actions) {
      var loginToHide = actions.querySelector('#btnLoginNav');
      if (loginToHide) loginToHide.style.display = 'none';

      var btnOpenPassword = document.createElement('button');
      btnOpenPassword.className = 'site-nav-link nav-logout-btn';
      btnOpenPassword.id = 'btnOpenPassword';
      btnOpenPassword.type = 'button';
      btnOpenPassword.setAttribute('data-auth-action', '1');
      btnOpenPassword.textContent = 'Trocar senha';

      var btnLogout = document.createElement('button');
      btnLogout.className = 'site-nav-link nav-logout-btn';
      btnLogout.id = 'btnLogout';
      btnLogout.type = 'button';
      btnLogout.setAttribute('data-auth-action', '1');
      btnLogout.textContent = 'Sair';

      actions.appendChild(btnOpenPassword);
      actions.appendChild(btnLogout);

      btnOpenPassword.addEventListener('click', function () {
        ensurePasswordModal();
        if (window.__openAuthPasswordModal) window.__openAuthPasswordModal();
      });
      btnLogout.addEventListener('click', async function () {
        try { await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }); } catch (_) {}
        window.location.href = '/';
      });
    }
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

