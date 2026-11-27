/* ============================================================
   QuoteForge — local-only quotation & invoice generator
   All data lives in localStorage. Nothing is sent anywhere.
   ============================================================ */

const LS_KEYS = {
  profile: 'qgen_profile_v1',
  history: 'qgen_history_v1',
  activeDraft: 'qgen_active_draft_v1'
};

const DEFAULT_LOGO = 'assets/logo.png';

const DEFAULT_PROFILE = {
  name: 'Aman Srivastava',
  tagline: 'Freelance Web Developer & Designer',
  email: 'theamansri30@gmail.com',
  phone: '',
  address: '',
  website: '',
  panId: '',
  logo: DEFAULT_LOGO,
  upi: '',
  bankHolder: 'Aman Srivastava',
  bankName: '',
  bankAccount: '',
  bankIFSC: '',
  bankSwift: '',
  quotePrefix: 'QUO',
  invoicePrefix: 'INV',
  quoteCounter: 1,
  invoiceCounter: 1
};

const DEFAULT_CLIENT_PROVIDES = [
  'Logo and branding materials',
  'Website content (text, images, videos)',
  'Service / product details',
  'Contact information & social links',
  'Domain, hosting, and admin access'
];

const DEFAULT_QA_POINTS = [
  'Fully responsive layout',
  'Functional forms and integrations',
  'Optimized performance',
  'Error-free navigation',
  'Compatibility with major modern browsers'
];

const DEFAULT_TIMELINE = [
  { phase: 'Project Setup & Planning', duration: '1 day' },
  { phase: 'Design & Development', duration: '2–4 days' },
  { phase: 'Testing, revisions & final delivery', duration: '1 day' }
];

const DEFAULT_PAYMENT_TERMS = '50% advance before project start. 50% balance after project completion (before final delivery).';
const DEFAULT_NOTES = 'Any additional pages or major scope changes will be quoted separately. Work begins after the advance payment is received. Revisions beyond the agreed number will be chargeable.';

let profile = loadProfile();
let history_ = loadHistory();
let doc = null; // current in-progress document

/* ============================================================
   UTIL
   ============================================================ */
function uid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2);
}
function escapeHtml(str) {
  if (str === undefined || str === null) return '';
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function todayISO() {
  return new Date().toISOString().slice(0, 10);
}
function addDays(iso, n) {
  const d = new Date(iso);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}
function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso + 'T00:00:00');
  if (isNaN(d)) return iso;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}
function money(n, currency) {
  const num = Number(n) || 0;
  return `${currency}${num.toLocaleString('en-IN')}`;
}
function pad(n, len) { return String(n).padStart(len, '0'); }
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('is-visible');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('is-visible'), 2200);
}

/* ============================================================
   PERSISTENCE
   ============================================================ */
function loadProfile() {
  try {
    const raw = localStorage.getItem(LS_KEYS.profile);
    if (raw) return Object.assign({}, DEFAULT_PROFILE, JSON.parse(raw));
  } catch (e) { /* ignore */ }
  return Object.assign({}, DEFAULT_PROFILE);
}
function saveProfile() {
  localStorage.setItem(LS_KEYS.profile, JSON.stringify(profile));
}
function loadHistory() {
  try {
    const raw = localStorage.getItem(LS_KEYS.history);
    if (raw) return JSON.parse(raw);
  } catch (e) { /* ignore */ }
  return [];
}
function saveHistory() {
  localStorage.setItem(LS_KEYS.history, JSON.stringify(history_));
}

/* ============================================================
   NUMBERING
   ============================================================ */
function nextNumber(type) {
  const year = new Date().getFullYear();
  if (type === 'quotation') {
    const n = `${profile.quotePrefix || 'QUO'}-${year}-${pad(profile.quoteCounter, 3)}`;
    profile.quoteCounter += 1;
    saveProfile();
    return n;
  } else {
    const n = `${profile.invoicePrefix || 'INV'}-${year}-${pad(profile.invoiceCounter, 3)}`;
    profile.invoiceCounter += 1;
    saveProfile();
    return n;
  }
}

/* ============================================================
   DOCUMENT MODEL
   ============================================================ */
function newDocument() {
  const d = {
    id: uid(),
    docType: 'quotation',
    quoteNumber: null,
    invoiceNumber: null,
    date: todayISO(),
    validUntil: addDays(todayISO(), 15),
    client: { name: '', company: '', email: '', phone: '' },
    projectTitle: '',
    scopeSummary: '',
    deliverables: [''],
    clientProvides: DEFAULT_CLIENT_PROVIDES.slice(),
    qaPoints: DEFAULT_QA_POINTS.slice(),
    supportDays: 7,
    timeline: DEFAULT_TIMELINE.map(x => Object.assign({}, x)),
    costItems: [{ description: '', amount: 0 }],
    currency: '₹',
    taxPercent: 0,
    advanceReceived: 0,
    dueDays: 7,
    paymentTerms: DEFAULT_PAYMENT_TERMS,
    notes: DEFAULT_NOTES,
    status: 'draft'
  };
  assignNumbersForType(d);
  return d;
}

