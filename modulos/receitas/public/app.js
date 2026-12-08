const state = {
  recipes: [],
  categories: [],
  activeCategories: [], // vazio = Todas
  selectedIngredients: [],
  search: '',
  currentRecipe: null,
  editingId: null,
};

const els = {
  categoryFilters: document.getElementById('categoryFilters'),
  ingredientInput: document.getElementById('ingredientInput'),
  btnAddIngredient: document.getElementById('btnAddIngredient'),
  ingredientTags: document.getElementById('ingredientTags'),
  searchInput: document.getElementById('searchInput'),
  recipesGrid: document.getElementById('recipesGrid'),
  emptyState: document.getElementById('emptyState'),
  resultCount: document.getElementById('resultCount'),
  csvInput: document.getElementById('csvInput'),
  btnDownloadCsvModel: document.getElementById('btnDownloadCsvModel'),
  btnRelatorio: document.getElementById('btnRelatorio'),
  reportModal: document.getElementById('reportModal'),
  closeReportModal: document.getElementById('closeReportModal'),
  btnReportCsv: document.getElementById('btnReportCsv'),
  btnReportPdf: document.getElementById('btnReportPdf'),
  btnCancelReport: document.getElementById('btnCancelReport'),
  importConfirmModal: document.getElementById('importConfirmModal'),
  closeImportConfirmModal: document.getElementById('closeImportConfirmModal'),
  importConfirmCount: document.getElementById('importConfirmCount'),
  importConfirmList: document.getElementById('importConfirmList'),
  btnCancelImport: document.getElementById('btnCancelImport'),
  btnConfirmImport: document.getElementById('btnConfirmImport'),
  btnNovaReceita: document.getElementById('btnNovaReceita'),
  viewModal: document.getElementById('viewModal'),
  closeViewModal: document.getElementById('closeViewModal'),
  formModal: document.getElementById('formModal'),
  closeFormModal: document.getElementById('closeFormModal'),
  cancelForm: document.getElementById('cancelForm'),
  recipeForm: document.getElementById('recipeForm'),
  formFeedback: document.getElementById('formFeedback'),
  categorySuggestions: document.getElementById('categorySuggestions'),
  toast: document.getElementById('toast'),
  btnEditRecipe: document.getElementById('btnEditRecipe'),
  btnDeleteRecipe: document.getElementById('btnDeleteRecipe'),
  btnExportPdf: document.getElementById('btnExportPdf'),
  formTitle: document.getElementById('formTitle'),
  formCategory: document.getElementById('formCategory'),
  recipeId: document.getElementById('recipeId'),
  rendimento: document.getElementById('rendimento'),
  stagesBuilder: document.getElementById('stagesBuilder'),
  btnAddStage: document.getElementById('btnAddStage'),
  modalYield: document.getElementById('modalYield'),
  modalRecipeContent: document.getElementById('modalRecipeContent'),
  imagemArquivo: document.getElementById('imagemArquivo'),
  imagePreviewWrap: document.getElementById('imagePreviewWrap'),
  imagePreview: document.getElementById('imagePreview'),
  btnRemoverImagem: document.getElementById('btnRemoverImagem'),
};

function normalizeText(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message, type = '') {
  els.toast.textContent = message;
  els.toast.className = ('toast show ' + (type || '')).trim();
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    els.toast.classList.remove('show');
  }, 3200);
}
async function api(url, options = {}) {
  const opts = { ...(options || {}) };
  const headers = { ...(opts.headers || {}) };
  const isFormData = typeof FormData !== 'undefined' && opts.body instanceof FormData;
  if (isFormData) {
    // Deixa o navegador definir multipart/form-data; boundary=...
    delete headers['Content-Type'];
    delete headers['content-type'];
  }
  opts.headers = headers;
  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.erro || data.error || 'Ocorreu um erro na requisição.');
  }
  return data;
}
function parseIngredientData(raw) {
  const text = String(raw || '').trim();
  if (!text) return [];
  if (text.startsWith('[')) {
    try {
      const arr = JSON.parse(text);
      if (Array.isArray(arr)) {
        // blocks format
        if (arr.length && arr[0] && typeof arr[0] === 'object' && (Array.isArray(arr[0].ingredientes) || Array.isArray(arr[0].passos))) {
          return arr.flatMap((b) => (Array.isArray(b.ingredientes) ? b.ingredientes : [])).map((i) => ({
            secao: '', ingrediente: String(i.ingrediente || '').trim(), quantidade: String(i.quantidade || '').trim(), medida: String(i.medida || '').trim(),
          })).filter((i) => i.ingrediente || i.quantidade || i.medida);
        }
        return arr.map((i) => ({
          secao: String(pickAny(i, ['secao','Secao','grupo','Grupo']) || '').trim(),
          ingrediente: String(pickAny(i, ['ingrediente','Ingrediente','nome','Nome','item','Item']) || '').trim(),
          quantidade: String(pickAny(i, ['quantidade','Quantidade','qtd','Qtd']) || '').trim(),
          medida: String(pickAny(i, ['medida','Medida','unidade','Unidade']) || '').trim(),
        })).filter((i) => i.ingrediente || i.quantidade || i.medida);
      }
    } catch (_) { /* legado */ }
  }
  return legacyTextToIngredientRows(text);
}

function legacyTextToIngredientRows(text) {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean);
  const rows = [];
  let secao = '';
  lines.forEach((line) => {
    const m = line.match(/^([^:]{2,40}):\s*(.*)$/);
    if (m && !/^\d/.test(m[1]) && /[A-Za-zÀ-ÿ]/.test(m[1])) {
      const rest = m[2].trim();
      if (!rest || /^(massa|recheio|cobertura|calda|montagem|decora[cç][aã]o|base|farofa|molho|ganache|brigadeiro|glac[eê]|creme|preparo unico|preparo único)$/i.test(m[1].trim())) {
        secao = m[1].trim();
        if (rest) rows.push({ secao, ingrediente: rest.replace(/^[-*•]\s+/, ''), quantidade: '', medida: '' });
        return;
      }
    }
    rows.push({ secao, ingrediente: line.replace(/^[-*•]\s+/, ''), quantidade: '', medida: '' });
  });
  return rows;
}

function parseStepData(raw) {
  const text = String(raw || '').trim();
  if (!text) return [];
  if (text.startsWith('[')) {
    try {
      const arr = JSON.parse(text);
      if (Array.isArray(arr)) {
        return arr.map((s) => ({
          secao: String((s && (pickAny(s, ['secao','Secao','grupo','Grupo','etapa','Etapa','nomeParte','Nomeparte','NomeParte']))) || '').trim(),
          texto: String((s && (s.texto || s.text || s.descricao || s.passo_texto)) || '').replace(/\r\n/g, '\n').trim(),
        })).filter((s) => s.texto);
      }
    } catch (_) { /* legado */ }
  }
  let lines = text.replace(/\r\n/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean)
    .map((l) => l.replace(/^\d+[\).\-\s]+/, '').trim()).filter(Boolean);
  if (lines.length <= 1) {
    const byNumber = text.split(/(?=\d+[\).\-\s]+)/).map((l) => l.trim().replace(/^\d+[\).\-\s]+/, '').trim()).filter(Boolean);
    if (byNumber.length > 1) lines = byNumber;
  }
  return lines.map((t) => ({ secao: '', texto: t }));
}

function pickAny(obj, keys) {
  if (!obj || typeof obj !== 'object') return undefined;
  for (const k of keys) {
    if (Object.prototype.hasOwnProperty.call(obj, k) && obj[k] !== undefined && obj[k] !== null) return obj[k];
  }
  return undefined;
}

