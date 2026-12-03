"use strict";

const STORAGE_KEY = "certifica-demo-v1";
const DEFAULT_PASSWORD = "1234";
const app = document.querySelector("#main-content");
const sessionActions = document.querySelector("#session-actions");

let state;
let currentUser = null;
let activeAdminTab = "events";
let eventSearch = "";
let registeringEventId = "";

function defaultSettings() {
  return {
    organizationName: "Certifica",
    tagline: "Aprendizado que merece ser celebrado.",
    logoData: "",
    primaryColor: "#12263a",
    accentColor: "#b78a45",
    certificateIssuer: "Organização do evento",
    certificateFooter: "Documento emitido digitalmente"
  };
}

function validHexColor(value, fallback) {
  return /^#[0-9a-f]{6}$/i.test(String(value || "")) ? value : fallback;
}

function getSharedEventId() {
  const params = new URLSearchParams(window.location.search);
  return params.get("id") || params.get("evento");
}

function getSharedEvent() {
  const params = new URLSearchParams(window.location.search);
  const eventId = params.get("id");
  const eventSlug = params.get("evento");
  if (!eventId && !eventSlug) return null;
  return state.events.find((event) => event.id === eventId) ||
    state.events.find((event) => event.id === eventSlug) ||
    state.events.find((event) => slugify(event.title) === eventSlug) ||
    null;
}

function slugify(value) {
  const slug = String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return slug || "evento";
}

function getEventUrl(eventId) {
  const url = new URL(window.location.href);
  const event = state.events.find((item) => item.id === eventId);
  if (!event) throw new Error("Não foi possível gerar o link: evento não encontrado.");
  url.searchParams.set("evento", slugify(event.title));
  url.searchParams.set("id", event.id);
  return url.href;
}

function uid() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function normalizeCpf(value) {
  return String(value || "").replace(/\D/g, "");
}

function formatCpf(value) {
  const cpf = normalizeCpf(value).slice(0, 11);
  return cpf
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1-$2");
}

function isValidCpf(value) {
  const cpf = normalizeCpf(value);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const digit = (length) => {
    let sum = 0;
    for (let i = 0; i < length; i += 1) sum += Number(cpf[i]) * (length + 1 - i);
    const result = (sum * 10) % 11;
    return result === 10 ? 0 : result;
  };
  return digit(9) === Number(cpf[9]) && digit(10) === Number(cpf[10]);
}

async function hashPassword(password) {
  const bytes = new TextEncoder().encode(password);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function formatDate(value) {
  if (!value) return "Data a definir";
  const dateValue = String(value);
  const parsedDate = new Date(dateValue.length === 10 ? `${dateValue}T12:00:00` : dateValue);
  return Number.isNaN(parsedDate.getTime()) ? "Data a definir" : parsedDate.toLocaleDateString("pt-BR");
}

function formatEventPeriod(event) {
  const start = formatDate(event.date);
  if (!event.dateEnd || event.dateEnd === event.date) return start;
  return `${start} a ${formatDate(event.dateEnd)}`;
}

function eventHasBack(event) {
  return Boolean(String(event.programContent || "").trim() || event.certificateMode === "duplex");
}

function getValidationUrl(issuanceId) {
  const url = new URL(window.location.href);
  url.search = "";
  url.hash = "";
  url.searchParams.set("validar", issuanceId);
  return url.href;
}

function getCertificateCode(issuanceId) {
  return `CERT-${String(issuanceId).replace(/-/g, "").toUpperCase()}`;
}

function loadState() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      state = JSON.parse(saved);
      if (!Array.isArray(state.users) || !Array.isArray(state.events) ||
          !Array.isArray(state.registrations) || !Array.isArray(state.issued)) {
        throw new Error("Os dados salvos estão incompletos.");
      }
      const defaults = defaultSettings();
      const savedSettings = state.settings && typeof state.settings === "object" ? state.settings : {};
      state.settings = { ...defaults, ...savedSettings };
      Object.keys(defaults).forEach((key) => {
        if (typeof state.settings[key] !== "string") state.settings[key] = defaults[key];
      });
      if (!/^data:image\/(?:png|jpeg|webp);base64,/i.test(state.settings.logoData)) state.settings.logoData = "";
      return;
    } catch (error) {
      throw new Error(`Não foi possível ler os dados salvos: ${error.message}`);
    }
  }
  state = { users: [], events: [], registrations: [], issued: [], settings: defaultSettings() };
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    throw new Error("Não foi possível salvar. O armazenamento do navegador pode estar cheio.");
  }
}

async function initialize() {
  try {
    loadState();
    if (!state.users.some((user) => user.role === "admin")) {
      state.users.push({
        id: uid(), name: "Administrador", cpf: "00000000000", role: "admin",
        passwordHash: await hashPassword(DEFAULT_PASSWORD), mustChangePassword: true
      });
    }
    if (!state.events.length) {
      state.events.push({
        id: uid(),
        title: "Congresso de Tecnologia e Inovação",
        description: "Participação nas atividades e palestras do congresso.",
        date: "2026-12-03",
        dateEnd: "2026-12-03",
        location: "Centro de Convenções",
        instructorName: "Equipe organizadora",
        organizerName: state.settings.organizationName,
        organizerLogoData: "",
        workloadHours: 8,
        modality: "Presencial",
        issueLocation: "São Paulo, SP",
        issueDate: "2026-12-03",
        signatory1Name: "Ana Costa",
        signatory1Role: "Coordenação do congresso",
        signatory2Name: "Paulo Souza",
        signatory2Role: "Direção acadêmica",
        programContent: "Inovação e transformação digital\nTecnologias emergentes\nEmpreendedorismo e desenvolvimento de projetos",
        certificateMode: "duplex",
        artData: ""
      });
    }
    saveState();
    applyBranding();
    const validationCode = new URLSearchParams(window.location.search).get("validar");
    validationCode ? renderCertificateValidation(validationCode) : renderLogin();
  } catch (error) {
    app.innerHTML = `<div class="notice error">${escapeHtml(error.message)}</div>`;
  }
}

function setSessionActions() {
  if (!currentUser) {
    sessionActions.innerHTML = "";
    return;
  }
  sessionActions.innerHTML = `
    <span>Olá, <strong>${escapeHtml(currentUser.name.split(" ")[0])}</strong></span>
    <button class="header-link" type="button" data-action="logout">Sair</button>`;
  sessionActions.querySelector('[data-action="logout"]').addEventListener("click", logout);
}

function applyBranding() {
  const settings = state.settings;
  const defaults = defaultSettings();
  const organizationName = settings.organizationName || defaults.organizationName;
  const root = document.documentElement;
  root.style.setProperty("--navy", validHexColor(settings.primaryColor, defaults.primaryColor));
  root.style.setProperty("--blue", validHexColor(settings.primaryColor, defaults.primaryColor));
  root.style.setProperty("--gold", validHexColor(settings.accentColor, defaults.accentColor));

  const brand = document.querySelector(".brand");
  const hasLogo = typeof settings.logoData === "string" && /^data:image\/(?:png|jpeg|webp);base64,/i.test(settings.logoData);
  const logo = hasLogo
    ? `<img class="brand-logo" src="${escapeHtml(settings.logoData)}" alt="">`
    : `<span class="brand-mark" aria-hidden="true">${escapeHtml(organizationName.charAt(0).toUpperCase())}</span>`;
  brand.innerHTML = `${logo}<span>${escapeHtml(organizationName)}</span>`;
  brand.setAttribute("aria-label", `${organizationName}, início`);
  document.querySelector(".footer").textContent = `${organizationName} · Plataforma demonstrativa de certificados`;
  document.title = `${organizationName} — Emissão de certificados`;
}