function assignNumbersForType(d) {
  if ((d.docType === 'quotation' || d.docType === 'both') && !d.quoteNumber) {
    d.quoteNumber = nextNumber('quotation');
  }
  if ((d.docType === 'invoice' || d.docType === 'both') && !d.invoiceNumber) {
    d.invoiceNumber = nextNumber('invoice');
  }
}

function computeTotals(d) {
  const subtotal = d.costItems.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const taxPercent = Number(d.taxPercent) || 0;
  const taxAmount = Math.round((subtotal * taxPercent) / 100 * 100) / 100;
  const total = subtotal + taxAmount;
  return { subtotal, taxPercent, taxAmount, total };
}
// Back-compat shim: some call sites just want the grand total number.
function computeTotal(d) {
  return computeTotals(d).total;
}

/* ============================================================
   FORM <-> DOCUMENT BINDING
   ============================================================ */
const listConfigs = {
  deliverables: { simple: true, placeholder: 'e.g. Custom responsive homepage design' },
  clientProvides: { simple: true, placeholder: 'e.g. Brand logo files' },
  qaPoints: { simple: true, placeholder: 'e.g. Cross-browser testing' },
  timeline: { simple: false, fields: [
      { key: 'phase', placeholder: 'Phase name', flex: 2 },
      { key: 'duration', placeholder: 'Duration', flex: 1 }
    ] },
  costItems: { simple: false, cost: true, fields: [
      { key: 'description', placeholder: 'Description', flex: 1 },
      { key: 'amount', placeholder: '0', flex: 0, type: 'number' }
    ] }
};

function renderAllLists() {
  Object.keys(listConfigs).forEach(renderList);
}

function renderList(name) {
  const container = document.querySelector(`[data-list="${name}"] .list-items`);
  if (!container) return;
  const cfg = listConfigs[name];
  container.innerHTML = '';
  doc[name].forEach((item, idx) => {
    const row = document.createElement('div');
    row.className = cfg.cost ? 'cost-row' : 'list-row';

    if (cfg.simple) {
      const input = document.createElement('input');
      input.type = 'text';
      input.value = item;
      input.placeholder = cfg.placeholder;
      input.addEventListener('input', e => { doc[name][idx] = e.target.value; renderPaper(); });
      row.appendChild(input);
    } else {
      cfg.fields.forEach(f => {
        const input = document.createElement('input');
        input.type = f.type || 'text';
        if (f.type === 'number') input.step = '1';
        input.value = item[f.key];
        input.placeholder = f.placeholder;
        input.addEventListener('input', e => {
          doc[name][idx][f.key] = f.type === 'number' ? Number(e.target.value) : e.target.value;
          if (cfg.cost) updateTotalDisplay();
          renderPaper();
        });
        row.appendChild(input);
      });
    }

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'list-row-remove';
    removeBtn.textContent = '×';
    removeBtn.title = 'Remove';
    removeBtn.addEventListener('click', () => {
      doc[name].splice(idx, 1);
      if (doc[name].length === 0 && cfg.cost) doc[name].push({ description: '', amount: 0 });
      renderList(name);
      updateTotalDisplay();
      renderPaper();
    });
    row.appendChild(removeBtn);
    container.appendChild(row);
  });
}

function addListItem(name) {
  const cfg = listConfigs[name];
  if (cfg.simple) doc[name].push('');
  else if (cfg.cost) doc[name].push({ description: '', amount: 0 });
  else doc[name].push({ phase: '', duration: '' });
  renderList(name);
}

/* ============================================================
   FORM FIELDS (simple inputs) <-> doc
   ============================================================ */
function bindSimpleField(selector, getter, setter) {
  const el = document.querySelector(selector);
  if (!el) return;
  el.value = getter();
  el.addEventListener('input', () => { setter(el.value); renderPaper(); });
}

function populateFormFromDoc() {
  const f = document.getElementById('quoteForm');
  f.clientName.value = doc.client.name;
  f.clientCompany.value = doc.client.company;
  f.clientEmail.value = doc.client.email;
  f.clientPhone.value = doc.client.phone;
  f.projectTitle.value = doc.projectTitle;
  f.docDate.value = doc.date;
  f.validUntil.value = doc.validUntil;
  f.scopeSummary.value = doc.scopeSummary;
  f.supportDays.value = doc.supportDays;
  f.currency.value = doc.currency;
  f.taxPercent.value = doc.taxPercent;
  f.advanceReceived.value = doc.advanceReceived;
  f.dueDays.value = doc.dueDays;
  f.paymentTerms.value = doc.paymentTerms;
  f.notes.value = doc.notes;

  renderAllLists();
  updateDocTypeUI();
  updateTotalDisplay();
  document.querySelectorAll('#statusSwitch button').forEach(b => {
    b.classList.toggle('is-active', b.dataset.status === (doc.status || 'draft'));
  });
  renderPaper();
}