function parseRecipeBlocks(ingredientesExibicao, modoPreparo) {
  const ingRaw = String(ingredientesExibicao || '').trim();
  if (ingRaw.startsWith('[')) {
    try {
      const parsed = JSON.parse(ingRaw);
      if (Array.isArray(parsed) && parsed.length && parsed[0] && typeof parsed[0] === 'object') {
        const b0 = parsed[0];
        const hasBlocks = Array.isArray(b0.ingredientes) || Array.isArray(b0.Ingredientes) || Array.isArray(b0.passos) || Array.isArray(b0.Passos);
        if (hasBlocks) {
          return parsed.map((b) => {
            const nomeParte = String(pickAny(b, ['nomeParte', 'Nomeparte', 'NomeParte', 'nomeparte', 'etapa', 'Etapa', 'secao', 'Secao', 'nome', 'Nome']) || 'Geral').trim() || 'Geral';
            const ingArr = pickAny(b, ['ingredientes', 'Ingredientes']);
            const ingredientes = (Array.isArray(ingArr) ? ingArr : []).map((i) => ({
              ingrediente: String(pickAny(i, ['ingrediente', 'Ingrediente', 'nome', 'Nome', 'item', 'Item']) || '').trim(),
              quantidade: String(pickAny(i, ['quantidade', 'Quantidade', 'qtd', 'Qtd']) || '').trim(),
              medida: String(pickAny(i, ['medida', 'Medida', 'unidade', 'Unidade']) || '').trim(),
            })).filter((i) => i.ingrediente || i.quantidade || i.medida);
            const passosArr = pickAny(b, ['passos', 'Passos']);
            const passos = (Array.isArray(passosArr) ? passosArr : []).map((p) => {
              if (typeof p === 'string') return p.trim();
              if (p && typeof p === 'object') return String(pickAny(p, ['texto', 'Texto', 'text', 'Text', 'descricao', 'Descricao']) || '').trim();
              return '';
            }).filter(Boolean);
            return { nomeParte, ingredientes, passos };
          }).filter((b) => b.ingredientes.length || b.passos.length);
        }
      }
    } catch (_) { /* fallthrough */ }
  }
  const ingRows = parseIngredientData(ingredientesExibicao);
  const stepRows = parseStepData(modoPreparo);
  if (!ingRows.length && !stepRows.length) return [];
  const map = new Map();
  const order = [];
  const ensure = (name) => {
    const key = String(name || '').trim() || 'Preparo';
    const norm = key.toLowerCase();
    if (!map.has(norm)) { const b = { nomeParte: key, ingredientes: [], passos: [] }; map.set(norm, b); order.push(b); }
    return map.get(norm);
  };
  ingRows.forEach((r) => ensure(r.secao || 'Preparo').ingredientes.push({ ingrediente: r.ingrediente, quantidade: r.quantidade, medida: r.medida }));
  stepRows.forEach((s) => ensure(s.secao || (order.length === 1 ? order[0].nomeParte : 'Preparo')).passos.push(s.texto));
  return order;
}

function countIngredients(recipe) {
  const blocks = parseRecipeBlocks(recipe.ingredientes_exibicao, recipe.modo_preparo);
  if (blocks.length) return blocks.reduce((n, b) => n + (b.ingredientes ? b.ingredientes.length : 0), 0);
  const structured = parseIngredientData(recipe.ingredientes_exibicao);
  if (structured.length) return structured.length;
  const source = String(recipe.ingredientes_busca || '').trim();
  if (source) return source.split(',').map((s) => s.trim()).filter(Boolean).length;
  return 0;
}
const MEASURE_OPTIONS = [
  { group: 'Peso', options: [
    { value: 'g', label: 'g (gramas)' },
    { value: 'kg', label: 'kg (quilogramas)' },
    { value: 'mg', label: 'mg (miligramas)' },
  ]},
  { group: 'Líquido / Volume', options: [
    { value: 'ml', label: 'ml (mililitros)' },
    { value: 'L', label: 'L (litros)' },
    { value: 'xícara(s)', label: 'xícara(s)' },
    { value: 'colher(es) de sopa', label: 'colher(es) de sopa' },
    { value: 'colher(es) de chá', label: 'colher(es) de chá' },
    { value: 'colher(es) de café', label: 'colher(es) de café' },
    { value: 'copo(s)', label: 'copo(s)' },
    { value: 'gotas', label: 'gotas' },
  ]},
  { group: 'Unidade / Embalagem / Outros', options: [
    { value: 'un', label: 'un (unidade)' },
    { value: 'cx', label: 'cx (caixa)' },
    { value: 'lata(s)', label: 'lata(s)' },
    { value: 'pct', label: 'pct (pacote)' },
    { value: 'par', label: 'par' },
    { value: 'pitada', label: 'pitada' },
    { value: 'q.b.', label: 'q.b. (a gosto / quanto baste)' },
  ]},
];

function buildMeasureSelect(selected) {
  const sel = document.createElement('select');
  sel.className = 'input ing-input ing-medida';
  const empty = document.createElement('option');
  empty.value = ''; empty.textContent = 'Selecione...'; sel.appendChild(empty);
  MEASURE_OPTIONS.forEach((g) => {
    const og = document.createElement('optgroup'); og.label = g.group;
    g.options.forEach((o) => {
      const opt = document.createElement('option');
      opt.value = o.value; opt.textContent = o.label;
      if (selected && selected === o.value) opt.selected = true;
      og.appendChild(opt);
    });
    sel.appendChild(og);
  });
  if (selected && !sel.value) {
    const opt = document.createElement('option');
    opt.value = selected; opt.textContent = selected; opt.selected = true; sel.appendChild(opt);
  }
  return sel;
}

function autoResizeTextarea(ta) {
  ta.style.height = 'auto';
  ta.style.height = `${Math.max(38, ta.scrollHeight)}px`;
}

function renumberStepRows(container) {
  Array.from(container.querySelectorAll('.step-row')).forEach((row, i) => {
    const badge = row.querySelector('.step-num-badge');
    if (badge) badge.textContent = `${i + 1}.`;
  });
}
function focusStepRow(row) {
  const ta = row && row.querySelector('.step-text');
  if (!ta) return;
  ta.focus();
  const len = ta.value.length;
  ta.setSelectionRange(len, len);
}

function addIngredientRowTo(container, data = {}) {
  const row = document.createElement('tr');
  row.className = 'ing-row';
  row.innerHTML = `
    <td class="col-ing"><input class="input ing-input ing-nome" placeholder="Ex.: Farinha de trigo" value="${escapeHtml(data.ingrediente || '')}"></td>
    <td class="col-qtd"><input class="input ing-input ing-qtd" placeholder="Ex.: 500" value="${escapeHtml(data.quantidade || '')}"></td>
    <td class="col-medida"><span class="ing-medida-wrap"></span></td>
    <td class="col-acao"><button type="button" class="ing-remove" aria-label="Remover ingrediente" title="Remover">&times;</button></td>
  `;
  row.querySelector('.ing-medida-wrap').replaceWith(buildMeasureSelect(data.medida || ''));
  row.querySelector('.ing-remove').addEventListener('click', () => {
    row.remove();
    if (!container.querySelector('.ing-row')) addIngredientRowTo(container);
  });
  container.appendChild(row);
}