function notice(message, kind = "") {
  return `<div class="notice ${kind}" role="status">${escapeHtml(message)}</div>`;
}

function renderSharedEventPreview() {
  const params = new URLSearchParams(window.location.search);
  if (!params.has("evento") && !params.has("id")) return "";
  const event = getSharedEvent();
  if (!event) return notice("Este link aponta para um evento que não está cadastrado neste navegador. Na versão demonstrativa, os eventos ficam salvos localmente e não são compartilhados entre dispositivos.", "error");
  return `
    <div class="shared-event-preview">
      ${eventBanner(event)}
      <div>
        <p class="eyebrow">Evento selecionado</p>
        <strong>${escapeHtml(event.title)}</strong>
        <p class="small">${formatEventPeriod(event)} · ${escapeHtml(event.location || "Local a definir")}</p>
        <p class="small">${escapeHtml(event.description || "Participe e receba seu certificado.")}</p>
      </div>
    </div>`;
}

function renderCertificateValidation(code) {
    currentUser = null;
    setSessionActions();
    const issuance = state.issued.find((item) => item.id === code);
    const event = issuance && state.events.find((item) => item.id === issuance.eventId);
    const registration = issuance && state.registrations.find((item) => item.eventId === issuance.eventId && item.cpf === issuance.cpf);
    const valid = Boolean(issuance && event && registration);
    app.innerHTML = `
      <section class="password-layout">
        <div class="panel validation-panel">
          <p class="eyebrow">Validação de certificado</p>
          <span class="badge ${valid ? "done" : "pending"}">${valid ? "Certificado válido" : "Certificado não encontrado"}</span>
          <h1>${valid ? "Autenticidade confirmada" : "Não foi possível validar"}</h1>
          ${valid ? `
            <dl class="validation-details">
              <dt>Participante</dt><dd>${escapeHtml(registration.fullName || registration.name || "Participante")}</dd>
              <dt>Evento</dt><dd>${escapeHtml(event.title)}</dd>
              <dt>Participação</dt><dd>${escapeHtml(registration.participationType || "Participante")}</dd>
              <dt>Documento</dt><dd>${escapeHtml(registration.documentType || "CPF")} ${escapeHtml(registration.documentType === "RG" ? registration.documentNumber : formatCpf(registration.documentNumber || registration.cpf))}</dd>
              <dt>Realização</dt><dd>${escapeHtml(formatEventPeriod(event))}</dd>
              <dt>Emitido em</dt><dd>${formatDate(issuance.issuedAt)}</dd>
              <dt>Código</dt><dd class="certificate-code">${escapeHtml(getCertificateCode(issuance.id))}</dd>
            </dl>` : `<p class="muted">O código informado não corresponde a uma emissão salva nesta instalação demonstrativa.</p>`}
          <p class="small muted">Esta validação consulta os dados locais deste navegador. Para validação pública, a aplicação precisa de um servidor compartilhado.</p>
        </div>
      </section>`;
}

function renderLogin(errorMessage = "") {
  currentUser = null;
  setSessionActions();
  app.innerHTML = `
    <section class="auth-layout">
      <div class="auth-intro">
        <p class="eyebrow">Reconhecimento que acompanha você</p>
        <div class="intro-rule"></div>
        <h1>${escapeHtml(state.settings.tagline || defaultSettings().tagline)}</h1>
        <p>Acesse seus eventos e emita certificados de participação em poucos passos.</p>
        ${renderSharedEventPreview()}
      </div>
      <div class="auth-panel">
        <p class="eyebrow">Área do participante</p>
        <h2>Entre na sua conta</h2>
        <p class="muted small">Use seu CPF e senha para continuar.</p>
        ${errorMessage ? notice(errorMessage, "error") : ""}
        <form id="login-form" class="form-stack">
          <div class="field">
            <label for="login-cpf">CPF</label>
            <input id="login-cpf" name="cpf" inputmode="numeric" autocomplete="username" placeholder="000.000.000-00" required>
          </div>
          <div class="field">
            <label for="login-password">Senha</label>
            <input id="login-password" name="password" type="password" autocomplete="current-password" required>
          </div>
          <button class="btn btn-primary btn-block" type="submit">Entrar na plataforma</button>
        </form>
        <p class="auth-switch"><button type="button" data-action="forgot-password">Esqueci minha senha</button></p>
        <p class="auth-switch">Ainda não tem conta? <button type="button" data-action="signup">Criar conta de participante</button></p>
        <div class="demo-note"><strong>Acesso de demonstração:</strong> CPF <strong>000.000.000-00</strong> · senha <strong>1234</strong>. No primeiro acesso, será solicitado criar uma nova senha.</div>
      </div>
    </section>`;
  app.querySelector("#login-cpf").addEventListener("input", (event) => {
    event.target.value = formatCpf(event.target.value);
  });
  app.querySelector("#login-form").addEventListener("submit", login);
  app.querySelector('[data-action="signup"]').addEventListener("click", renderSignup);
  app.querySelector('[data-action="forgot-password"]').addEventListener("click", renderForgotPassword);
}

function renderForgotPassword() {
  setSessionActions();
  app.innerHTML = `
    <section class="password-layout">
      <div class="panel">
        <p class="eyebrow">Recuperação de acesso</p>
        <h1>Esqueceu sua senha?</h1>
        <p class="muted">Nesta versão demonstrativa não há envio de e-mail para redefinição. Para proteger sua conta, peça ao administrador da plataforma que redefina sua senha.</p>
        <div class="notice">O administrador pode fazer isso em <strong>Gestão da plataforma → Usuários → Redefinir senha</strong>. A senha temporária será <strong>1234</strong> e você deverá criar uma nova senha no próximo acesso.</div>
        <p class="small muted">Se você administra esta demonstração, entre com outra conta de administrador para redefinir seu acesso.</p>
        <button class="btn btn-primary" type="button" data-action="back-login">Voltar ao login</button>
      </div>
    </section>`;
  app.querySelector('[data-action="back-login"]').addEventListener("click", () => renderLogin());
}

function renderSignup(errorMessage = "") {
  app.innerHTML = `
    <section class="auth-layout">
      <div class="auth-intro">
        <p class="eyebrow">Comece por aqui</p>
        <div class="intro-rule"></div>
        <h1>Seu próximo certificado começa com uma conta.</h1>
        <p>Cadastre seus dados para se inscrever em eventos e acompanhar suas emissões.</p>
        ${renderSharedEventPreview()}
      </div>
      <div class="auth-panel">
        <p class="eyebrow">Cadastro de participante</p>
        <h2>Criar conta</h2>
        <p class="muted small">Uma senha provisória será criada para você.</p>
        ${errorMessage ? notice(errorMessage, "error") : ""}
        <form id="signup-form" class="form-stack">
          <div class="field"><label for="signup-name">Nome completo</label><input id="signup-name" name="name" autocomplete="name" required minlength="3"></div>
          <div class="field"><label for="signup-cpf">CPF</label><input id="signup-cpf" name="cpf" inputmode="numeric" placeholder="000.000.000-00" required></div>
          <button class="btn btn-primary btn-block" type="submit">Criar conta</button>
        </form>
        <p class="auth-switch">Já tem uma conta? <button type="button" data-action="back-login">Voltar ao login</button></p>
        <div class="demo-note">Sua senha inicial será <strong>1234</strong> e precisará ser alterada no primeiro acesso.</div>
      </div>
    </section>`;
  app.querySelector("#signup-cpf").addEventListener("input", (event) => {
    event.target.value = formatCpf(event.target.value);
  });
  app.querySelector("#signup-form").addEventListener("submit", signup);
  app.querySelector('[data-action="back-login"]').addEventListener("click", () => renderLogin());
}