function bindFormEvents() {
  const f = document.getElementById('quoteForm');
  f.clientName.addEventListener('input', e => { doc.client.name = e.target.value; renderPaper(); });
  f.clientCompany.addEventListener('input', e => { doc.client.company = e.target.value; renderPaper(); });
  f.clientEmail.addEventListener('input', e => { doc.client.email = e.target.value; renderPaper(); });
  f.clientPhone.addEventListener('input', e => { doc.client.phone = e.target.value; renderPaper(); });
  f.projectTitle.addEventListener('input', e => { doc.projectTitle = e.target.value; renderPaper(); updateTopbarTitle(); });
  f.docDate.addEventListener('input', e => { doc.date = e.target.value; renderPaper(); });
  f.validUntil.addEventListener('input', e => { doc.validUntil = e.target.value; renderPaper(); });
  f.scopeSummary.addEventListener('input', e => { doc.scopeSummary = e.target.value; renderPaper(); });
  f.supportDays.addEventListener('input', e => { doc.supportDays = Number(e.target.value) || 0; renderPaper(); });
  f.currency.addEventListener('input', e => { doc.currency = e.target.value || '₹'; renderPaper(); updateTotalDisplay(); });
  f.taxPercent.addEventListener('input', e => { doc.taxPercent = Number(e.target.value) || 0; renderPaper(); updateTotalDisplay(); });
  f.advanceReceived.addEventListener('input', e => { doc.advanceReceived = Number(e.target.value) || 0; renderPaper(); updateTotalDisplay(); });
  f.dueDays.addEventListener('input', e => { doc.dueDays = Number(e.target.value) || 0; renderPaper(); });
  f.paymentTerms.addEventListener('input', e => { doc.paymentTerms = e.target.value; renderPaper(); });
  f.notes.addEventListener('input', e => { doc.notes = e.target.value; renderPaper(); });

  document.querySelectorAll('[data-add]').forEach(btn => {
    btn.addEventListener('click', () => addListItem(btn.dataset.add));
  });
}

function updateTotalDisplay() {
  const { subtotal, taxPercent, taxAmount, total } = computeTotals(doc);
  const totalEl = document.getElementById('totalDisplay');
  totalEl.textContent = money(total, doc.currency);
  totalEl.title = taxPercent > 0
    ? `Subtotal ${money(subtotal, doc.currency)} + ${taxPercent}% tax (${money(taxAmount, doc.currency)})`
    : '';
  const balance = total - (Number(doc.advanceReceived) || 0);
  document.getElementById('balanceDueDisplay').value = money(balance, doc.currency);
}

function updateTopbarTitle() {
  const label = doc.projectTitle ? doc.projectTitle : 'Untitled Project';
  document.getElementById('docTitleLabel').textContent = label;
  const chip = document.getElementById('docNumberChip');
  if (doc.docType === 'quotation') chip.textContent = doc.quoteNumber || '—';
  else if (doc.docType === 'invoice') chip.textContent = doc.invoiceNumber || '—';
  else chip.textContent = `${doc.quoteNumber || '—'} / ${doc.invoiceNumber || '—'}`;
}

function updateDocTypeUI() {
  document.querySelectorAll('#docTypeSwitch button').forEach(b => {
    b.classList.toggle('is-active', b.dataset.type === doc.docType);
  });
  const validUntilField = document.getElementById('validUntilField');
  validUntilField.style.display = (doc.docType === 'invoice') ? 'none' : 'flex';
  const invoiceMoneyFields = document.getElementById('invoiceMoneyFields');
  invoiceMoneyFields.style.display = (doc.docType === 'quotation') ? 'none' : 'grid';
  updateTopbarTitle();
}

/* ============================================================
   PAPER RENDERING
   ============================================================ */
function renderPaper() {
  const paper = document.getElementById('paper');
  const parts = [];
  if (doc.docType === 'quotation' || doc.docType === 'both') {
    parts.push(renderQuotationSection());
  }
  if (doc.docType === 'both') {
    parts.push('<div class="paper-pagebreak" style="page-break-before:always; margin-top:40px; padding-top:30px; border-top:2px dashed var(--paper-line);"></div>');
  }
  if (doc.docType === 'invoice' || doc.docType === 'both') {
    parts.push(renderInvoiceSection());
  }
  paper.innerHTML = parts.join('');
}

function renderLetterhead(docTypeLabel, docNo) {
  const logo = profile.logo || DEFAULT_LOGO;
  const contactBits = [profile.email, profile.phone, profile.website].filter(Boolean).map(escapeHtml).join(' · ');
  return `
  <div class="paper-letterhead">
    <div class="paper-letterhead-brand">
      <img src="${logo}" alt="logo">
      <div>
        <div class="paper-letterhead-name">${escapeHtml(profile.name)}</div>
        <div class="paper-letterhead-tag">${escapeHtml(profile.tagline)}</div>
        <div class="paper-letterhead-contact">${contactBits}${profile.panId ? ' · PAN ' + escapeHtml(profile.panId) : ''}</div>
      </div>
    </div>
    <div class="paper-letterhead-doctype">
      <h2>${docTypeLabel}</h2>
      <div class="doc-no">${escapeHtml(docNo || '—')}</div>
    </div>
  </div>`;
}

function renderMetaBar(cells) {
  return `<div class="paper-meta-bar">${cells.map(c => `
    <div class="paper-meta-cell"><b>${escapeHtml(c[0])}</b><span>${escapeHtml(c[1])}</span></div>`).join('')}</div>`;
}