function addStepRowTo(container, data = {}, afterRow = null, shouldFocus = false) {
  const row = document.createElement('div');
  row.className = 'step-row';
  const badge = document.createElement('span');
  badge.className = 'step-num-badge'; badge.textContent = '1.';

  const ta = document.createElement('textarea');
  ta.className = 'input step-text'; ta.rows = 1;
  ta.placeholder = 'Descreva este passo...';
  ta.value = typeof data === 'string' ? data : (data.texto || '');

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button'; removeBtn.className = 'step-remove';
  removeBtn.setAttribute('aria-label', 'Remover passo'); removeBtn.title = 'Remover passo';
  removeBtn.innerHTML = '&times;';

  removeBtn.addEventListener('click', () => {
    const rows = container.querySelectorAll('.step-row');
    if (rows.length <= 1) { ta.value = ''; autoResizeTextarea(ta); ta.focus(); return; }
    const all = Array.from(container.querySelectorAll('.step-row'));
    const idx = all.indexOf(row);
    const prev = all[idx - 1];
    row.remove();
    renumberStepRows(container);
    if (prev) focusStepRow(prev);
  });

  ta.addEventListener('input', () => autoResizeTextarea(ta));
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      addStepRowTo(container, {}, row, true);
      return;
    }
    if (e.key === 'Backspace' && !e.shiftKey && ta.value === '') {
      const all = Array.from(container.querySelectorAll('.step-row'));
      if (all.length > 1) {
        e.preventDefault();
        const idx = all.indexOf(row);
        const prev = all[idx - 1];
        row.remove();
        renumberStepRows(container);
        if (prev) focusStepRow(prev);
      }
    }
  });

  row.append(badge, ta, removeBtn);
  if (afterRow && afterRow.parentNode === container) afterRow.insertAdjacentElement('afterend', row);
  else container.appendChild(row);
  renumberStepRows(container);
  autoResizeTextarea(ta);
  if (shouldFocus) focusStepRow(row);
  return row;
}

function renumberStages() {
  const cards = Array.from(els.stagesBuilder.querySelectorAll('.stage-card'));
  cards.forEach((card, i) => {
    const n = card.querySelector('.stage-number');
    if (n) n.textContent = `Parte ${i + 1}`;
    const removeBtn = card.querySelector('.stage-remove, .stage-remove-link');
    if (removeBtn) removeBtn.style.display = cards.length > 1 ? '' : 'none';
  });
}

function addStageBlock(data = {}) {
  const card = document.createElement('div');
  card.className = 'stage-card';
  const stageName = String(data.nomeParte || data.etapa || data.secao || '').trim();
  const ingItems = Array.isArray(data.ingredientes) && data.ingredientes.length ? data.ingredientes : [{}];
  const stepItems = Array.isArray(data.passos) && data.passos.length ? data.passos : [''];

  card.innerHTML = `
    <div class="stage-card-header">
      <span class="stage-number">Etapa 1</span>
      <div class="stage-name-wrap">
        <label class="label stage-name-label">Nome da parte</label>
        <input class="input stage-name" list="stageNameSuggestions" placeholder="Ex.: Massa, Recheio, Cobertura..." value="${escapeHtml(stageName)}">
      </div>
      <div class="stage-header-actions">
        <button type="button" class="card-action-btn stage-move-up" title="Mover para cima">↑</button>
        <button type="button" class="card-action-btn stage-move-down" title="Mover para baixo">↓</button>
        <button type="button" class="stage-remove-link" title="Remover esta parte">Remover esta parte</button>
      </div>
    </div>
    <div class="stage-section">
      <div class="field-head">
        <span class="label">Ingredientes desta parte</span>
        <button type="button" class="btn btn-ghost btn-sm stage-add-ing">+ Ingrediente nesta parte</button>
      </div>
      <div class="ing-builder">
        <table class="ing-table-form">
          <thead>
            <tr>
              <th class="col-ing">Ingrediente</th>
              <th class="col-qtd">Quantidade</th>
              <th class="col-medida">Medida</th>
              <th class="col-acao"></th>
            </tr>
          </thead>
          <tbody class="stage-ing-body"></tbody>
        </table>
      </div>
    </div>
    <div class="stage-section">
      <div class="field-head">
        <span class="label">Modo de preparo desta parte</span>
        <button type="button" class="btn btn-ghost btn-sm stage-add-step">+ Passo nesta parte</button>
      </div>
      <p class="hint">Enter cria próximo passo (foco automático). Shift+Enter quebra linha. Backspace em passo vazio remove.</p>
      <div class="steps-builder stage-steps-body"></div>
    </div>
  `;

  const ingBody = card.querySelector('.stage-ing-body');
  const stepsBody = card.querySelector('.stage-steps-body');
  ingItems.forEach((it) => addIngredientRowTo(ingBody, it));
  stepItems.forEach((st) => addStepRowTo(stepsBody, typeof st === 'string' ? { texto: st } : st));

  card.querySelector('.stage-add-ing').addEventListener('click', () => addIngredientRowTo(ingBody));
  card.querySelector('.stage-add-step').addEventListener('click', () => addStepRowTo(stepsBody, {}, null, true));
  const removeBtn = card.querySelector('.stage-remove, .stage-remove-link');
  removeBtn?.addEventListener('click', () => {
    const cards = els.stagesBuilder.querySelectorAll('.stage-card');
    if (cards.length <= 1) { return; }
    card.remove(); renumberStages();
  });
  card.querySelector('.stage-move-up').addEventListener('click', () => {
    const prev = card.previousElementSibling;
    if (prev) { els.stagesBuilder.insertBefore(card, prev); renumberStages(); }
  });
  card.querySelector('.stage-move-down').addEventListener('click', () => {
    const next = card.nextElementSibling;
    if (next) { els.stagesBuilder.insertBefore(next, card); renumberStages(); }
  });

  els.stagesBuilder.appendChild(card);
  renumberStages();
  requestAnimationFrame(() => stepsBody.querySelectorAll('.step-text').forEach(autoResizeTextarea));
  return card;
}

function clearStagesBuilder() { els.stagesBuilder.innerHTML = ''; }
function setStagesBuilder(blocks) {
  clearStagesBuilder();
  const list = Array.isArray(blocks) && blocks.length ? blocks : [{ nomeParte: 'Preparo Único', ingredientes: [{}], passos: [''] }];
  list.forEach((b) => addStageBlock(b));
}

function collectStageBlocks() {
  return Array.from(els.stagesBuilder.querySelectorAll('.stage-card')).map((card) => {
    const nomeParte = card.querySelector('.stage-name').value.trim();
    const ingredientes = Array.from(card.querySelectorAll('.stage-ing-body .ing-row')).map((row) => ({
      ingrediente: row.querySelector('.ing-nome').value.trim(),
      quantidade: row.querySelector('.ing-qtd').value.trim(),
      medida: row.querySelector('.ing-medida').value.trim(),
    })).filter((r) => r.ingrediente || r.quantidade || r.medida);
    const passos = Array.from(card.querySelectorAll('.stage-steps-body .step-row'))
      .map((row) => row.querySelector('.step-text').value.replace(/\r\n/g, '\n').trim())
      .filter(Boolean);
    return { nomeParte: nomeParte || 'Parte', ingredientes, passos };
  }).filter((b) => b.ingredientes.length || b.passos.length || (b.nomeParte && b.nomeParte !== 'Parte'));
}
function renderIngredientsTableHtml(rows) {
  if (!rows || !rows.length) return '<p class="empty-note">Nenhum ingrediente informado.</p>';
  const body = rows.map((it) => `
      <tr>
        <td class="col-ing">${escapeHtml(it.ingrediente || '')}</td>
        <td class="col-qtd">${escapeHtml(it.quantidade || '')}</td>
        <td class="col-medida">${escapeHtml(it.medida || '')}</td>
      </tr>`).join('');
  return `
    <div class="ing-table-wrap">
      <table class="ing-table">
        <thead><tr><th class="col-ing">Ingrediente</th><th class="col-qtd">Quantidade</th><th class="col-medida">Medida</th></tr></thead>
        <tbody>${body}</tbody>
      </table>
    </div>`;
}