async function login(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const cpf = normalizeCpf(form.get("cpf"));
  const passwordHash = await hashPassword(form.get("password"));
  const user = state.users.find((item) => item.cpf === cpf && item.passwordHash === passwordHash);
  if (!user) {
    renderLogin("CPF ou senha inválidos.");
    return;
  }
  currentUser = user;
  if (user.mustChangePassword) {
    renderPasswordChange();
    return;
  }
  user.role === "admin" ? renderAdmin() : renderParticipant();
}

async function signup(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const name = String(form.get("name") || "").trim();
  const cpf = normalizeCpf(form.get("cpf"));
  if (!name || !isValidCpf(cpf)) {
    renderSignup("Informe um nome completo e um CPF válido.");
    return;
  }
  if (state.users.some((user) => user.cpf === cpf)) {
    renderSignup("Já existe uma conta cadastrada com este CPF. Faça login ou procure o administrador.");
    return;
  }
  const newUser = {
    id: uid(), name, cpf, role: "user",
    passwordHash: await hashPassword(DEFAULT_PASSWORD), mustChangePassword: true
  };
  state.users.push(newUser);
  try {
    saveState();
    currentUser = newUser;
    renderPasswordChange("Conta criada. Escolha sua senha pessoal para continuar.");
  } catch (error) {
    state.users = state.users.filter((user) => user.id !== newUser.id);
    renderSignup(error.message);
  }
}

function renderPasswordChange(message = "Por segurança, defina uma nova senha para acessar a plataforma.") {
  setSessionActions();
  app.innerHTML = `
    <section class="password-layout">
      <div class="panel">
        <p class="eyebrow">Primeiro acesso</p>
        <h1>Crie sua nova senha</h1>
        <p class="muted">${escapeHtml(message)}</p>
        <form id="password-form" class="form-stack">
          <div class="field"><label for="new-password">Nova senha</label><input id="new-password" name="password" type="password" autocomplete="new-password" minlength="8" required><p class="field-hint">Use pelo menos 8 caracteres.</p></div>
          <div class="field"><label for="confirm-password">Confirme a nova senha</label><input id="confirm-password" name="confirm" type="password" autocomplete="new-password" minlength="8" required></div>
          <button class="btn btn-primary" type="submit">Salvar nova senha</button>
        </form>
      </div>
    </section>`;
  app.querySelector("#password-form").addEventListener("submit", changePassword);
}

async function changePassword(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const password = String(form.get("password"));
  if (password.length < 8) {
    renderPasswordChangeError("A senha precisa ter pelo menos 8 caracteres.");
    return;
  }
  if (password !== form.get("confirm")) {
    renderPasswordChangeError("As senhas informadas não coincidem.");
    return;
  }
  const previousPasswordHash = currentUser.passwordHash;
  const previouslyRequiredChange = currentUser.mustChangePassword;
  currentUser.passwordHash = await hashPassword(password);
  currentUser.mustChangePassword = false;
  try {
    saveState();
    currentUser.role === "admin" ? renderAdmin() : renderParticipant();
  } catch (error) {
    currentUser.passwordHash = previousPasswordHash;
    currentUser.mustChangePassword = previouslyRequiredChange;
    renderPasswordChangeError(error.message);
  }
}

function renderPasswordChangeError(message) {
  const existing = app.querySelector(".notice");
  if (existing) existing.remove();
  app.querySelector(".panel").insertAdjacentHTML("afterbegin", notice(message, "error"));
}

function logout() {
  currentUser = null;
  renderLogin();
}

function getRegistration(eventId, cpf) {
  return state.registrations.find((item) => item.eventId === eventId && item.cpf === cpf);
}

function getIssued(eventId, cpf) {
  return state.issued.find((item) => item.eventId === eventId && item.cpf === cpf);
}

function eventArt(event, className = "") {
  if (event.artData) return `<img class="${className}" src="${event.artData}" alt="Arte do certificado de ${escapeHtml(event.title)}">`;
  return `<div class="template-thumb ${className}" aria-label="Arte de certificado demonstrativa">${templateThumb()}</div>`;
}

function eventBanner(event) {
  if (!event.bannerData || !/^data:image\/(?:jpeg|webp);base64,/i.test(event.bannerData)) return "";
  return `<div class="event-banner"><img src="${escapeHtml(event.bannerData)}" alt="Banner do evento ${escapeHtml(event.title)}"></div>`;
}

function templateThumb() {
  return `<span class="thumb-seal">C</span><span class="thumb-title">CERTIFICADO</span><span class="thumb-line"></span>`;
}

function renderAdmin() {
  activeAdminTab = "events";
  setSessionActions();
  app.innerHTML = `
    <div class="page-heading">
      <div><p class="eyebrow">Painel administrativo</p><h1>Gestão da plataforma</h1><p class="muted">Cadastre eventos, gerencie participantes e acompanhe as emissões.</p></div>
    </div>
    <div class="tab-list" role="tablist" aria-label="Seções administrativas">
      <button class="tab" role="tab" data-tab="events" aria-selected="true">Eventos</button>
      <button class="tab" role="tab" data-tab="users" aria-selected="false">Usuários</button>
      <button class="tab" role="tab" data-tab="registrations" aria-selected="false">Inscrições e emissões</button>
      <button class="tab" role="tab" data-tab="settings" aria-selected="false">Personalização</button>
    </div>
    <section id="admin-content"></section>`;
  app.querySelectorAll(".tab").forEach((tab) => tab.addEventListener("click", () => {
    activeAdminTab = tab.dataset.tab;
    app.querySelectorAll(".tab").forEach((item) => item.setAttribute("aria-selected", String(item === tab)));
    renderAdminTab();
  }));
  renderAdminTab();
}

function renderAdminTab() {
  const content = app.querySelector("#admin-content");
  if (activeAdminTab === "events") content.innerHTML = renderAdminEvents();
  if (activeAdminTab === "users") content.innerHTML = renderAdminUsers();
  if (activeAdminTab === "registrations") content.innerHTML = renderAdminRegistrations();
  if (activeAdminTab === "settings") content.innerHTML = renderAdminSettings();
  wireAdminTab();
}