function renderBillGrid(rightLabel, rightExtra) {
  return `
  <div class="paper-bill-grid">
    <div class="paper-bill-block">
      <b>Billed To</b>
      <div>${escapeHtml(doc.client.name) || '—'}</div>
      ${doc.client.company ? `<div>${escapeHtml(doc.client.company)}</div>` : ''}
      ${doc.client.email ? `<div>${escapeHtml(doc.client.email)}</div>` : ''}
      ${doc.client.phone ? `<div>${escapeHtml(doc.client.phone)}</div>` : ''}
    </div>
    <div class="paper-bill-block">
      <b>${rightLabel}</b>
      <div>${escapeHtml(doc.projectTitle) || '—'}</div>
      ${rightExtra || ''}
    </div>
  </div>`;
}

function renderTermsList() {
  const lines = (doc.notes || '').split('\n').map(l => l.trim()).filter(Boolean);
  if (!lines.length) return '';
  return `<div class="paper-section"><h3>Terms &amp; Conditions</h3><ol>${lines.map(l => `<li>${escapeHtml(l)}</li>`).join('')}</ol></div>`;
}

function renderSignatureBlock() {
  return `
  <div class="paper-signature-row">
    <div class="paper-signature">
      <div class="paper-signature-line"></div>
      <b>${escapeHtml(profile.name)}</b>
      <span>Authorized Signatory</span>
    </div>
  </div>`;
}

function renderDisclaimer(kind) {
  const msg = kind === 'invoice'
    ? 'This is a computer-generated invoice and is valid without a physical signature. Thank you for your business.'
    : 'This quotation is an estimate based on the scope described above; final cost may vary if scope changes.';
  return `
  <div class="paper-disclaimer">${escapeHtml(msg)}</div>`;
}

function renderStamp() {
  if (!doc.status || doc.status === 'draft') return `<div class="paper-stamp status-draft">Draft</div>`;
  if (doc.status === 'sent') return `<div class="paper-stamp status-sent">Sent</div>`;
  if (doc.status === 'paid') return `<div class="paper-stamp status-paid">Paid</div>`;
  return '';
}

function renderCostTfoot(totals) {
  const rows = [];
  if (totals.taxPercent > 0) {
    rows.push(`<tr><td class="sr"></td><td>Subtotal</td><td>${money(totals.subtotal, doc.currency)}</td></tr>`);
    rows.push(`<tr><td class="sr"></td><td>Tax / GST (${totals.taxPercent}%)</td><td>${money(totals.taxAmount, doc.currency)}</td></tr>`);
  }
  rows.push(`<tr class="grand"><td class="sr"></td><td>Total</td><td>${money(totals.total, doc.currency)}</td></tr>`);
  return rows.join('');
}