function renderStageBlocksHtml(blocks) {
  if (!blocks || !blocks.length) return '<p class="empty-note">Nenhum conteúdo informado.</p>';
  return blocks.map((b, idx) => {
    const title = escapeHtml(b.nomeParte || b.etapa || 'Geral');
    const ingHtml = (b.ingredientes && b.ingredientes.length)
      ? renderIngredientsTableHtml(b.ingredientes)
      : '<p class="empty-note">Nenhum ingrediente nesta etapa.</p>';
    const passos = Array.isArray(b.passos) ? b.passos : [];
    const stepsHtml = passos.length
      ? `<ol class="steps-list-structured">${passos.map((p, i) => {
          const clean = String(p).replace(/^\s*\d+[\.\)\-]\s*/g, '').trim();
          return `
          <li class="step-item">
            <span class="step-num">${i + 1}.</span>
            <div class="step-text">${escapeHtml(clean)}</div>
          </li>`;
        }).join('')}</ol>`
      : '<p class="empty-note">Nenhum passo nesta etapa.</p>';
    return `
      <section class="recipe-stage">
        <h3 class="recipe-stage-title"><span class="recipe-stage-index">Parte ${idx + 1}:</span> ${title}</h3>
        <div class="recipe-stage-body">
          <div class="stage-block">
            <h4 class="stage-block-title">Ingredientes desta parte</h4>
            ${ingHtml}
          </div>
          <div class="stage-block">
            <h4 class="stage-block-title">Modo de preparo desta parte</h4>
            ${stepsHtml}
          </div>
        </div>
      </section>`;
  }).join('');
}

async function loadCategories() {
  const categories = await api('/api/categorias');
  state.categories = categories;
  renderCategories();
  renderCategorySuggestions();
}

async function loadRecipes() {
  const params = new URLSearchParams();
  if (Array.isArray(state.activeCategories) && state.activeCategories.length > 0) {
    params.set('categorias', state.activeCategories.join(','));
  }
  if (state.selectedIngredients.length > 0) params.set('ingredientes', state.selectedIngredients.join(','));
  const query = params.toString();
  const recipes = await api(`/api/receitas${query ? `?${query}` : ''}`);
  state.recipes = recipes;
  renderRecipes();
}

function isAllCategoriesSelected() {
  return !Array.isArray(state.activeCategories) || state.activeCategories.length === 0;
}

function toggleCategory(cat) {
  if (normalizeText(cat) === 'todos') {
    state.activeCategories = [];
    return;
  }
  const current = Array.isArray(state.activeCategories) ? state.activeCategories : [];
  const exists = current.some((c) => normalizeText(c) === normalizeText(cat));
  if (exists) {
    state.activeCategories = current.filter((c) => normalizeText(c) !== normalizeText(cat));
  } else {
    state.activeCategories = [...current, cat];
  }
  // se desmarcou tudo, volta para "Todas" (estado vazio)
  if (!state.activeCategories.length) state.activeCategories = [];
}

function renderCategories() {
  const cats = ['Todos', ...state.categories.filter((c) => normalizeText(c) !== 'todos')];
  const selected = Array.isArray(state.activeCategories) ? state.activeCategories : [];
  els.categoryFilters.innerHTML = '';
  cats.forEach((cat) => {
    const btn = document.createElement('button');
    const isAll = normalizeText(cat) === 'todos';
    const active = isAll ? isAllCategoriesSelected() : selected.some((c) => normalizeText(c) === normalizeText(cat));
    btn.className = `chip ${active ? 'active' : ''}`;
    btn.dataset.category = cat;
    btn.textContent = cat;
    btn.type = 'button';
    btn.addEventListener('click', () => {
      toggleCategory(cat);
      renderCategories();
      loadRecipes().catch((err) => showToast(err.message, 'error'));
    });
    els.categoryFilters.appendChild(btn);
  });
}

function renderCategorySuggestions() {
  els.categorySuggestions.innerHTML = '';
  state.categories.forEach((cat) => {
    const opt = document.createElement('option');
    opt.value = cat;
    els.categorySuggestions.appendChild(opt);
  });
}

function renderIngredientTags() {
  els.ingredientTags.innerHTML = '';
  state.selectedIngredients.forEach((ing) => {
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.innerHTML = `<span>${escapeHtml(ing)}</span><button type="button" class="tag-remove" aria-label="Remover ${escapeHtml(ing)}">&times;</button>`;
    tag.querySelector('button').addEventListener('click', () => {
      state.selectedIngredients = state.selectedIngredients.filter((i) => i !== ing);
      renderIngredientTags();
      loadRecipes().catch((err) => showToast(err.message, 'error'));
    });
    els.ingredientTags.appendChild(tag);
  });
}

function addIngredientFromInput() {
  const raw = els.ingredientInput.value;
  const parts = raw.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return;
  let changed = false;
  parts.forEach((part) => {
    const exists = state.selectedIngredients.some((i) => normalizeText(i) === normalizeText(part));
    if (!exists) { state.selectedIngredients.push(part); changed = true; }
  });
  els.ingredientInput.value = '';
  if (changed) { renderIngredientTags(); loadRecipes().catch((err) => showToast(err.message, 'error')); }
}

function getFilteredRecipes() {
  const term = normalizeText(state.search);
  if (!term) return state.recipes;
  return state.recipes.filter((r) => normalizeText(r.titulo).includes(term));
}

function recipeIcon(recipe) {
  const title = (recipe && typeof recipe === 'object')
    ? String(recipe.titulo || '')
    : String(recipe || '');
  const letter = title.trim().charAt(0).toUpperCase();
  return letter || 'R';
}

function formatDateBR(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('pt-BR');
}