function renderAdminEvents() {
  const events = state.events.map((event) => `
    <article class="event-card">
      ${eventBanner(event)}
      <div class="event-art">${eventArt(event)}</div>
      <div class="event-card-content">
        <span class="badge">${eventHasBack(event) ? "Frente e verso" : "Frente única"}</span>
        <h3>${escapeHtml(event.title)}</h3>
        <p class="muted small">${escapeHtml(event.description || "Sem descrição.")}</p>
        <div class="event-meta"><span>${formatEventPeriod(event)}</span><span>${escapeHtml(event.location || "Local a definir")}</span><span>${event.workloadHours ? `${escapeHtml(event.workloadHours)} horas` : "Carga horária a definir"}</span><span>${state.registrations.filter((item) => item.eventId === event.id).length} inscrições</span></div>
        <div class="event-actions">
          <a class="btn btn-secondary" href="${escapeHtml(getEventUrl(event.id))}" target="_blank" rel="noopener">Abrir link do evento</a>
          <button class="btn btn-quiet" type="button" data-copy-event="${escapeHtml(event.id)}">Copiar link</button>
        </div>
      </div>
    </article>`).join("");
  return `
    <div class="admin-grid">
      <section class="panel">
        <div class="panel-heading"><div><h2>Criar evento</h2><p class="muted small">Defina os dados e o formato do certificado.</p></div></div>
        <form id="event-form" class="form-stack">
          <div class="field"><label for="event-title">Nome do evento</label><input id="event-title" name="title" placeholder="Ex.: Palestra sobre inovação" required></div>
          <div class="field"><label for="event-description">Descrição</label><textarea id="event-description" name="description" placeholder="Descreva brevemente o evento ou a atividade."></textarea></div>
          <div class="field">
            <label for="event-banner">Banner do evento (opcional)</label>
            <input id="event-banner" name="banner" type="file" accept="image/png,image/jpeg,image/webp">
            <p class="field-hint">Imagem horizontal exibida no cartão do evento e na página aberta pelo link. PNG, JPG ou WebP, até 8 MB.</p>
            <div class="banner-preview" id="banner-preview"><span class="logo-placeholder">A prévia do banner aparecerá aqui</span></div>
          </div>
          <div class="settings-grid">
            <div class="field"><label for="event-date">Início do período</label><input id="event-date" name="date" type="date"></div>
            <div class="field"><label for="event-date-end">Fim do período (opcional)</label><input id="event-date-end" name="dateEnd" type="date"></div>
          </div>
          <div class="settings-grid">
            <div class="field"><label for="event-location">Local de realização</label><input id="event-location" name="location" placeholder="Cidade ou instituição"></div>
            <div class="field"><label for="event-hours">Carga horária total (horas)</label><input id="event-hours" name="workloadHours" type="number" min="0.5" step="0.5" placeholder="Ex.: 8"></div>
          </div>
          <div class="settings-grid">
            <div class="field"><label for="event-modality">Modalidade</label><select id="event-modality" name="modality"><option value="Presencial">Presencial</option><option value="Online">Online</option><option value="Híbrido">Híbrido</option></select></div>
            <div class="field"><label for="event-instructor">Palestrante ou instrutor (opcional)</label><input id="event-instructor" name="instructorName" placeholder="Nome completo"></div>
          </div>
          <div class="divider"></div>
          <h3>Instituição promotora / realizadora</h3>
          <div class="settings-grid">
            <div class="field"><label for="event-organizer">Nome da instituição</label><input id="event-organizer" name="organizerName" value="${escapeHtml(state.settings.organizationName)}" required></div>
            <div class="field"><label for="event-organizer-logo">Logotipo da instituição (opcional)</label><input id="event-organizer-logo" name="organizerLogo" type="file" accept="image/png,image/jpeg,image/webp"></div>
          </div>
          <div class="logo-preview" id="organizer-logo-preview">${state.settings.logoData ? `<img src="${escapeHtml(state.settings.logoData)}" alt="Logo da instituição configurada">` : '<span class="logo-placeholder">Usará a logo definida na aba Personalização</span>'}</div>
          <div class="divider"></div>
          <h3>Emissão e assinaturas</h3>
          <div class="settings-grid">
            <div class="field"><label for="event-issue-location">Local de emissão</label><input id="event-issue-location" name="issueLocation" placeholder="Ex.: São Paulo, SP"></div>
            <div class="field"><label for="event-issue-date">Data de emissão</label><input id="event-issue-date" name="issueDate" type="date" value="${new Date().toISOString().slice(0, 10)}"></div>
          </div>
          <div class="settings-grid">
            <div class="field"><label for="event-signer-one">Responsável 1</label><input id="event-signer-one" name="signatory1Name" placeholder="Nome completo"></div>
            <div class="field"><label for="event-signer-one-role">Cargo do responsável 1</label><input id="event-signer-one-role" name="signatory1Role" placeholder="Ex.: Coordenadora acadêmica"></div>
          </div>
          <div class="settings-grid">
            <div class="field"><label for="event-signer-two">Responsável 2 (opcional)</label><input id="event-signer-two" name="signatory2Name" placeholder="Nome completo"></div>
            <div class="field"><label for="event-signer-two-role">Cargo do responsável 2</label><input id="event-signer-two-role" name="signatory2Role" placeholder="Ex.: Diretor"></div>
          </div>
          <div class="field"><label for="event-program">Conteúdo programático / ementa / eixos temáticos</label><textarea id="event-program" name="programContent" placeholder="Descreva o conteúdo que será impresso no verso do certificado."></textarea></div>
          <div class="field"><label for="certificate-mode">Formato do certificado</label><select id="certificate-mode" name="certificateMode"><option value="single">Frente única</option><option value="duplex">Frente e verso</option></select><p class="field-hint">O verso será gerado automaticamente quando houver conteúdo programático.</p></div>
          <div class="field"><label for="certificate-art">Arte do certificado (opcional)</label><input id="certificate-art" name="art" type="file" accept="image/png,image/jpeg,image/webp"><p class="field-hint">Use uma imagem de fundo; o nome e os dados serão preenchidos por cima. Sem imagem, será usada a arte de exemplo.</p></div>
          <div id="art-preview" class="upload-preview"><div class="template-thumb">${templateThumb()}</div><span class="muted small">Arte demonstrativa</span></div>
          <button class="btn btn-primary" type="submit">Criar evento</button>
        </form>
      </section>
      <section class="panel">
        <div class="panel-heading"><div><h2>Eventos cadastrados</h2><p class="muted small">${state.events.length} evento(s) disponível(is).</p></div></div>
        ${events ? `<div class="event-list">${events}</div>` : `<div class="empty-state"><strong>Nenhum evento ainda</strong>Crie seu primeiro evento usando o formulário.</div>`}
      </section>
    </div>`;
}

function renderAdminUsers() {
  const rows = state.users.map((user) => `
    <tr><td><strong>${escapeHtml(user.name)}</strong></td><td>${formatCpf(user.cpf)}</td><td><span class="badge">${user.role === "admin" ? "Admin" : "Participante"}</span></td><td>${user.mustChangePassword ? '<span class="badge pending">Troca de senha pendente</span>' : '<span class="badge done">Ativo</span>'}</td><td><button class="btn btn-secondary btn-small" type="button" data-reset-password="${escapeHtml(user.id)}">Redefinir senha</button></td></tr>`).join("");
  return `
    <div class="admin-grid">
      <section class="panel">
        <div class="panel-heading"><div><h2>Cadastrar usuário</h2><p class="muted small">A senha inicial é 1234 e deve ser alterada no primeiro acesso.</p></div></div>
        <form id="user-form" class="form-stack">
          <div class="field"><label for="user-name">Nome completo</label><input id="user-name" name="name" required minlength="3"></div>
          <div class="field"><label for="user-cpf">CPF</label><input id="user-cpf" name="cpf" inputmode="numeric" placeholder="000.000.000-00" required></div>
          <div class="field"><label for="user-role">Perfil</label><select id="user-role" name="role"><option value="user">User (participante)</option><option value="admin">Admin</option></select></div>
          <button class="btn btn-primary" type="submit">Cadastrar usuário</button>
        </form>
      </section>
      <section class="panel">
        <div class="panel-heading"><div><h2>Usuários</h2><p class="muted small">${state.users.length} conta(s) cadastrada(s).</p></div></div>
        <div class="table-wrap"><table><thead><tr><th>Nome</th><th>CPF</th><th>Perfil</th><th>Acesso</th><th>Ação</th></tr></thead><tbody>${rows}</tbody></table></div>
      </section>
    </div>`;
}

