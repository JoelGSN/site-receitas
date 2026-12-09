(function () {
  const loginForm = document.getElementById('loginForm');
  const setupForm = document.getElementById('setupForm');
  const userInput = document.getElementById('username');
  const passInput = document.getElementById('password');
  const loginFeedback = document.getElementById('loginFeedback');
  const setupFeedback = document.getElementById('setupFeedback');
  const btnLogin = document.getElementById('btnLogin');
  const btnSetup = document.getElementById('btnSetup');
  const title = document.getElementById('loginTitle');
  const sub = document.getElementById('loginSub');

  const setupNome = document.getElementById('setupNome');
  const setupUsername = document.getElementById('setupUsername');
  const setupPassword = document.getElementById('setupPassword');
  const setupConfirm = document.getElementById('setupConfirm');

  function setFeedback(el, message, type) {
    el.textContent = message || '';
    el.className = 'feedback' + (type === 'success' ? ' success' : '');
  }

  function getNextUrl() {
    const params = new URLSearchParams(window.location.search);
    const next = String(params.get('next') || '').trim();
    if (!next) return '/';
    if (!next.startsWith('/')) return '/';
    if (next.startsWith('//')) return '/';
    return next;
  }

  function showSetupMode() {
    loginForm.classList.add('hidden');
    setupForm.classList.remove('hidden');
    title.innerHTML = 'Primeiro acesso - <span>Crie sua senha</span>';
    sub.textContent = 'Escolha seu usuário e senha para proteger a área administrativa.';
    setFeedback(loginFeedback, '', '');
    setupNome.focus();
  }

  function showLoginMode() {
    setupForm.classList.add('hidden');
    loginForm.classList.remove('hidden');
    title.innerHTML = 'Entrar na <span>Minha Cozinha</span>';
    sub.textContent = 'Acesse para gerenciar receitas e publicar fotos na vitrine.';
    setFeedback(setupFeedback, '', '');
    userInput.focus();
  }

  async function checkAlreadyLogged() {
    try {
      const res = await fetch('/api/auth/me', { credentials: 'same-origin', cache: 'no-store' });
      const data = await res.json();
      if (data && data.authenticated) {
        window.location.replace(getNextUrl());
      }
    } catch (_) { /* ignora */ }
  }

  async function loadSetupStatus() {
    try {
      const res = await fetch('/api/auth/setup-status', { credentials: 'same-origin', cache: 'no-store' });
      const data = await res.json();
      if (data && data.needsSetup) {
        showSetupMode();
      } else {
        showLoginMode();
      }
    } catch (_) {
      showLoginMode();
    }
  }

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    setFeedback(loginFeedback, '', '');
    const username = String(userInput.value || '').trim();
    const password = String(passInput.value || '');
    if (!username || !password) {
      setFeedback(loginFeedback, 'Preencha usuário e senha para continuar.', 'error');
      return;
    }
    btnLogin.disabled = true;
    btnLogin.textContent = 'Entrando...';
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ username, password })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (data && data.needsSetup) {
          showSetupMode();
          setFeedback(setupFeedback, 'Nenhum acesso configurado ainda. Crie seu usuário e senha abaixo.', 'error');
          return;
        }
        setFeedback(loginFeedback, data.error || 'Usuário ou senha inválidos.', 'error');
        return;
      }
      setFeedback(loginFeedback, 'Login realizado com sucesso. Redirecionando...', 'success');
      window.location.replace(getNextUrl());
    } catch (_) {
      setFeedback(loginFeedback, 'Não foi possível conectar. Tente novamente.', 'error');
    } finally {
      btnLogin.disabled = false;
      btnLogin.textContent = 'Entrar';
    }
  });

  setupForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    setFeedback(setupFeedback, '', '');
    const nome = String(setupNome.value || '').trim();
    const username = String(setupUsername.value || '').trim();
    const password = String(setupPassword.value || '');
    const confirmPassword = String(setupConfirm.value || '');

    if (!nome || !username || !password || !confirmPassword) {
      setFeedback(setupFeedback, 'Preencha todos os campos para continuar.', 'error');
      return;
    }
    if (username.length < 3) {
      setFeedback(setupFeedback, 'O usuário deve ter pelo menos 3 caracteres.', 'error');
      return;
    }
    if (password.length < 6) {
      setFeedback(setupFeedback, 'A senha deve ter pelo menos 6 caracteres.', 'error');
      return;
    }
    if (password !== confirmPassword) {
      setFeedback(setupFeedback, 'A confirmação de senha não confere.', 'error');
      return;
    }

    btnSetup.disabled = true;
    btnSetup.textContent = 'Salvando...';
    try {
      const res = await fetch('/api/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ nome, username, password, confirmPassword })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (res.status === 403) {
          showLoginMode();
          setFeedback(loginFeedback, data.error || 'O acesso já foi configurado. Faça login.', 'error');
          return;
        }
        setFeedback(setupFeedback, data.error || 'Não foi possível criar o acesso.', 'error');
        return;
      }
      setFeedback(setupFeedback, 'Acesso criado com sucesso. Redirecionando...', 'success');
      window.location.replace(getNextUrl());
    } catch (_) {
      setFeedback(setupFeedback, 'Não foi possível conectar. Tente novamente.', 'error');
    } finally {
      btnSetup.disabled = false;
      btnSetup.textContent = 'Criar acesso e entrar';
    }
  });

  checkAlreadyLogged();
  loadSetupStatus();
})();