function renderRecipes() {
  const recipes = getFilteredRecipes();
  els.recipesGrid.innerHTML = '';
  els.resultCount.textContent = String(recipes.length);
  if (recipes.length === 0) { els.emptyState.classList.remove('hidden'); return; }
  els.emptyState.classList.add('hidden');

  recipes.forEach((recipe) => {
    const card = document.createElement('article');
    card.className = 'recipe-card';
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', `Abrir receita ${recipe.titulo}`);

    const ingCount = countIngredients(recipe);
    const metaText = ingCount > 0 ? `${ingCount} ingrediente${ingCount > 1 ? 's' : ''}` : 'Ver detalhes';
    const image = String(recipe.imagem_url || '').trim();
    const safeTitle = escapeHtml(recipe.titulo);
    const safeCategory = escapeHtml(recipe.categoria || 'Sem categoria');
    const icon = (String(recipe.titulo || '').trim().charAt(0) || 'R').toUpperCase();
    const dateText = formatDateBR(recipe.data_inclusao);
    const dateLabel = dateText ? `Incluída em ${dateText}` : '';

    card.innerHTML = `
      <div class="card-media">
        ${image
          ? `<img src="${escapeHtml(image)}" alt="${safeTitle}" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';"><div class="card-placeholder" style="display:none;"><span>${escapeHtml(icon)}</span></div>`
          : `<div class="card-placeholder"><span>${escapeHtml(icon)}</span></div>`}
      </div>
      <div class="card-body">
        <span class="card-category">${safeCategory}</span>
        <h3 class="card-title">${safeTitle}</h3>
        <p class="card-meta">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19h16M4 15h16M8 11V7a2 2 0 1 1 4 0v4M6 11h12l-1 8H7l-1-8Z"/></svg>
          <span>${metaText}</span>
        </p>
        ${dateLabel ? `<p class="card-date">${escapeHtml(dateLabel)}</p>` : ''}
        <div class="card-actions">
          <button type="button" class="card-action-btn" data-action="pdf">PDF</button>
          <button type="button" class="card-action-btn" data-action="edit">Editar</button>
          <button type="button" class="card-action-btn danger" data-action="delete">Excluir</button>
        </div>
      </div>
    `;

    const open = () => openRecipeModal(recipe);
    card.addEventListener('click', (e) => {
      const actionBtn = e.target.closest('[data-action]');
      if (actionBtn) {
        e.preventDefault(); e.stopPropagation();
        const action = actionBtn.dataset.action;
        if (action === 'edit') {
          api(`/api/receitas/${recipe.id}`).then(openEditRecipeForm).catch((err) => showToast(err.message, 'error'));
        }
        if (action === 'delete') handleDeleteRecipe(recipe);
        if (action === 'pdf') exportRecipePdf(recipe);
        return;
      }
      open();
    });
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
    });

    els.recipesGrid.appendChild(card);
  });
}
function openRecipeModal(recipe) {
  state.currentRecipe = recipe;
  document.getElementById('modalCategory').textContent = recipe.categoria || 'Sem categoria';
  document.getElementById('modalTitle').textContent = recipe.titulo || 'Receita';
  const rendimento = String(recipe.rendimento || '').trim();
  els.modalYield.textContent = rendimento ? `Rendimento: ${rendimento}` : '';
  els.modalYield.style.display = rendimento ? '' : 'none';

  const img = document.getElementById('modalImage');
  const placeholder = document.getElementById('modalPlaceholder');
  const imageUrl = String(recipe.imagem_url || '').trim();
  if (imageUrl) {
    img.src = imageUrl;
    img.alt = recipe.titulo || 'Foto da receita';
    img.classList.add('show');
    placeholder.classList.add('hidden');
    img.onerror = () => {
      img.classList.remove('show');
      placeholder.classList.remove('hidden');
      placeholder.innerHTML = `<span>${recipeIcon(recipe)}</span>`;
    };
  } else {
    img.removeAttribute('src');
    img.classList.remove('show');
    placeholder.classList.remove('hidden');
    placeholder.innerHTML = `<span>${recipeIcon(recipe)}</span>`;
  }

  const blocks = parseRecipeBlocks(recipe.ingredientes_exibicao, recipe.modo_preparo);
  els.modalRecipeContent.innerHTML = renderStageBlocksHtml(blocks);
  openModal(els.viewModal);
}

function openModal(modal) {
  modal.classList.add('open');
  document.body.style.overflow = 'hidden';
}

function closeModal(modal) {
  modal.classList.remove('open');
  if (!document.querySelector('.modal-overlay.open')) {
    document.body.style.overflow = '';
  }
}

function setupModalClosers() {
  els.closeViewModal.addEventListener('click', () => closeModal(els.viewModal));
  els.closeFormModal.addEventListener('click', () => closeModal(els.formModal));
  els.cancelForm.addEventListener('click', () => closeModal(els.formModal));
  [els.viewModal].forEach((modal) => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal(modal);
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal(els.viewModal);
      closeModal(els.formModal);
      closeReportModal();
      closeImportConfirmModal(true);
    }
  });
}

let pendingImportFile = null;
let pendingImportTitles = [];

function detectCsvDelimiter(line) {
  const sc = (line.match(/;/g) || []).length;
  const cc = (line.match(/,/g) || []).length;
  return sc >= cc ? ';' : ',';
}

function parseCsvLine(line, delimiter) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') { inQuotes = false; }
      else { cur += ch; }
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === delimiter) { out.push(cur); cur = ''; }
      else { cur += ch; }
    }
  }
  out.push(cur);
  return out.map((v) => String(v || '').trim());
}

function extractTitlesFromCsvText(text) {
  const clean = String(text || '').replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/).filter((l) => l.trim() !== '');
  if (lines.length === 0) return [];

  const delimiter = detectCsvDelimiter(lines[0]);
  const header = parseCsvLine(lines[0], delimiter).map((h) => h.toLowerCase().trim());
  let titleIndex = header.indexOf('titulo');
  let start = 1;

  if (titleIndex === -1) {
    titleIndex = 0;
    start = 0;
  }

  const titles = [];
  for (let i = start; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i], delimiter);
    const titulo = String(cols[titleIndex] || '').trim();
    if (!titulo) continue;
    if (i === 0 && titulo.toLowerCase() === 'titulo') continue;
    titles.push(titulo);
  }
  return titles;
}

function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo CSV.'));
    reader.readAsText(file, 'UTF-8');
  });
}

function openImportConfirmModal(titles) {
  els.importConfirmCount.textContent = `${titles.length} receita(s) nova(s) para importar (já cadastradas foram ocultadas):`;
  els.importConfirmList.innerHTML = '';
  titles.forEach((title) => {
    const li = document.createElement('li');
    li.textContent = title;
    els.importConfirmList.appendChild(li);
  });
  openModal(els.importConfirmModal);
}

function closeImportConfirmModal(clearInput = true) {
  closeModal(els.importConfirmModal);
  pendingImportFile = null;
  pendingImportTitles = [];
  if (clearInput && els.csvInput) els.csvInput.value = '';
}

async function handleImportFileSelected(file) {
  if (!file) return;
  try {
    const text = await readFileAsText(file);
    const titles = extractTitlesFromCsvText(text);
    if (!titles.length) {
      showToast('Nenhuma receita encontrada no arquivo selecionado.', 'error');
      els.csvInput.value = '';
      return;
    }

    let existing = Array.isArray(state.recipes) ? state.recipes : [];
    try {
      const all = await api('/api/receitas');
      if (Array.isArray(all)) existing = all;
    } catch (_) { /* usa state.recipes */ }
    const existingKeys = new Set(existing.map((r) => normalizeText(r.titulo)));
    const seen = new Set();
    const newTitles = [];
    titles.forEach((t) => {
      const key = normalizeText(t);
      if (!key || existingKeys.has(key) || seen.has(key)) return;
      seen.add(key);
      newTitles.push(String(t).trim());
    });

    if (!newTitles.length) {
      showToast('Todas as receitas desta planilha já estão cadastradas no site.', 'error');
      els.csvInput.value = '';
      return;
    }

    pendingImportFile = file;
    pendingImportTitles = newTitles;
    openImportConfirmModal(newTitles);
  } catch (err) {
    console.error('Erro ao ler CSV para confirmação:', err);
    showToast(err.message || 'Erro ao ler o arquivo CSV.', 'error');
    els.csvInput.value = '';
  }
}

async function confirmImport() {
  if (!pendingImportFile) {
    closeImportConfirmModal(true);
    return;
  }

  const file = pendingImportFile;
  const formData = new FormData();
  formData.append('file', file);
  showToast('Importando CSV...', '');

  const btn = els.btnConfirmImport;
  if (btn) { btn.disabled = true; btn.textContent = 'Importando...'; }

  try {
    const res = await fetch('/api/import', { method: 'POST', body: formData });
    const result = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = result.erro || result.error || result.detalhes || 'Erro ao importar o CSV.';
      throw new Error(msg);
    }
    await loadCategories();
    await loadRecipes();
    const msg = result.message || `Importação concluída: ${result.inseridas || 0} importada(s), ${result.ignoradas_duplicadas || 0} duplicada(s), ${result.ignoradas_invalidas || 0} inválida(s).`;
    showToast(msg, 'success');
    closeImportConfirmModal(true);
  } catch (err) {
    console.error('Erro no upload do CSV:', err);
    showToast(err.message, 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Confirmar Importação'; }
  }
}
function setImagePreview(url) {
  const v = String(url || '').trim();
  if (v) {
    els.imagePreview.src = v;
    els.imagePreviewWrap.classList.remove('hidden');
  } else {
    els.imagePreview.removeAttribute('src');
    els.imagePreviewWrap.classList.add('hidden');
  }
}

function readImageFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve('');
    if (!file.type || !file.type.startsWith('image/')) {
      return reject(new Error('Selecione um arquivo de imagem válido.'));
    }
    const maxBytes = 5 * 1024 * 1024;
    if (file.size > maxBytes) {
      return reject(new Error('Imagem muito grande (máx. 5 MB). Use uma imagem menor ou URL.'));
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    reader.readAsDataURL(file);
  });
}

function resetFormModalScroll() {
  const modal = els.formModal;
  const modalContent = modal ? modal.querySelector('.modal') : null;
  if (modal) modal.scrollTop = 0;
  if (modalContent) modalContent.scrollTop = 0;
  window.scrollTo(0, 0);
  requestAnimationFrame(() => {
    if (modal) modal.scrollTop = 0;
    if (modalContent) modalContent.scrollTop = 0;
    const titleInput = els.recipeForm?.elements?.titulo;
    titleInput?.focus?.({ preventScroll: true });
  });
}

function openNewRecipeForm() {
  state.editingId = null;
  els.recipeForm.reset();
  els.recipeId.value = '';
  els.formTitle.textContent = 'Nova receita';
  els.formCategory.textContent = 'Cadastro';
  els.formFeedback.textContent = '';
  els.formFeedback.className = 'form-feedback';
  setStagesBuilder([{ nomeParte: '', ingredientes: [{}], passos: [''] }]);
  if (els.imagemArquivo) els.imagemArquivo.value = '';
  const rem = els.recipeForm.querySelector('#removerImagemFlag'); if (rem) rem.value = '0';
  setImagePreview('');
  openModal(els.formModal);
  resetFormModalScroll();
}

function openEditRecipeForm(recipe) {
  state.editingId = recipe.id;
  els.recipeId.value = String(recipe.id);
  els.formTitle.textContent = 'Editar receita';
  els.formCategory.textContent = 'Edição';
  els.formFeedback.textContent = '';
  els.formFeedback.className = 'form-feedback';
  const form = document.getElementById('recipeForm');
  const tituloInput = form ? form.querySelector('[name="titulo"]') : null;
  const categoriaInput = form ? form.querySelector('[name="categoria"]') : null;
  if (tituloInput) tituloInput.value = recipe.titulo || '';
  if (categoriaInput) categoriaInput.value = recipe.categoria || '';
  const rendInput = form ? form.querySelector('[name="rendimento"]') : null;
  if (rendInput) rendInput.value = recipe.rendimento || '';
  const blocks = parseRecipeBlocks(recipe.ingredientes_exibicao, recipe.modo_preparo);
  setStagesBuilder(blocks.length ? blocks : [{ nomeParte: '', ingredientes: [{}], passos: [''] }]);
  const imgUrlInput = form ? form.querySelector('[name="imagem_url"]') : null;
  if (imgUrlInput) imgUrlInput.value = recipe.imagem_url || '';
  if (els.imagemArquivo) els.imagemArquivo.value = '';
  const rem = els.recipeForm.querySelector('#removerImagemFlag'); if (rem) rem.value = '0';
  setImagePreview(recipe.imagem_url || '');
  closeModal(els.viewModal);
  openModal(els.formModal);
  resetFormModalScroll();
}

async function handleSaveRecipe(event) {
  event.preventDefault();
  els.formFeedback.textContent = '';
  els.formFeedback.className = 'form-feedback';

  const form = document.getElementById('recipeForm');
  const tituloInput = form ? form.querySelector('[name="titulo"]') : null;
  const categoriaInput = form ? form.querySelector('[name="categoria"]') : null;
  const rendimentoInput = form ? form.querySelector('[name="rendimento"]') : null;
  const imagemUrlInput = form ? form.querySelector('[name="imagem_url"]') : null;
  const removerFlag = form ? form.querySelector('[name="remover_imagem"]') : null;

  const titulo = String((tituloInput && tituloInput.value) || '').trim();
  const categoria = String((categoriaInput && categoriaInput.value) || '').trim();
  const rendimento = String((rendimentoInput && rendimentoInput.value) || '').trim();
  const imagemUrl = String((imagemUrlInput && imagemUrlInput.value) || '').trim();

  if (!titulo || !categoria) {
    els.formFeedback.textContent = 'Preencha os campos obrigatórios (título e categoria).';
    return;
  }

  const formData = new FormData(form || els.recipeForm);
  const blocks = collectStageBlocks();
  const allIngredients = blocks.flatMap((b) => b.ingredientes || []);
  const hasNewFile = !!(els.imagemArquivo && els.imagemArquivo.files && els.imagemArquivo.files[0]);
  const hasPreview = !!(els.imagePreview && els.imagePreview.getAttribute('src'));
  let removerImagem = (removerFlag && removerFlag.value === '1') ? '1' : '0';
  if (imagemUrl || hasNewFile || hasPreview) removerImagem = '0';
  if (!imagemUrl && !hasNewFile && !hasPreview) removerImagem = '1';

  formData.set('titulo', titulo);
  formData.set('categoria', categoria);
  formData.set('rendimento', rendimento);
  formData.set('ingredientes_busca', allIngredients.map((r) => r.ingrediente).filter(Boolean).join(', ').toLowerCase());
  formData.set('ingredientes_exibicao', JSON.stringify(blocks));
  formData.set('modo_preparo', '');
  formData.set('imagem_url', imagemUrl);
  formData.set('remover_imagem', removerImagem);

  // Garante que o arquivo selecionado (se houver) seja enviado no campo esperado pelo backend
  if (hasNewFile) {
    formData.set('imagem', els.imagemArquivo.files[0]);
  } else {
    formData.delete('imagem');
  }

  const id = els.recipeId.value ? Number(els.recipeId.value) : null;
  const isEdit = Boolean(id);
  const submitBtn = els.recipeForm.querySelector('button[type="submit"]');
  submitBtn.disabled = true;
  submitBtn.textContent = 'Salvando...';

  try {
    await api(isEdit ? `/api/receitas/${id}` : '/api/receitas', {
      method: isEdit ? 'PUT' : 'POST',
      body: formData,
    });
    els.recipeForm.reset();
    els.recipeId.value = '';
    state.editingId = null;
    if (els.imagemArquivo) els.imagemArquivo.value = '';
    closeModal(els.formModal);
    await loadCategories();
    await loadRecipes();
    showToast(isEdit ? 'Receita atualizada com sucesso!' : 'Receita salva com sucesso!', 'success');
  } catch (err) {
    els.formFeedback.textContent = err.message;
    showToast(err.message, 'error');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Salvar receita';
  }
}

async function handleDeleteRecipe(recipe) {
  if (!recipe || !recipe.id) return;
  const ok = window.confirm(`Excluir a receita "${recipe.titulo}"?`);
  if (!ok) return;
  try {
    await api(`/api/receitas/${recipe.id}`, { method: 'DELETE' });
    if (state.currentRecipe && state.currentRecipe.id === recipe.id) {
      closeModal(els.viewModal);
      state.currentRecipe = null;
    }
    await loadCategories();
    await loadRecipes();
    showToast('Receita excluída.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function slugifyFileName(name) {
  return String(name || 'receita')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'receita';
}

function escapeCsvValue(value) {
  const s = String(value ?? '');
  if (/[;"\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

function downloadCsvModel() {
  const header = ['titulo', 'categoria', 'rendimento', 'partes_json', 'imagem_url'];
  const rows = [
    {
      titulo: 'Bolo Simples de Baunilha',
      categoria: 'Bolo',
      rendimento: '12 fatias',
      partes_json: JSON.stringify([
        {
          nomeParte: 'Massa',
          ingredientes: [
            { ingrediente: 'Farinha de trigo', quantidade: '2', medida: 'xícara(s)' },
            { ingrediente: 'Açúcar', quantidade: '1', medida: 'xícara(s)' },
            { ingrediente: 'Ovos', quantidade: '3', medida: 'un' },
            { ingrediente: 'Leite', quantidade: '1', medida: 'xícara(s)' }
          ],
          passos: [
            'Misture os ingredientes secos.',
            'Adicione os ovos e o leite e misture bem.',
            'Asse em forno preaquecido até dourar.'
          ]
        }
      ]),
      imagem_url: ''
    },
    {
      titulo: 'Pizza Caseira',
      categoria: 'Salgado',
      rendimento: '2 pizzas grandes',
      partes_json: JSON.stringify([
        {
          nomeParte: 'Massa',
          ingredientes: [
            { ingrediente: 'Farinha de trigo', quantidade: '500', medida: 'g' },
            { ingrediente: 'Água morna', quantidade: '300', medida: 'ml' },
            { ingrediente: 'Fermento biológico seco', quantidade: '10', medida: 'g' },
            { ingrediente: 'Sal', quantidade: '1', medida: 'colher(es) de chá' }
          ],
          passos: [
            'Misture os ingredientes e sove até ficar lisa.',
            'Deixe descansar até dobrar de volume.',
            'Abra a massa em discos.'
          ]
        },
        {
          nomeParte: 'Recheio',
          ingredientes: [
            { ingrediente: 'Molho de tomate', quantidade: '200', medida: 'g' },
            { ingrediente: 'Mussarela', quantidade: '300', medida: 'g' },
            { ingrediente: 'Orégano', quantidade: '1', medida: 'pitada' }
          ],
          passos: [
            'Espalhe o molho sobre a massa.',
            'Cubra com mussarela e orégano.',
            'Asse até derreter o queijo.'
          ]
        }
      ]),
      imagem_url: ''
    }
  ];

  const lines = [header.join(';')];
  rows.forEach((row) => {
    lines.push(header.map((key) => escapeCsvValue(row[key])).join(';'));
  });

  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'modelo_importacao_receitas.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('Modelo CSV baixado.', 'success');
}

function buildPrintIngredientTables(rows) {
  if (!rows || !rows.length) return '<p>Nenhum ingrediente informado.</p>';
  const body = rows.map((it) => `
      <tr>
        <td>${escapeHtml(it.ingrediente || '')}</td>
        <td class="col-qtd">${escapeHtml(it.quantidade || '')}</td>
        <td class="col-medida">${escapeHtml(it.medida || '')}</td>
      </tr>`).join('');
  return `
    <table>
      <thead><tr><th>Ingrediente</th><th>Quantidade</th><th>Medida</th></tr></thead>
      <tbody>${body}</tbody>
    </table>`;
}

function exportRecipePdf(recipe) {
  if (!recipe) return;
  const area = document.getElementById('area-impressao');
  if (!area) { showToast('Área de impressão não encontrada.', 'error'); return; }

  const siteName = (document.querySelector('.hero h1')?.textContent || 'Meu Caderno de Receitas').replace(/\s+/g, ' ').trim();
  const siteUrl = window.location.origin;
  const rendimento = String(recipe.rendimento || '').trim();
  const blocks = parseRecipeBlocks(recipe.ingredientes_exibicao, recipe.modo_preparo);

  const blocksHtml = (blocks && blocks.length) ? blocks.map((b, idx) => {
    const ingHtml = (b.ingredientes && b.ingredientes.length)
      ? buildPrintIngredientTables(b.ingredientes)
      : '<p>Nenhum ingrediente nesta etapa.</p>';
    const passos = Array.isArray(b.passos) ? b.passos : [];
    const stepsHtml = passos.length
      ? `<ol class="print-steps">${passos.map((p, i) => `<li><span class="print-step-num">${i + 1}.</span> <span class="print-step-text">${escapeHtml(String(p))}</span></li>`).join('')}</ol>`
      : '<p>Nenhum passo nesta etapa.</p>';
    return `
      <div class="print-stage">
        <h3 class="print-stage-title">Parte ${idx + 1}: ${escapeHtml(b.nomeParte || b.etapa || "Parte")}</h3>
        <div class="print-group">
          <p class="print-group-title">Ingredientes desta parte</p>
          ${ingHtml}
        </div>
        <div class="print-group">
          <p class="print-group-title">Modo de preparo desta parte</p>
          ${stepsHtml}
        </div>
      </div>`;
  }).join('') : '<p>Nenhum conteúdo informado.</p>';

  const imageUrl = String(recipe.imagem_url || '').trim();
  const imageHtml = imageUrl
    ? `<img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(recipe.titulo || 'Receita')}" class="pdf-foto-receita" onerror="this.style.display='none'">`
    : '';

  area.innerHTML = `
    <div class="print-header">
      <p class="print-site">${escapeHtml(siteName)}</p>
      <p class="print-url">${escapeHtml(siteUrl)}</p>
    </div>
    <p class="print-category">${escapeHtml(recipe.categoria || 'Sem categoria')}</p>
    <h1 class="print-title">${escapeHtml(recipe.titulo || 'Receita')}</h1>
    ${rendimento ? `<p class="print-yield"><strong>Rendimento:</strong> ${escapeHtml(rendimento)}</p>` : ''}
    ${imageHtml}
    <div class="print-section">
      ${blocksHtml}
    </div>
  `;

  const img = area.querySelector('.pdf-foto-receita');
  const doPrintNow = () => {
    try { window.focus(); } catch (_) {}
    window.print();
  };
  if (img) {
    let printed = false;
    const doPrint = () => {
      if (printed) return;
      printed = true;
      doPrintNow();
    };
    if (img.complete) {
      setTimeout(doPrint, 80);
    } else {
      img.onload = doPrint;
      img.onerror = () => { img.style.display = 'none'; doPrint(); };
      setTimeout(doPrint, 800);
    }
  } else {
    setTimeout(doPrintNow, 150);
  }
}