function renderAdminRegistrations() {
  const rows = state.registrations.map((registration) => {
    const user = state.users.find((item) => item.cpf === registration.cpf);
    const event = state.events.find((item) => item.id === registration.eventId);
    const issued = getIssued(registration.eventId, registration.cpf);
    if (!event) return "";
    const documentLabel = registration.documentType === "RG"
      ? `RG ${registration.documentNumber}`
      : formatCpf(registration.documentNumber || registration.cpf);
    return `<tr><td><strong>${escapeHtml(registration.fullName || user?.name || registration.name || "Participante")}</strong><br><span class="muted">${escapeHtml(documentLabel)}</span></td><td>${escapeHtml(event.title)}<br><span class="muted">${escapeHtml(registration.participationType || "Participante")}</span></td><td>${issued ? '<span class="badge done">Emitido</span>' : '<span class="badge pending">Não emitido</span>'}</td><td>${issued ? formatDate(issued.issuedAt) : "—"}</td></tr>`;
  }).join("");
  return `<section class="panel">
    <div class="panel-heading"><div><h2>Inscrições e emissões</h2><p class="muted small">A emissão de cada participante por evento é única.</p></div></div>
    ${rows ? `<div class="table-wrap"><table><thead><tr><th>Participante / documento</th><th>Evento / participação</th><th>Status</th><th>Emissão</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<div class="empty-state"><strong>Nenhuma inscrição</strong>As inscrições realizadas aparecerão aqui.</div>`}
  </section>`;
}

function renderAdminSettings() {
  const settings = state.settings;
  const hasLogo = typeof settings.logoData === "string" && /^data:image\/(?:png|jpeg|webp);base64,/i.test(settings.logoData);
  const logoPreview = hasLogo
    ? `<img src="${escapeHtml(settings.logoData)}" alt="Logo atual da entidade">`
    : `<span class="logo-placeholder">Prévia da logo</span>`;
  return `
    <section class="panel">
      <div class="panel-heading"><div><h2>Identidade da entidade</h2><p class="muted small">Personalize a marca exibida na plataforma e nos certificados.</p></div></div>
      <form id="settings-form" class="form-stack">
        <div class="settings-grid">
          <div class="field"><label for="setting-organization">Nome da entidade</label><input id="setting-organization" name="organizationName" maxlength="100" value="${escapeHtml(settings.organizationName)}" required></div>
          <div class="field"><label for="setting-tagline">Frase de apresentação</label><input id="setting-tagline" name="tagline" maxlength="150" value="${escapeHtml(settings.tagline)}" placeholder="Uma frase curta para a tela inicial"></div>
        </div>
        <div class="field">
          <label for="setting-logo">Logo da entidade</label>
          <input id="setting-logo" name="logo" type="file" accept="image/png,image/jpeg,image/webp">
          <p class="field-hint">PNG, JPG ou WebP. A imagem será ajustada para uso no cabeçalho e no certificado.</p>
          <div class="logo-preview" id="logo-preview">${logoPreview}</div>
          <button class="btn btn-secondary btn-small" id="remove-logo" type="button" ${settings.logoData ? "" : "disabled"}>Remover logo</button>
        </div>
        <div class="settings-grid">
          <div class="field"><label for="setting-primary-color">Cor principal</label><div class="color-field"><input id="setting-primary-color" name="primaryColor" type="color" value="${escapeHtml(validHexColor(settings.primaryColor, defaultSettings().primaryColor))}"><span>Barra superior, botões e destaques</span></div></div>
          <div class="field"><label for="setting-accent-color">Cor de destaque</label><div class="color-field"><input id="setting-accent-color" name="accentColor" type="color" value="${escapeHtml(validHexColor(settings.accentColor, defaultSettings().accentColor))}"><span>Molduras e detalhes do certificado</span></div></div>
        </div>
        <div class="divider"></div>
        <h3>Textos do certificado</h3>
        <div class="settings-grid">
          <div class="field"><label for="setting-issuer">Identificação do responsável</label><input id="setting-issuer" name="certificateIssuer" maxlength="100" value="${escapeHtml(settings.certificateIssuer)}" placeholder="Ex.: Diretoria acadêmica"></div>
          <div class="field"><label for="setting-footer">Texto do rodapé</label><input id="setting-footer" name="certificateFooter" maxlength="150" value="${escapeHtml(settings.certificateFooter)}" placeholder="Ex.: Certificado emitido digitalmente"></div>
        </div>
        <button class="btn btn-primary" type="submit">Salvar personalização</button>
      </form>
    </section>`;
}

