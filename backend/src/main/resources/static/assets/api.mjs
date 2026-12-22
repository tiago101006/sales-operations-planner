export class ApiError extends Error {
  constructor(status, problem = {}) {
    const details = (problem.fieldErrors || []).map(e => `${e.field}: ${e.message}`).join(' · ');
    super([problem.detail || problem.title || `Pedido recusado (${status}).`, details].filter(Boolean).join(' '));
    this.status = status;
    this.problem = problem;
  }
}

export class Api {
  constructor(fetcher = (...args) => fetch(...args)) { this.fetcher = fetcher; this.onUnauthorized = () => {}; }
  pending = new Map();
  snapshot = null;
  generation = 0;
  session = 0;
  resetSession() {
    this.session++;
    this.invalidate();
  }
  invalidate() {
    this.pending.clear();
    this.snapshot = null;
    this.generation++;
  }
  async request(path, options = {}) {
    let response;
    try { response = await this.fetcher('/api/v1' + path, { credentials: 'same-origin', cache: 'no-store', ...options }); }
    catch { throw new Error(options.method && options.method !== 'GET'
      ? 'A ligação foi interrompida. O pedido pode ter sido guardado; consulta os dados antes de repetir.'
      : 'Não foi possível ligar à aplicação. Verifica a ligação e tenta atualizar.'); }
    if (!response.ok) {
      const problem = await response.json().catch(() => ({}));
      if (response.status === 401 || response.status === 403) this.invalidate();
      if (response.status === 401 && path !== '/auth/login') this.onUnauthorized();
      throw new ApiError(response.status, problem);
    }
    return response;
  }
  async get(path) {
    // Nunca partilhar tokens, dados de sessão ou respostas já concluídas.
    if (path.startsWith('/auth/')) return (await this.request(path)).json();
    const pending = this.pending.get(path);
    if (pending) return structuredClone(await pending);
    const task = this.request(path).then(response => response.json());
    this.pending.set(path, task);
    try { return await task; }
    finally { if (this.pending.get(path) === task) this.pending.delete(path); }
  }
  async send(path, body, method = 'POST') {
    this.invalidate();
    const csrf = await this.get('/auth/csrf');
    const multipart = typeof FormData !== 'undefined' && body instanceof FormData;
    const headers = { [csrf.headerName]: csrf.token };
    if (!multipart) headers['Content-Type'] = 'application/json';
    const response = await this.request(path, { method, headers, body: multipart ? body : JSON.stringify(body) })
      .finally(() => this.invalidate());
    return response.status === 204 ? null : response.json();
  }
  async all(path) {
    const version = this.generation;
    const session = this.session;
    const checkSession = () => {
      if (session !== this.session) throw new Error('A sessão mudou. Volta a carregar os dados.');
    };
    const published = /^\/planos\/\d+\/linhas$/.test(path);
    const parallel = published || /^\/execucoes-previsao\/\d+\/linhas$/.test(path);
    const read = page => this.get(`${path}${path.includes('?') ? '&' : '?'}size=200&page=${page}`);
    // Revalidar o acesso mesmo quando as restantes páginas do plano são imutáveis.
    const first = await read(0);
    checkSession();
    const pages = first.totalPages;
    const cached = this.snapshot;
    if (published && cached?.path === path && cached.until > Date.now() &&
        cached.pages === pages && cached.total === first.totalElements &&
        cached.first === JSON.stringify(first.items)) {
      return first.items.concat(structuredClone(cached.tail));
    }
    const items = [...first.items];
    const width = parallel ? 3 : 1;
    for (let page = 1; page < pages; page += width) {
      const batch = await Promise.all(Array.from({length:Math.min(width,pages-page)}, (_,i) => read(page+i)));
      checkSession();
      for (const result of batch) items.push(...result.items);
    }
    if (published && pages > 1 && items.length <= 30000 && version === this.generation) {
      this.snapshot = {path, pages, total:first.totalElements, until:Date.now()+60000,
        first:JSON.stringify(first.items), tail:structuredClone(items.slice(first.items.length))};
    }
    return items;
  }
  async download(id) {
    const response = await this.request(`/planos/${encodeURIComponent(id)}/exportacao.csv`);
    return this.saveFile(response, `plano-${id}.csv`);
  }
  async downloadPdf(report, id, options) {
    const resource = report === 'analise' ? 'avaliacoes' : report;
    const query = new URLSearchParams({ detalhe: options.detail, analise: report === 'analise' });
    if (options.product) {
      query.set('produtoId', options.product);
      query.set('inicio', options.start);
      query.set('fim', options.end);
    }
    const response = await this.request(`/${resource}/${encodeURIComponent(id)}/relatorio.pdf?${query}`);
    if (!response.headers.get('Content-Type')?.startsWith('application/pdf')) throw new Error('Não foi possível gerar o PDF.');
    const filename = response.headers.get('Content-Disposition')?.match(/filename="([\w-]+\.pdf)"/i)?.[1];
    return this.saveFile(response, filename || `NexoPlan-${report}-${id}.pdf`);
  }
  async saveFile(response, filename) {
    const url = URL.createObjectURL(await response.blob());
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = filename; document.body.append(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