async function getReportRecipes() {
  let base = Array.isArray(state.recipes) ? state.recipes : [];
  if (base.length === 0) {
    try {
      base = await api('/api/receitas');
    } catch (_) {
      base = [];
    }
  }
  const hasFilters = !!(String(state.search || '').trim() || state.selectedIngredients.length || state.activeCategories.length);
  if (base.length === 0 && !Array.isArray(state.recipes)) return [];
  if (hasFilters) return getFilteredRecipes();
  // sem filtros: usa lista carregada (ordem de inclusão) ou o fallback buscado
  return (Array.isArray(state.recipes) && state.recipes.length > 0) ? state.recipes : base;
}

function formatReportDate(value) {
  const formatted = formatDateBR(value);
  return formatted || '-';
}

function openReportModal() {
  const modal = els.reportModal || document.getElementById('reportModal');
  if (modal) modal.classList.add('open');
}

function closeReportModal() {
  const modal = els.reportModal || document.getElementById('reportModal');
  if (modal) modal.classList.remove('open');
}

async function exportReportCsv() {
  const rows = await getReportRecipes();
  const lines = ['Título;Categoria;Rendimento;Data de Inclusão'];
  rows.forEach((r) => {
    lines.push([r.titulo || '', r.categoria || '', r.rendimento || '', formatReportDate(r.data_inclusao || r.created_at)].map(escapeCsvValue).join(';'));
  });
  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'relatorio_receitas.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  closeReportModal();
  showToast('Relatório CSV baixado.', 'success');
}