function wireAdminTab() {
  const settingsForm = app.querySelector("#settings-form");
  if (settingsForm) {
    let logoData = state.settings.logoData;
    const logoInput = settingsForm.querySelector("#setting-logo");
    const logoPreview = settingsForm.querySelector("#logo-preview");
    const removeLogoButton = settingsForm.querySelector("#remove-logo");

    logoInput.addEventListener("change", async () => {
      const file = logoInput.files[0];
      if (!file) return;
      if (!file.type.startsWith("image/")) {
        logoInput.value = "";
        alert("Selecione um arquivo de imagem.");
        return;
      }
      try {
        logoData = await resizeLogo(file);
        logoPreview.innerHTML = `<img src="${escapeHtml(logoData)}" alt="Prévia da logo selecionada">`;
        removeLogoButton.disabled = false;
      } catch (error) {
        logoInput.value = "";
        alert(error.message);
      }
    });

    removeLogoButton.addEventListener("click", () => {
      logoData = "";
      logoInput.value = "";
      logoPreview.innerHTML = '<span class="logo-placeholder">Prévia da logo</span>';
      removeLogoButton.disabled = true;
    });

    settingsForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const form = new FormData(settingsForm);
      const organizationName = String(form.get("organizationName") || "").trim();
      const primaryColor = String(form.get("primaryColor"));
      const accentColor = String(form.get("accentColor"));
      if (!organizationName || !validHexColor(primaryColor, "") || !validHexColor(accentColor, "")) {
        alert("Informe o nome da entidade e selecione cores válidas.");
        return;
      }
      const previousSettings = state.settings;
      state.settings = {
        ...previousSettings,
        organizationName,
        tagline: String(form.get("tagline") || "").trim(),
        logoData,
        primaryColor,
        accentColor,
        certificateIssuer: String(form.get("certificateIssuer") || "").trim(),
        certificateFooter: String(form.get("certificateFooter") || "").trim()
      };
      try {
        saveState();
        applyBranding();
        renderAdminTab();
        app.querySelector("#admin-content").insertAdjacentHTML("afterbegin", notice("Personalização salva.", "success"));
      } catch (error) {
        state.settings = previousSettings;
        alert(error.message);
      }
    });
  }

  app.querySelectorAll("[data-reset-password]").forEach((button) => button.addEventListener("click", () => resetUserPassword(button.dataset.resetPassword)));
  app.querySelectorAll("[data-copy-event]").forEach((button) => button.addEventListener("click", async () => {
    const url = getEventUrl(button.dataset.copyEvent);
    try {
      await navigator.clipboard.writeText(url);
      button.textContent = "Link copiado";
    } catch (error) {
      window.prompt("Não foi possível copiar automaticamente. Copie o link do evento:", url);
    }
  }));
  const eventForm = app.querySelector("#event-form");
  if (eventForm) {
    const artInput = eventForm.querySelector("#certificate-art");
    const bannerInput = eventForm.querySelector("#event-banner");
    const organizerLogoInput = eventForm.querySelector("#event-organizer-logo");
    let artData = "";
    let bannerData = "";
    let organizerLogoData = "";
    artInput.addEventListener("change", async () => {
      const file = artInput.files[0];
      if (!file) return;
      if (!file.type.startsWith("image/")) {
        artInput.value = "";
        alert("Selecione um arquivo de imagem.");
        return;
      }
      try {
        artData = await resizeImage(file);
        eventForm.querySelector("#art-preview").innerHTML = `<img src="${artData}" alt="Prévia da arte selecionada"><span class="muted small">${escapeHtml(file.name)}</span>`;
      } catch (error) {
        artInput.value = "";
        artData = "";
        alert(error.message);
      }
    });
    bannerInput.addEventListener("change", async () => {
      const file = bannerInput.files[0];
      if (!file) return;
      if (!file.type.startsWith("image/")) {
        bannerInput.value = "";
        alert("Selecione uma imagem para o banner do evento.");
        return;
      }
      if (file.size > 8 * 1024 * 1024) {
        bannerInput.value = "";
        alert("O banner deve ter no máximo 8 MB.");
        return;
      }
      try {
        bannerData = await resizeImage(file, 1800, 750);
        eventForm.querySelector("#banner-preview").innerHTML =
          `<img src="${escapeHtml(bannerData)}" alt="Prévia do banner do evento"><span>${escapeHtml(file.name)}</span>`;
      } catch (error) {
        bannerInput.value = "";
        bannerData = "";
        alert(error.message);
      }
    });
    organizerLogoInput.addEventListener("change", async () => {
      const file = organizerLogoInput.files[0];
      if (!file) return;
      if (!file.type.startsWith("image/")) {
        organizerLogoInput.value = "";
        alert("Selecione uma imagem para o logotipo da instituição.");
        return;
      }
      try {
        organizerLogoData = await resizeLogo(file);
        eventForm.querySelector("#organizer-logo-preview").innerHTML =
          `<img src="${escapeHtml(organizerLogoData)}" alt="Prévia do logotipo da instituição">`;
      } catch (error) {
        organizerLogoInput.value = "";
        organizerLogoData = "";
        alert(error.message);
      }
    });
    eventForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const form = new FormData(eventForm);
      const title = String(form.get("title") || "").trim();
      if (!title) return;
      const date = String(form.get("date") || "");
      const dateEnd = String(form.get("dateEnd") || "");
      const hoursValue = String(form.get("workloadHours") || "");
      const workloadHours = hoursValue ? Number(hoursValue) : "";
      if (date && dateEnd && dateEnd < date) {
        alert("A data final do evento não pode ser anterior à data inicial.");
        return;
      }
      if (hoursValue && (!Number.isFinite(workloadHours) || workloadHours <= 0)) {
        alert("Informe uma carga horária maior que zero.");
        return;
      }
      const modality = String(form.get("modality"));
      if (!["Presencial", "Online", "Híbrido"].includes(modality)) {
        alert("Selecione uma modalidade válida.");
        return;
      }
      const newEvent = {
        id: uid(),
        title,
        description: String(form.get("description") || "").trim(),
        date,
        dateEnd,
        location: String(form.get("location") || "").trim(),
        instructorName: String(form.get("instructorName") || "").trim(),
        organizerName: String(form.get("organizerName") || "").trim() || state.settings.organizationName,
        organizerLogoData,
        workloadHours,
        modality,
        issueLocation: String(form.get("issueLocation") || "").trim(),
        issueDate: String(form.get("issueDate") || ""),
        signatory1Name: String(form.get("signatory1Name") || "").trim(),
        signatory1Role: String(form.get("signatory1Role") || "").trim(),
        signatory2Name: String(form.get("signatory2Name") || "").trim(),
        signatory2Role: String(form.get("signatory2Role") || "").trim(),
        programContent: String(form.get("programContent") || "").trim(),
        certificateMode: String(form.get("certificateMode")) === "duplex" ? "duplex" : "single",
        bannerData,
        artData
      };
      state.events.unshift(newEvent);
      try {
        saveState();
        renderAdminTab();
      } catch (error) {
        state.events = state.events.filter((item) => item.id !== newEvent.id);
        alert(error.message);
      }
    });
  }
  const userForm = app.querySelector("#user-form");
  if (userForm) {
    const cpfInput = userForm.querySelector("#user-cpf");
    cpfInput.addEventListener("input", () => { cpfInput.value = formatCpf(cpfInput.value); });
    userForm.addEventListener("submit", createUser);
  }
}

async function resetUserPassword(userId) {
  const user = state.users.find((item) => item.id === userId);
  if (!user) {
    alert("Usuário não encontrado.");
    return;
  }
  if (!window.confirm(`Redefinir a senha de ${user.name} para 1234? A pessoa deverá criar uma nova senha no próximo acesso.`)) return;
  const previousPasswordHash = user.passwordHash;
  const previouslyRequiredChange = user.mustChangePassword;
  user.passwordHash = await hashPassword(DEFAULT_PASSWORD);
  user.mustChangePassword = true;
  try {
    saveState();
    renderAdminTab();
    alert("Senha redefinida. A senha temporária é 1234 e deverá ser alterada no próximo acesso.");
  } catch (error) {
    user.passwordHash = previousPasswordHash;
    user.mustChangePassword = previouslyRequiredChange;
    alert(error.message);
  }
}

