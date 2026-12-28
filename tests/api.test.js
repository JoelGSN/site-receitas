const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createApp } = require('../server');

describe('Site-receitas API & Segurança', () => {
  let tmpDir;
  let server;
  let baseUrl;
  let db;
  let sessionCookie = '';

  async function request(urlPath, options = {}) {
    const headers = new Headers(options.headers || {});
    if (sessionCookie && !headers.has('Cookie')) {
      headers.set('Cookie', sessionCookie);
    }
    const res = await fetch(`${baseUrl}${urlPath}`, {
      redirect: 'manual',
      ...options,
      headers,
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      sessionCookie = setCookie.split(';')[0];
    }
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch (_) {
      // non-json response
    }
    return { status: res.status, headers: res.headers, text, json };
  }

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'site-receitas-test-'));
    const dbPath = path.join(tmpDir, 'test.db');
    const uploadsDir = path.join(tmpDir, 'uploads');

    const instance = createApp({ dbPath, uploadsDir });
    db = instance.db;
    await instance.ready;

    await new Promise((resolve) => {
      server = instance.app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (db) {
      await new Promise((resolve) => db.close(() => resolve()));
    }
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('bloqueia acesso não autenticado em /api/receitas e redireciona /receitas.html', async () => {
    const apiRes = await request('/api/receitas');
    assert.equal(apiRes.status, 401);

    const htmlRes = await request('/receitas.html');
    assert.equal(htmlRes.status, 302);
    assert.equal(htmlRes.headers.get('location'), '/');

    const homeRes = await request('/');
    assert.equal(homeRes.status, 200);
    assert.match(homeRes.text, /Vitrine de Fotos/);
  });

  it('realiza setup inicial, login, me e troca de senha', async () => {
    const statusRes = await request('/api/auth/setup-status');
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.json.needsSetup, true);

    const setupRes = await request('/api/auth/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nome: 'Admin Teste',
        username: 'admin',
        password: 'Password123',
        confirmPassword: 'Password123',
      }),
    });
    assert.equal(setupRes.status, 200);
    assert.equal(setupRes.json.ok, true);
    assert.ok(sessionCookie.includes('site_receitas_session='));

    const meRes = await request('/api/auth/me');
    assert.equal(meRes.status, 200);
    assert.equal(meRes.json.authenticated, true);
    assert.equal(meRes.json.user.username, 'admin');

    const changeRes = await request('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentPassword: 'Password123',
        newPassword: 'Password456',
        confirmNewPassword: 'Password456',
      }),
    });
    assert.equal(changeRes.status, 200);
    assert.equal(changeRes.json.ok, true);
  });

  it('valida CRUD de receitas, sanitização de URL e paginação', async () => {
    const badImg = await request('/api/receitas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        titulo: 'Bolo Teste',
        categoria: 'Bolos',
        imagem_url: 'javascript:alert(1)',
      }),
    });
    assert.equal(badImg.status, 400);

    const create1 = await request('/api/receitas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        titulo: 'Bolo de Cenoura',
        categoria: 'Bolos',
        rendimento: '12 fatias',
        blocos: [{ nomeParte: 'Massa', ingredientes: [{ ingrediente: 'Cenoura', quantidade: '3', medida: 'unid' }], passos: ['Bater tudo'] }],
      }),
    });
    assert.equal(create1.status, 201);
    const id1 = create1.json.id;

    const dup = await request('/api/receitas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        titulo: 'Bolo de Cenoura',
        categoria: 'Bolos',
      }),
    });
    assert.equal(dup.status, 409);

    const create2 = await request('/api/receitas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        titulo: 'Brigadeiro',
        categoria: 'Doces',
      }),
    });
    assert.equal(create2.status, 201);

    const page1 = await request('/api/receitas?limit=1&offset=0');
    assert.equal(page1.status, 200);
    assert.equal(page1.json.length, 1);

    const upd = await request(`/api/receitas/${id1}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        titulo: 'Bolo de Cenoura Especial',
        categoria: 'Bolos',
      }),
    });
    assert.equal(upd.status, 200);
    assert.equal(upd.json.titulo, 'Bolo de Cenoura Especial');

    const del = await request(`/api/receitas/${id1}`, { method: 'DELETE' });
    assert.equal(del.status, 200);
    assert.equal(del.json.success, true);
  });

  it('valida vitrine, upload de imagem inválido e rate limit de login', async () => {
    const subRes = await request('/api/galeria/submenus', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nome: 'Casamentos', visivel: 1 }),
    });
    assert.equal(subRes.status, 201);

    // Tenta enviar arquivo não-imagem para a vitrine
    const form = new FormData();
    form.append('titulo', 'Teste Inválido');
    form.append('imagem', new Blob(['hello'], { type: 'text/plain' }), 'malicioso.txt');
    const badUpload = await request('/api/galeria/fotos', {
      method: 'POST',
      body: form,
    });
    assert.equal(badUpload.status, 400);

    // Testa rate limit no login (após várias tentativas inválidas)
    let got429 = false;
    for (let i = 0; i < 12; i++) {
      const loginTry = await request('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: '' },
        body: JSON.stringify({ username: 'admin', password: 'wrong' }),
      });
      if (loginTry.status === 429) {
        got429 = true;
        break;
      }
    }
    assert.equal(got429, true);
  });

  it('salva pedido no site sem WhatsApp e envia via WhatsApp quando configurado', async () => {
    const pngBytes = Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
      'hex'
    );
    const form = new FormData();
    form.append('titulo', 'Bolo Teste Carrinho');
    form.append('imagem', new Blob([pngBytes], { type: 'image/png' }), 'bolo.png');
    const up = await request('/api/galeria/fotos', { method: 'POST', body: form });
    assert.equal(up.status, 201);
    const fotoId = up.json.id;

    // 1. Sem WhatsApp configurado: pedido de visitante (sem Cookie) deve ser salvo no site
    const ped1 = await request('/api/galeria/pedido-whatsapp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: '' },
      body: JSON.stringify({ itemIds: [fotoId], clienteNome: 'Maria', observacao: 'Sem lactose' }),
    });
    assert.equal(ped1.status, 200, ped1.text);
    assert.equal(ped1.json.mode, 'saved');

    // Usuário logado vê a mensagem salva no carrinho
    const list1 = await request('/api/galeria/pedidos-salvos');
    assert.equal(list1.status, 200);
    assert.equal(list1.json.pedidos.length, 1);
    assert.equal(list1.json.pedidos[0].cliente_nome, 'Maria');

    // 2. Usuário logado configura WhatsApp e mensagem padrão
    const cfgPut = await request('/api/galeria/config-whatsapp', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        whatsappNumero: '(11) 99999-8888',
        mensagemPadrao: 'Olá! Quero encomendar:',
      }),
    });
    assert.equal(cfgPut.status, 200);
    assert.equal(cfgPut.json.configured, true);

    // 3. Visitante envia pedido e recebe URL do WhatsApp com mensagem padrão + item
    const ped2 = await request('/api/galeria/pedido-whatsapp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: '' },
      body: JSON.stringify({ itemIds: [fotoId], clienteNome: 'João', observacao: '' }),
    });
    assert.equal(ped2.status, 200);
    assert.equal(ped2.json.mode, 'whatsapp');
    assert.ok(ped2.json.url.startsWith('https://wa.me/11999998888?text='));
    assert.ok(decodeURIComponent(ped2.json.url).includes('Olá! Quero encomendar:'));
    assert.ok(decodeURIComponent(ped2.json.url).includes('Bolo Teste Carrinho'));
  });
});