function renderQuotationSection() {
  const totals = computeTotals(doc);
  const deliverables = doc.deliverables.filter(x => x.trim());
  const clientProvides = doc.clientProvides.filter(x => x.trim());
  const qaPoints = doc.qaPoints.filter(x => x.trim());
  const costItems = doc.costItems.filter(x => x.description.trim() || x.amount);

  return `
  <div class="paper-doc">
    ${renderStamp()}
    ${renderLetterhead('QUOTATION', doc.quoteNumber)}
    <div class="paper-body">
      ${renderMetaBar([
        ['Date', formatDate(doc.date)],
        ['Valid Until', formatDate(doc.validUntil)],
        ['Currency', doc.currency],
        ['Status', doc.status || 'draft']
      ])}
      ${renderBillGrid('Project')}

      ${doc.scopeSummary ? `<div class="paper-section"><h3>Project Scope</h3><p>${escapeHtml(doc.scopeSummary)}</p></div>` : ''}

      ${deliverables.length ? `<div class="paper-section"><h3>Deliverables</h3><ul>${deliverables.map(x => `<li>${escapeHtml(x)}</li>`).join('')}</ul></div>` : ''}

      ${clientProvides.length ? `<div class="paper-section"><h3>Client Will Provide</h3><ul>${clientProvides.map(x => `<li>${escapeHtml(x)}</li>`).join('')}</ul></div>` : ''}

      ${qaPoints.length ? `<div class="paper-section"><h3>Quality Assurance</h3><ul>${qaPoints.map(x => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
        ${doc.supportDays ? `<p style="margin-top:8px;">Any development-related issues reported within <b>${doc.supportDays} days</b> of final delivery will be resolved free of charge.</p>` : ''}
      </div>` : ''}

      ${doc.timeline.length ? `<div class="paper-section"><h3>Timeline</h3>${doc.timeline.filter(t => t.phase).map(t => `<div class="paper-timeline-row"><span>${escapeHtml(t.phase)}</span><span>${escapeHtml(t.duration)}</span></div>`).join('')}</div>` : ''}

      <div class="paper-section">
        <h3>Cost Estimate</h3>
        <table class="paper-table">
          <thead><tr><th class="sr">#</th><th>Description</th><th>Amount</th></tr></thead>
          <tbody>${costItems.map((i, idx) => `<tr><td class="sr">${idx + 1}</td><td>${escapeHtml(i.description)}</td><td>${money(i.amount, doc.currency)}</td></tr>`).join('')}</tbody>
          <tfoot>${renderCostTfoot(totals)}</tfoot>
        </table>
        ${doc.paymentTerms ? `
  <p style="margin-top:12px; line-height:1.7;">
    <i>Payment Terms:</i><br>
    ${escapeHtml(doc.paymentTerms).replace(/\r?\n/g, '<br>')}
  </p>
` : ''}
      </div>

      ${renderTermsList()}
      ${renderSignatureBlock()}
      ${renderDisclaimer('quotation')}
    </div>
  </div>`;
}

function renderInvoiceSection() {
  const totals = computeTotals(doc);
  const advance = Number(doc.advanceReceived) || 0;
  const balance = totals.total - advance;
  const costItems = doc.costItems.filter(x => x.description.trim() || x.amount);
  const dueDate = doc.dueDays ? addDays(doc.date || todayISO(), Number(doc.dueDays)) : null;

  return `
  <div class="paper-doc">
    ${renderStamp()}
    ${renderLetterhead('INVOICE', doc.invoiceNumber)}
    <div class="paper-body">
      ${renderMetaBar([
        ['Date', formatDate(doc.date)],
        ['Due Date', dueDate ? formatDate(dueDate) : '—'],
        ['Currency', doc.currency],
        ['Status', doc.status || 'draft']
      ])}
      ${renderBillGrid('Project')}

      ${doc.scopeSummary ? `<div class="paper-section"><h3>Project Description</h3><p>${escapeHtml(doc.scopeSummary)}</p></div>` : ''}

      <div class="paper-section">
        <h3>Cost Breakdown</h3>
        <table class="paper-table">
          <thead><tr><th class="sr">#</th><th>Description</th><th>Amount</th></tr></thead>
          <tbody>${costItems.map((i, idx) => `<tr><td class="sr">${idx + 1}</td><td>${escapeHtml(i.description)}</td><td>${money(i.amount, doc.currency)}</td></tr>`).join('')}</tbody>
          <tfoot>
            ${totals.taxPercent > 0 ? `<tr><td class="sr"></td><td>Subtotal</td><td>${money(totals.subtotal, doc.currency)}</td></tr>
            <tr><td class="sr"></td><td>Tax / GST (${totals.taxPercent}%)</td><td>${money(totals.taxAmount, doc.currency)}</td></tr>` : ''}
            <tr><td class="sr"></td><td>Total Project Cost</td><td>${money(totals.total, doc.currency)}</td></tr>
            <tr><td class="sr"></td><td>Advance Received</td><td>${money(advance, doc.currency)}</td></tr>
            <tr class="grand"><td class="sr"></td><td>Balance Due</td><td>${money(balance, doc.currency)}</td></tr>
          </tfoot>
        </table>
      </div>

      <div class="paper-section">
        <h3>Payment Details</h3>
        <div class="paper-pay-box">
          ${profile.upi ? `<div class="pay-row"><b>UPI ID</b><span>${escapeHtml(profile.upi)}</span></div>` : ''}
          ${profile.bankHolder ? `<div class="pay-row"><b>Account Holder</b><span>${escapeHtml(profile.bankHolder)}</span></div>` : ''}
          ${profile.bankName ? `<div class="pay-row"><b>Bank</b><span>${escapeHtml(profile.bankName)}</span></div>` : ''}
          ${profile.bankAccount ? `<div class="pay-row"><b>Account No.</b><span>${escapeHtml(profile.bankAccount)}</span></div>` : ''}
          ${profile.bankIFSC ? `<div class="pay-row"><b>IFSC</b><span>${escapeHtml(profile.bankIFSC)}</span></div>` : ''}
          ${profile.bankSwift ? `<div class="pay-row"><b>Swift Code</b><span>${escapeHtml(profile.bankSwift)}</span></div>` : ''}
        </div>
        ${doc.paymentTerms ? `<p style="margin-top:12px;"><i>${escapeHtml(doc.paymentTerms)}</i></p>` : ''}
      </div>

      ${renderTermsList()}
      ${renderSignatureBlock()}
      ${renderDisclaimer('invoice')}
    </div>
  </div>`;
}

/* ============================================================
   PDF EXPORT (client-side, no server, actually downloads a file)
   ============================================================ */

// Elements that must never be sliced in half across a page boundary.
const AVOID_BREAK_SELECTOR = [
  'tr', 'li', '.paper-timeline-row', '.pay-row',
  '.paper-header', '.paper-meta-bar', '.paper-bill-grid',
  '.paper-signature', '.paper-footer', '.paper-stamp',
  '.paper-section > h3'
].join(', ');

// Measures, in on-screen CSS pixels relative to `container`'s top edge, every
// element that shouldn't be cut in half, plus any hard page-break markers.
function measureBreakPoints(container) {
  const containerTop = container.getBoundingClientRect().top;
  const avoid = Array.from(container.querySelectorAll(AVOID_BREAK_SELECTOR)).map(el => {
    const r = el.getBoundingClientRect();
    return { top: r.top - containerTop, bottom: r.bottom - containerTop };
  });
  const forced = Array.from(container.querySelectorAll('.paper-pagebreak')).map(el => {
    const r = el.getBoundingClientRect();
    return { top: r.top - containerTop, bottom: r.bottom - containerTop };
  });
  return { avoid, forced };
}

// Given an ideal (fixed-height) break position, nudge it earlier so it never
// lands inside an "avoid" element, and snap to any "forced" divider (e.g. the
// gap between the Quotation and Invoice sections in a "Both" document).
function resolveBreak(cursor, idealBreak, totalHeight, avoid, forced) {
  if (idealBreak >= totalHeight) return totalHeight;

  // A forced divider inside this page's range wins outright — always start
  // the next section on a clean new page rather than filling remaining space.
  const divider = forced.find(f => f.top > cursor && f.top < idealBreak);
  if (divider) return divider.top;

  let breakAt = idealBreak;
  for (const el of avoid) {
    if (el.top < breakAt && el.bottom > breakAt && el.top > cursor) {
      breakAt = Math.min(breakAt, el.top);
    }
  }
  // Safety net: if every candidate collapsed the page to nothing, fall back
  // to the fixed height rather than looping forever.
  return breakAt > cursor ? breakAt : idealBreak;
}

async function exportPdf() {
  const paperEl = document.getElementById('paper');
  const btn = document.getElementById('btnExportPdf');
  const label = document.getElementById('btnExportPdfLabel');
  const originalLabel = label.textContent;

  if (typeof html2canvas === 'undefined' || !window.jspdf) {
    toast('PDF engine failed to load — check assets/vendor/ files are present, or use Print instead.');
    return;
  }

  btn.disabled = true;
  label.textContent = 'Generating…';

  try {
    // Save silently to history first (keeps numbering + records in sync), but don't block export if validation fails.
    if (doc.client.name && doc.projectTitle) saveCurrentDoc();

    // Measure safe break points on the live DOM (CSS px) before rasterizing.
    const { avoid, forced } = measureBreakPoints(paperEl);

    const scale = 2;
    const canvas = await html2canvas(paperEl, {
      scale,
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false
    });

    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pageWidthMm = 210;
    const pageHeightMm = 297;
    const marginMm = 8; // top/bottom breathing room on every page, incl. the first
    const contentWidthMm = pageWidthMm - marginMm * 2;
    const contentHeightMm = pageHeightMm - marginMm * 2;
    const pxPerMm = canvas.width / contentWidthMm;
    const pageHeightPx = contentHeightMm * pxPerMm;

    // Break points were measured in CSS px; convert to canvas px (× scale).
    const avoidPx = avoid.map(r => ({ top: r.top * scale, bottom: r.bottom * scale }));
    const forcedPx = forced.map(r => ({ top: r.top * scale, bottom: r.bottom * scale }));

    const sliceCanvas = document.createElement('canvas');
    const sliceCtx = sliceCanvas.getContext('2d');

    let cursor = 0;
    let pageIndex = 0;
    const totalHeight = canvas.height;

    while (cursor < totalHeight - 1) {
      const idealBreak = Math.min(cursor + pageHeightPx, totalHeight);
      let breakAt = resolveBreak(cursor, idealBreak, totalHeight, avoidPx, forcedPx);

      // If we snapped to a forced divider, skip past its own (near-zero) height
      // so the new page starts right after it instead of showing the dashed
      // divider line sitting at the very top of the next page.
      const dividerHit = forcedPx.find(f => Math.abs(f.top - breakAt) < 0.5);
      const sliceEnd = breakAt;
      const nextCursor = dividerHit ? Math.max(dividerHit.bottom, breakAt) : breakAt;

      const sliceHeightPx = Math.max(1, Math.round(sliceEnd - cursor));
      sliceCanvas.width = canvas.width;
      sliceCanvas.height = sliceHeightPx;
      sliceCtx.clearRect(0, 0, sliceCanvas.width, sliceCanvas.height);
      sliceCtx.drawImage(
        canvas,
        0, cursor, canvas.width, sliceHeightPx,
        0, 0, canvas.width, sliceHeightPx
      );

      const sliceImgData = sliceCanvas.toDataURL('image/jpeg', 0.92);
      const sliceHeightMm = sliceHeightPx / pxPerMm;

      if (pageIndex > 0) pdf.addPage();
      pdf.addImage(sliceImgData, 'JPEG', marginMm, marginMm, contentWidthMm, sliceHeightMm);

      cursor = nextCursor;
      pageIndex++;
      if (pageIndex > 40) break; // sanity guard against a runaway loop
    }

    const numberPart = doc.docType === 'invoice'
      ? doc.invoiceNumber
      : (doc.docType === 'both' ? `${doc.quoteNumber}_${doc.invoiceNumber}` : doc.quoteNumber);
    const safeClient = (doc.client.name || 'client').trim().replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '') || 'client';
    const filename = `${doc.docType}-${safeClient}-${numberPart || 'draft'}.pdf`;

    pdf.save(filename);
    toast('PDF downloaded.');
  } catch (err) {
    console.error('PDF export failed:', err);
    toast('Could not generate the PDF. Try the Print button instead.');
  } finally {
    btn.disabled = false;
    label.textContent = originalLabel;
  }
}

/* ============================================================
   SAVE / HISTORY
   ============================================================ */
function saveCurrentDoc() {
  if (!doc.client.name || !doc.projectTitle) {
    toast('Add at least a client name and project title before saving.');
    return;
  }
  const { total } = computeTotals(doc);
  const record = Object.assign({}, doc, { total, savedAt: new Date().toISOString() });
  const idx = history_.findIndex(h => h.id === doc.id);
  if (idx >= 0) history_[idx] = record; else history_.unshift(record);
  saveHistory();
  renderHistoryTable();
  toast('Saved to history.');
}

function loadDocIntoEditor(record) {
  doc = JSON.parse(JSON.stringify(record));
  populateFormFromDoc();
  switchView('editor');
}

function deleteHistoryDoc(id) {
  if (!confirm('Delete this document from history? This cannot be undone.')) return;
  history_ = history_.filter(h => h.id !== id);
  saveHistory();
  renderHistoryTable();
}

function duplicateHistoryDoc(record) {
  const copy = JSON.parse(JSON.stringify(record));
  copy.id = uid();
  copy.quoteNumber = null;
  copy.invoiceNumber = null;
  copy.status = 'draft';
  assignNumbersForType(copy);
  doc = copy;
  populateFormFromDoc();
  switchView('editor');
  toast('Duplicated as a new document with a fresh number.');
}

function setStatus(id, status) {
  const rec = history_.find(h => h.id === id);
  if (rec) { rec.status = status; saveHistory(); renderHistoryTable(); }
}

function renderHistoryTable() {
  const body = document.getElementById('historyBody');
  const empty = document.getElementById('historyEmpty');
  const query = (document.getElementById('historySearch').value || '').toLowerCase();
  const rows = history_.filter(h => {
    const hay = `${h.quoteNumber || ''} ${h.invoiceNumber || ''} ${h.client.name} ${h.client.company} ${h.projectTitle}`.toLowerCase();
    return hay.includes(query);
  });
  document.getElementById('historyCount').textContent = history_.length;
  empty.classList.toggle('is-hidden', rows.length > 0);
  body.innerHTML = rows.map(h => {
    const docNo = h.docType === 'invoice' ? h.invoiceNumber : (h.docType === 'both' ? `${h.quoteNumber} / ${h.invoiceNumber}` : h.quoteNumber);
    return `
    <tr>
      <td class="mono">${escapeHtml(docNo || '—')}</td>
      <td style="text-transform:capitalize">${h.docType}</td>
      <td>${escapeHtml(h.client.name)}${h.client.company ? ' · ' + escapeHtml(h.client.company) : ''}</td>
      <td>${escapeHtml(h.projectTitle)}</td>
      <td>${formatDate(h.date)}</td>
      <td class="mono">${money(h.total, h.currency)}</td>
      <td>
        <select class="status-select" data-id="${h.id}" style="background:transparent;border:1px solid var(--border);color:inherit;border-radius:6px;padding:3px 6px;font-size:11.5px;">
          <option value="draft" ${h.status === 'draft' ? 'selected' : ''}>Draft</option>
          <option value="sent" ${h.status === 'sent' ? 'selected' : ''}>Sent</option>
          <option value="paid" ${h.status === 'paid' ? 'selected' : ''}>Paid</option>
        </select>
      </td>
      <td class="row-actions">
        <button data-act="open" data-id="${h.id}">Open</button>
        <button data-act="dup" data-id="${h.id}">Duplicate</button>
        <button data-act="del" data-id="${h.id}" class="danger">Delete</button>
      </td>
    </tr>`;
  }).join('');

  body.querySelectorAll('button[data-act]').forEach(btn => {
    btn.addEventListener('click', () => {
      const rec = history_.find(h => h.id === btn.dataset.id);
      if (!rec) return;
      if (btn.dataset.act === 'open') loadDocIntoEditor(rec);
      if (btn.dataset.act === 'dup') duplicateHistoryDoc(rec);
      if (btn.dataset.act === 'del') deleteHistoryDoc(rec.id);
    });
  });
  body.querySelectorAll('.status-select').forEach(sel => {
    sel.addEventListener('change', () => setStatus(sel.dataset.id, sel.value));
  });
}

/* ============================================================
   VIEW SWITCHING
   ============================================================ */
function switchView(name) {
  document.querySelectorAll('.view').forEach(v => v.classList.add('is-hidden'));
  document.getElementById(`view-${name}`).classList.remove('is-hidden');
  document.querySelectorAll('.rail-btn').forEach(b => b.classList.toggle('is-active', b.dataset.view === name));
  if (name === 'history') renderHistoryTable();
  if (name === 'profile') populateProfileForm();
}

/* ============================================================
   PROFILE VIEW
   ============================================================ */
function populateProfileForm() {
  const f = document.getElementById('profileForm');
  f.name.value = profile.name;
  f.tagline.value = profile.tagline;
  f.email.value = profile.email;
  f.phone.value = profile.phone;
  f.address.value = profile.address;
  f.website.value = profile.website;
  f.panId.value = profile.panId;
  f.upi.value = profile.upi;
  f.bankHolder.value = profile.bankHolder;
  f.bankName.value = profile.bankName;
  f.bankAccount.value = profile.bankAccount;
  f.bankIFSC.value = profile.bankIFSC;
  f.bankSwift.value = profile.bankSwift;
  f.quotePrefix.value = profile.quotePrefix;
  f.invoicePrefix.value = profile.invoicePrefix;
  f.quoteCounter.value = profile.quoteCounter;
  f.invoiceCounter.value = profile.invoiceCounter;
  document.getElementById('logoPreview').src = profile.logo;
}

function bindProfileEvents() {
  const f = document.getElementById('profileForm');
  f.addEventListener('submit', e => {
    e.preventDefault();
    profile.name = f.name.value || DEFAULT_PROFILE.name;
    profile.tagline = f.tagline.value;
    profile.email = f.email.value;
    profile.phone = f.phone.value;
    profile.address = f.address.value;
    profile.website = f.website.value;
    profile.panId = f.panId.value;
    profile.upi = f.upi.value;
    profile.bankHolder = f.bankHolder.value;
    profile.bankName = f.bankName.value;
    profile.bankAccount = f.bankAccount.value;
    profile.bankIFSC = f.bankIFSC.value;
    profile.bankSwift = f.bankSwift.value;
    profile.quotePrefix = f.quotePrefix.value || 'QUO';
    profile.invoicePrefix = f.invoicePrefix.value || 'INV';
    profile.quoteCounter = Number(f.quoteCounter.value) || 1;
    profile.invoiceCounter = Number(f.invoiceCounter.value) || 1;
    saveProfile();
    renderPaper();
    const conf = document.getElementById('profileSaved');
    conf.classList.remove('is-hidden');
    setTimeout(() => conf.classList.add('is-hidden'), 1800);
    toast('Profile saved.');
  });

  f.logoFile.addEventListener('change', () => {
    const file = f.logoFile.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      profile.logo = reader.result;
      document.getElementById('logoPreview').src = profile.logo;
      saveProfile();
      renderPaper();
      toast('Logo updated.');
    };
    reader.readAsDataURL(file);
  });

  document.getElementById('btnResetLogo').addEventListener('click', () => {
    profile.logo = DEFAULT_LOGO;
    document.getElementById('logoPreview').src = profile.logo;
    saveProfile();
    renderPaper();
  });
}