function resizeImage(file, maxWidth = 1800, maxHeight = 1200) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Não foi possível ler a imagem selecionada."));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("O arquivo selecionado não é uma imagem válida."));
      image.onload = () => {
        const scale = Math.min(1, maxWidth / image.width, maxHeight / image.height);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(image.width * scale);
        canvas.height = Math.round(image.height * scale);
        const context = canvas.getContext("2d");
        if (!context) {
          reject(new Error("Não foi possível processar a imagem neste navegador."));
          return;
        }
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function resizeLogo(file) {
  if (file.size > 5 * 1024 * 1024) return Promise.reject(new Error("A logo deve ter no máximo 5 MB."));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Não foi possível ler a logo selecionada."));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("O arquivo selecionado não é uma imagem válida."));
      image.onload = () => {
        const scale = Math.min(1, 900 / image.width, 400 / image.height);
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const context = canvas.getContext("2d");
        if (!context) {
          reject(new Error("Não foi possível processar a logo neste navegador."));
          return;
        }
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/png"));
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

async function createUser(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const name = String(form.get("name") || "").trim();
  const cpf = normalizeCpf(form.get("cpf"));
  const role = String(form.get("role"));
  if (!name || !isValidCpf(cpf)) {
    alert("Informe um nome completo e um CPF válido.");
    return;
  }
  if (role !== "user" && role !== "admin") {
    alert("Perfil inválido. Use User ou Admin.");
    return;
  }
  if (state.users.some((user) => user.cpf === cpf)) {
    alert("Já existe um usuário cadastrado com este CPF.");
    return;
  }
  const newUser = {
    id: uid(), name, cpf, role, passwordHash: await hashPassword(DEFAULT_PASSWORD), mustChangePassword: true
  };
  state.users.push(newUser);
  try {
    saveState();
    renderAdminTab();
  } catch (error) {
    state.users = state.users.filter((user) => user.id !== newUser.id);
    alert(error.message);
  }
}

function renderParticipant(message = "", messageKind = "success") {
  setSessionActions();
  const sharedEventId = getSharedEventId();
  const sharedEvent = getSharedEvent();
  const events = state.events.filter((event) =>
    (!sharedEventId || !sharedEvent || event.id === sharedEvent.id) &&
    event.title.toLocaleLowerCase("pt-BR").includes(eventSearch.toLocaleLowerCase("pt-BR")));
  const cards = events.map((event) => {
    const registration = getRegistration(event.id, currentUser.cpf);
    const issued = getIssued(event.id, currentUser.cpf);
    let action;
    if (!registration) {
      action = registeringEventId === event.id ? renderRegistrationForm(event) :
        `<button class="btn btn-primary" type="button" data-register="${escapeHtml(event.id)}">Inscrever-se</button>`;
    } else if (issued) {
      action = `<span class="badge done">Certificado já emitido · ${formatDate(issued.issuedAt)}</span>`;
    } else {
      action = `<button class="btn btn-primary" type="button" data-issue="${event.id}">Emitir certificado</button>`;
    }
    return `
      <article class="event-card">
        ${eventBanner(event)}
        <div class="event-art">${eventArt(event)}</div>
        <div class="event-card-content">
          <span class="badge">${eventHasBack(event) ? "Frente e verso" : "Frente única"}</span>
          <h3>${escapeHtml(event.title)}</h3>
          <p class="muted small">${escapeHtml(event.description || "Evento disponível para inscrição.")}</p>
          <div class="event-meta"><span>${formatEventPeriod(event)}</span><span>${escapeHtml(event.location || "Local a definir")}</span><span>${escapeHtml(event.modality || "Presencial")}</span></div>
          <div class="event-actions">${action}${issued ? `<button class="btn btn-secondary" type="button" data-view-certificate="${event.id}">Visualizar certificado</button>` : ""}</div>
        </div>
      </article>`;
  }).join("");
  app.innerHTML = `
    <div class="page-heading">
      <div><p class="eyebrow">${sharedEvent ? "Evento selecionado" : "Área do participante"}</p><h1>Olá, ${escapeHtml(currentUser.name.split(" ")[0])}.</h1><p class="muted">${sharedEvent ? `Inscreva-se em ${escapeHtml(sharedEvent.title)} e acompanhe seu certificado.` : "Encontre seu evento e acesse o certificado de participação."}</p></div>
    </div>
    ${sharedEventId && !sharedEvent ? notice("Este link aponta para um evento que não está cadastrado neste navegador. Na versão demonstrativa, os eventos ficam salvos localmente e não são compartilhados entre dispositivos.", "error") : ""}
    ${message ? notice(message, messageKind) : ""}
    <section class="panel">
      <div class="panel-heading"><div><h2>Eventos disponíveis</h2><p class="muted small">Inscreva-se para participar e emitir seu certificado.</p></div></div>
      <div class="search-row"><div class="field"><label class="hidden" for="event-search">Buscar evento</label><input id="event-search" type="search" value="${escapeHtml(eventSearch)}" placeholder="Buscar evento pelo nome"></div></div>
      ${cards ? `<div class="event-list">${cards}</div>` : `<div class="empty-state"><strong>Nenhum evento encontrado</strong>${state.events.length ? "Tente buscar por outro nome." : "Ainda não há eventos cadastrados."}</div>`}
    </section>
    <div id="certificate-slot"></div>`;
  app.querySelector("#event-search").addEventListener("input", (event) => {
    eventSearch = event.target.value;
    const selectionStart = event.target.selectionStart;
    renderParticipant();
    const input = app.querySelector("#event-search");
    input.focus();
    input.setSelectionRange(selectionStart, selectionStart);
  });
  app.querySelectorAll("[data-register]").forEach((button) => button.addEventListener("click", () => {
    registeringEventId = button.dataset.register;
    renderParticipant();
  }));
  app.querySelectorAll("[data-registration-form]").forEach((form) => {
    const documentType = form.querySelector('[name="documentType"]');
    const documentNumber = form.querySelector('[name="documentNumber"]');
    documentType.addEventListener("change", () => {
      documentNumber.value = documentType.value === "CPF" ? formatCpf(currentUser.cpf) : "";
      documentNumber.placeholder = documentType.value === "CPF" ? "000.000.000-00" : "Digite o número do RG";
      documentNumber.inputMode = documentType.value === "CPF" ? "numeric" : "text";
    });
    documentNumber.addEventListener("input", () => {
      if (documentType.value === "CPF") documentNumber.value = formatCpf(documentNumber.value);
    });
    form.addEventListener("submit", registerForEvent);
    form.querySelector("[data-cancel-registration]").addEventListener("click", () => {
      registeringEventId = "";
      renderParticipant();
    });
  });
  app.querySelectorAll("[data-issue]").forEach((button) => button.addEventListener("click", () => issueCertificate(button.dataset.issue)));
  app.querySelectorAll("[data-view-certificate]").forEach((button) => button.addEventListener("click", () => showCertificate(button.dataset.viewCertificate)));
}

function renderRegistrationForm(event) {
  const eventId = escapeHtml(event.id);
  return `
    <form class="registration-form" data-registration-form data-event-id="${eventId}">
      <h4>Dados para o certificado</h4>
      <div class="settings-grid">
        <div class="field"><label for="registration-name-${eventId}">Nome completo</label><input id="registration-name-${eventId}" name="fullName" value="${escapeHtml(currentUser.name)}" required minlength="3"></div>
        <div class="field"><label for="registration-role-${eventId}">Tipo de participação</label><select id="registration-role-${eventId}" name="participationType" required><option>Participante</option><option>Ouvinte</option><option>Palestrante</option><option>Monitor</option><option>Organizador</option></select></div>
      </div>
      <div class="settings-grid">
        <div class="field"><label for="registration-document-type-${eventId}">Documento no certificado</label><select id="registration-document-type-${eventId}" name="documentType"><option value="CPF">CPF</option><option value="RG">RG</option></select></div>
        <div class="field"><label for="registration-document-number-${eventId}">Número do documento</label><input id="registration-document-number-${eventId}" name="documentNumber" value="${formatCpf(currentUser.cpf)}" inputmode="numeric" placeholder="000.000.000-00" required></div>
      </div>
      <div class="event-actions"><button class="btn btn-primary" type="submit">Confirmar inscrição</button><button class="btn btn-secondary" type="button" data-cancel-registration>Cancelar</button></div>
    </form>`;
}

function registerForEvent(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const eventId = form.dataset.eventId;
  const eventDetails = state.events.find((item) => item.id === eventId);
  if (!eventDetails || getRegistration(eventId, currentUser.cpf)) {
    registeringEventId = "";
    renderParticipant("Sua inscrição neste evento já está registrada.", "error");
    return;
  }
  const values = new FormData(form);
  const fullName = String(values.get("fullName") || "").trim();
  const documentType = String(values.get("documentType"));
  const documentNumber = String(values.get("documentNumber") || "").trim();
  const participationType = String(values.get("participationType"));
  if (fullName.length < 3 || !["CPF", "RG"].includes(documentType) ||
      !["Participante", "Ouvinte", "Palestrante", "Monitor", "Organizador"].includes(participationType)) {
    renderParticipant("Confira o nome, documento e tipo de participação informados.", "error");
    return;
  }
  if (documentType === "CPF" && !isValidCpf(documentNumber)) {
    renderParticipant("Informe um CPF válido ou escolha RG como documento.", "error");
    return;
  }
  if (documentType === "RG" && !/^[a-zA-Z0-9.\-/ ]{5,20}$/.test(documentNumber)) {
    renderParticipant("Informe um RG válido com 5 a 20 caracteres.", "error");
    return;
  }
  const registration = {
    eventId, cpf: currentUser.cpf, name: currentUser.name,
    fullName, documentType, documentNumber, participationType,
    registeredAt: new Date().toISOString()
  };
  state.registrations.push(registration);
  try {
    saveState();
    registeringEventId = "";
    renderParticipant("Inscrição confirmada. Confira os dados do certificado antes de emitir.");
  } catch (error) {
    state.registrations = state.registrations.filter((item) => item !== registration);
    renderParticipant(error.message, "error");
  }
}

function issueCertificate(eventId) {
  const event = state.events.find((item) => item.id === eventId);
  if (!event || !getRegistration(eventId, currentUser.cpf)) {
    renderParticipant("Faça sua inscrição no evento antes de emitir o certificado.");
    return;
  }
  if (getIssued(eventId, currentUser.cpf)) {
    renderParticipant("Este certificado já foi emitido e não pode ser emitido novamente.");
    return;
  }
  state.issued.push({ id: uid(), eventId, cpf: currentUser.cpf, issuedAt: new Date().toISOString() });
  try {
    saveState();
    renderParticipant("Certificado emitido. Você pode imprimir ou salvar como PDF.");
    showCertificate(eventId);
    window.setTimeout(() => window.print(), 150);
  } catch (error) {
    state.issued = state.issued.filter((item) => !(item.eventId === eventId && item.cpf === currentUser.cpf));
    renderParticipant(error.message);
  }
}

function showCertificate(eventId) {
  const event = state.events.find((item) => item.id === eventId);
  const slot = app.querySelector("#certificate-slot");
  if (!event || !slot) return;
  const issuance = getIssued(eventId, currentUser.cpf);
  const background = event.artData ? `style="background-image:url('${event.artData}')"` : "";
  const registration = getRegistration(eventId, currentUser.cpf);
  const settings = state.settings;
  const organizationName = settings.organizationName || "Certifica";
  const eventLogo = event.organizerLogoData || settings.logoData;
  const certificateLogo = typeof eventLogo === "string" && /^data:image\/(?:png|jpeg|webp);base64,/i.test(eventLogo)
    ? `<img class="certificate-logo" src="${escapeHtml(eventLogo)}" alt="Logo de ${escapeHtml(event.organizerName || organizationName)}">`
    : `<span class="certificate-seal">${escapeHtml(organizationName.charAt(0).toUpperCase())}</span>`;
  const participantName = registration?.fullName || currentUser.name;
  const documentType = registration?.documentType || "CPF";
  const documentNumber = documentType === "RG"
    ? registration.documentNumber
    : formatCpf(registration?.documentNumber || currentUser.cpf);
  const participationType = registration?.participationType || "Participante";
  const period = formatEventPeriod(event);
  const issueDate = formatDate(event.issueDate || issuance?.issuedAt);
  const issueLocation = event.issueLocation || event.location || "Local a definir";
  const workload = event.workloadHours ? `${escapeHtml(event.workloadHours)} horas` : "";
  const programContent = String(event.programContent || "").trim();
  const hasBack = eventHasBack(event);
  const validationUrl = issuance ? getValidationUrl(issuance.id) : "";
  const authenticityCode = issuance ? getCertificateCode(issuance.id) : "Código indisponível";
  const signatories = [
    { name: event.signatory1Name, role: event.signatory1Role },
    { name: event.signatory2Name, role: event.signatory2Role }
  ].filter((signatory) => signatory.name || signatory.role);
  const signatureMarkup = signatories.length
    ? signatories.map((signatory) => `<div class="signature"><strong>${escapeHtml(signatory.name || "Responsável")}</strong><span>${escapeHtml(signatory.role || "")}</span></div>`).join("")
    : `<div class="signature"><strong>${escapeHtml(settings.certificateIssuer || "Organização do evento")}</strong><span>${escapeHtml(event.organizerName || organizationName)}</span></div>`;
  const eventDetails = [
    event.instructorName ? `com ${escapeHtml(event.instructorName)}` : "",
    event.organizerName || organizationName,
    period,
    workload,
    escapeHtml(event.modality || "Presencial"),
    event.location ? escapeHtml(event.location) : ""
  ].filter(Boolean);
  slot.innerHTML = `
    <section id="certificate-preview" class="certificate-preview ${hasBack ? "has-certificate-back" : ""}">
      <div class="panel-heading"><div><h2>Seu certificado</h2><p class="muted small">PDF em A4 paisagem · ${hasBack ? "2 páginas (frente e verso)" : "1 página"}.</p></div><button class="btn btn-secondary" type="button" data-print>Imprimir / salvar PDF</button></div>
      <div class="certificate-paper ${event.artData ? "has-art" : ""}" ${background}>
        <div class="certificate-content">
          ${certificateLogo}
          <p class="certificate-organization">${escapeHtml(event.organizerName || organizationName)}</p>
          <p class="certificate-kicker">Certificado de participação</p>
          <h2 class="certificate-title">CERTIFICADO</h2>
          <p class="certificate-copy">Certificamos que</p>
          <p class="certificate-name">${escapeHtml(participantName)}</p>
          <p class="certificate-description"><strong>${escapeHtml(documentType)} ${escapeHtml(documentNumber)}</strong> participou como <strong>${escapeHtml(participationType)}</strong> de <strong>${escapeHtml(event.title)}</strong>.</p>
          <p class="certificate-event-details">${eventDetails.join(" · ")}</p>
          ${event.description ? `<p class="certificate-description certificate-event-description">${escapeHtml(event.description)}</p>` : ""}
          <div class="certificate-signatures">${signatureMarkup}</div>
          <p class="certificate-issue">Local e data de emissão: ${escapeHtml(issueLocation)}, ${issueDate}.</p>
          <div class="certificate-authenticity"><strong>${escapeHtml(authenticityCode)}</strong><a href="${escapeHtml(validationUrl)}">${escapeHtml(validationUrl)}</a></div>
          <p class="certificate-footer">${escapeHtml(settings.certificateFooter || "Documento emitido digitalmente")}</p>
        </div>
      </div>
      ${hasBack ? `
        <div class="certificate-back">
          <div class="certificate-back-inner">
            ${certificateLogo}
            <p class="certificate-organization">${escapeHtml(event.organizerName || organizationName)}</p>
            <h3>Conteúdo programático / ementa</h3>
            <p class="program-content">${escapeHtml(programContent || event.description || "Participação registrada pela organização do evento.")}</p>
            <p class="certificate-code">${escapeHtml(authenticityCode)} · Valide em ${escapeHtml(validationUrl)}</p>
          </div>
        </div>` : ""}
    </section>`;
  slot.querySelector("[data-print]").addEventListener("click", () => window.print());
  slot.scrollIntoView({ behavior: "smooth", block: "start" });
}

initialize();