async function exportReportPdf() {
  const rows = await getReportRecipes();
  const body = rows.map((r) => `
      <tr>
        <td>${escapeHtml(r.titulo || '')}</td>
        <td>${escapeHtml(r.categoria || '')}</td>
        <td>${escapeHtml(r.rendimento || '')}</td>
        <td>${escapeHtml(formatReportDate(r.data_inclusao || r.created_at))}</td>
      </tr>`).join('');
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <title>Relatório de Receitas Cadastradas</title>
  <style>
    body { font-family: Arial, sans-serif; margin: 24px; color: #111; }
    h1 { font-size: 22px; margin: 0 0 6px; }
    .total { margin: 0 0 16px; font-size: 13px; color: #444; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid #999; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #f2f2f2; font-weight: 700; }
  </style>
</head>
<body>
  <h1>Relatório de Receitas Cadastradas</h1>
  <p class="total">Total de receitas: ${rows.length}</p>
  <table>
    <thead><tr><th>Título</th><th>Categoria</th><th>Rendimento</th><th>Data de Inclusão</th></tr></thead>
    <tbody>${body || '<tr><td colspan="4">Nenhuma receita encontrada.</td></tr>'}</tbody>
  </table>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';
  document.body.appendChild(iframe);

  const cleanup = () => { if (iframe.parentNode) iframe.parentNode.removeChild(iframe); };
  const doc = iframe.contentDocument || iframe.contentWindow.document;
  doc.open();
  doc.write(html);
  doc.close();

  closeReportModal();
  await new Promise((resolve) => setTimeout(resolve, 250));
  const win = iframe.contentWindow;
  if (win) {
    win.onafterprint = () => { setTimeout(cleanup, 100); };
    win.focus();
    win.print();
    setTimeout(cleanup, 1500);
  } else {
    cleanup();
    showToast('Não foi possível gerar o PDF.', 'error');
  }
}

function bindEvents() {
  els.btnAddIngredient.addEventListener('click', addIngredientFromInput);
  els.ingredientInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); addIngredientFromInput(); }
  });
  els.searchInput.addEventListener('input', (e) => { state.search = e.target.value; renderRecipes(); });
  els.csvInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    handleImportFileSelected(file);
  });

  els.btnCancelImport?.addEventListener('click', () => closeImportConfirmModal(true));
  els.closeImportConfirmModal?.addEventListener('click', () => closeImportConfirmModal(true));
  els.btnConfirmImport?.addEventListener('click', confirmImport);
  els.importConfirmModal?.addEventListener('click', (e) => {
    if (e.target === els.importConfirmModal) closeImportConfirmModal(true);
  });
  els.btnNovaReceita.addEventListener('click', openNewRecipeForm);
  els.btnDownloadCsvModel?.addEventListener('click', downloadCsvModel);
  els.btnRelatorio?.addEventListener('click', openReportModal);
  els.btnCancelReport?.addEventListener('click', closeReportModal);
  els.closeReportModal?.addEventListener('click', closeReportModal);
  els.reportModal?.addEventListener('click', (e) => { if (e.target === els.reportModal) closeReportModal(); });
  els.btnReportCsv?.addEventListener('click', async () => { try { await exportReportCsv(); } catch (err) { showToast(err.message || 'Erro ao gerar relatório.', 'error'); } });
  els.btnReportPdf?.addEventListener('click', async () => { try { await exportReportPdf(); } catch (err) { showToast(err.message || 'Erro ao gerar relatório.', 'error'); } });
  els.btnAddStage.addEventListener('click', () => addStageBlock({ nomeParte: '', ingredientes: [{}], passos: [''] }));
  els.recipeForm.addEventListener('submit', handleSaveRecipe);

  els.imagemArquivo?.addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    if (!file.type || !file.type.startsWith('image/')) {
      showToast('Selecione um arquivo de imagem válido.', 'error');
      els.imagemArquivo.value = '';
      return;
    }
    const maxBytes = 5 * 1024 * 1024;
    if (file.size > maxBytes) {
      showToast('Imagem muito grande (máx. 5 MB).', 'error');
      els.imagemArquivo.value = '';
      return;
    }
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      const rem = els.recipeForm.querySelector('#removerImagemFlag');
      if (rem) rem.value = '0';
      // Mantém URL vazia quando usuário escolhe arquivo local (o arquivo vai no FormData)
      setImagePreview(dataUrl);
      showToast('Imagem selecionada. Ela será enviada ao salvar.', 'success');
    } catch (err) {
      showToast(err.message || 'Não foi possível ler a imagem.', 'error');
      els.imagemArquivo.value = '';
    }
  });

  document.getElementById('recipeForm')?.querySelector('[name="imagem_url"]')?.addEventListener('input', (e) => {
    setImagePreview(e.target.value);
    const rem = els.recipeForm.querySelector('#removerImagemFlag');
    if (rem) rem.value = e.target.value.trim() ? '0' : rem.value;
  });

  els.btnRemoverImagem?.addEventListener('click', () => {
    els.recipeForm.elements.imagem_url.value = '';
    if (els.imagemArquivo) els.imagemArquivo.value = '';
    setImagePreview('');
    const hidden = els.recipeForm.querySelector('#removerImagemFlag');
    if (hidden) hidden.value = '1';
  });
  els.btnEditRecipe.addEventListener('click', async () => {
    if (!state.currentRecipe || !state.currentRecipe.id) return;
    try {
      const full = await api(`/api/receitas/${state.currentRecipe.id}`);
      openEditRecipeForm(full);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
  els.btnDeleteRecipe.addEventListener('click', () => { if (state.currentRecipe) handleDeleteRecipe(state.currentRecipe); });
  els.btnExportPdf.addEventListener('click', () => { if (state.currentRecipe) exportRecipePdf(state.currentRecipe); });
}

async function init() {
  try {
    bindEvents();
    setupModalClosers();
    renderIngredientTags();
  } catch (err) {
    console.error('Erro ao inicializar UI:', err);
    showToast('Erro ao iniciar a interface: ' + err.message, 'error');
    return;
  }

  try {
    await loadCategories();
    await loadRecipes();
  } catch (err) {
    console.error('Erro ao carregar dados:', err);
    showToast(err.message, 'error');
    els.emptyState.classList.remove('hidden');
  }
}

init();