/* ============================================================
   BACKUP / RESTORE
   ============================================================ */
function bindBackupEvents() {
  document.getElementById('btnExportJson').addEventListener('click', () => {
    const payload = { profile, history: history_, exportedAt: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quoteforge-backup-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById('importFile').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const payload = JSON.parse(reader.result);
        if (payload.profile) profile = Object.assign({}, DEFAULT_PROFILE, payload.profile);
        if (payload.history) history_ = payload.history;
        saveProfile();
        saveHistory();
        toast('Backup restored.');
        renderHistoryTable();
      } catch (err) {
        toast('Could not read that file — is it a QuoteForge backup?');
      }
    };
    reader.readAsText(file);
  });
}

/* ============================================================
   TOP-LEVEL BINDINGS
   ============================================================ */
function bindTopbarEvents() {
  document.querySelectorAll('#docTypeSwitch button').forEach(btn => {
    btn.addEventListener('click', () => {
      doc.docType = btn.dataset.type;
      assignNumbersForType(doc);
      updateDocTypeUI();
      renderPaper();
    });
  });

  document.querySelectorAll('#statusSwitch button').forEach(btn => {
    btn.addEventListener('click', () => {
      doc.status = btn.dataset.status;
      document.querySelectorAll('#statusSwitch button').forEach(b => b.classList.toggle('is-active', b === btn));
      renderPaper();
    });
  });

  document.getElementById('btnResetForm').addEventListener('click', () => {
    if (!confirm('Clear the form and start a new document? Unsaved changes will be lost.')) return;
    doc = newDocument();
    populateFormFromDoc();
  });

  document.getElementById('btnSaveDraft').addEventListener('click', saveCurrentDoc);

  document.getElementById('btnPrintDoc').addEventListener('click', () => window.print());

  document.getElementById('btnExportPdf').addEventListener('click', exportPdf);

  document.querySelectorAll('.rail-btn[data-view]').forEach(btn => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  document.getElementById('historySearch').addEventListener('input', renderHistoryTable);

  // mobile tabs
  document.querySelectorAll('.mtab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.mtab').forEach(t => t.classList.remove('is-active'));
      tab.classList.add('is-active');
      const formPane = document.getElementById('formPane');
      const previewPane = document.getElementById('previewPane');
      if (tab.dataset.tab === 'edit') {
        formPane.classList.remove('is-mobile-hidden');
        previewPane.classList.remove('is-mobile-active');
      } else {
        formPane.classList.add('is-mobile-hidden');
        previewPane.classList.add('is-mobile-active');
      }
    });
  });
}

/* ============================================================
   INIT
   ============================================================ */
function init() {
  doc = newDocument();
  bindFormEvents();
  bindTopbarEvents();
  bindProfileEvents();
  bindBackupEvents();
  populateFormFromDoc();
  renderHistoryTable();
}

document.addEventListener('DOMContentLoaded', init);
