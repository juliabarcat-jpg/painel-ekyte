// Painel de demandas — lê /api/tasks e monta indicadores, atrasos e kanban.
(() => {
  const TZ = 'America/Sao_Paulo';
  const ATUALIZAR_A_CADA = 60_000;
  const MESES_VISIVEIS = 3;

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const estado = { me: null, dados: null, mes: null, timer: null };
  const filtros = { busca: '', frente: '', prioridade: '', responsavel: '', projeto: '', canal: '', atrasadas: false };

  // ---------- datas ----------
  const fmtMes = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit' });
  const fmtDia = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
  const fmtHora = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const fmtCurta = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit' });
  const mesAtual = () => fmtMes.format(new Date());
  const diaSP = (iso) => (iso ? fmtDia.format(new Date(iso)) : null); // AAAA-MM-DD
  const nomeMes = (m) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const diasDesde = (iso) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400e3));

  function mesesAnteriores(n) {
    const [a, m] = mesAtual().split('-').map(Number);
    const out = [];
    for (let i = 0; i < n; i++) {
      const d = new Date(Date.UTC(a, m - 1 - i, 1));
      out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
    }
    return out;
  }

  // ---------- carga ----------
  async function api(url, opts) {
    const r = await fetch(url, { credentials: 'same-origin', ...opts });
    if (r.status === 401) { location.href = '/login'; throw new Error('401'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro || `Erro ${r.status}`);
    return j;
  }

  async function carregar() {
    $('status').textContent = 'Atualizando…';
    try {
      estado.dados = await api(`/api/tasks?mes=${encodeURIComponent(estado.mes)}`);
      $('avisos').innerHTML = estado.dados.demo
        ? '<div class="aviso">Modo demonstração: os dados abaixo são fictícios.</div>' : '';
      renderTudo();
    } catch (e) {
      if (e.message === '401') return;
      $('avisos').innerHTML = `<div class="erro-box"><b>Não foi possível carregar as demandas.</b><br>${esc(e.message)}</div>`;
      $('status').textContent = 'Falha ao atualizar';
      $('dot').className = 'dot';
    }
  }

  function agendar() {
    clearInterval(estado.timer);
    if (estado.mes === mesAtual()) estado.timer = setInterval(carregar, ATUALIZAR_A_CADA);
  }

  // ---------- cálculo ----------
  const tarefas = () => (estado.dados ? estado.dados.tarefas : []);
  const abertas = (lista) => lista.filter((t) => t.situacaoNum === 10 || t.situacaoNum === 20);
  const doMes = (iso) => iso && diaSP(iso).slice(0, 7) === estado.mes;
  const concluidasNoMes = (lista) => lista.filter((t) => t.situacaoNum === 30 && doMes(t.concluidaEm));
  const frenteDe = (t) => (estado.me && estado.me.variasFrentes ? t.frente : t.projeto) || 'Sem projeto';

  function aplicarFiltros(lista) {
    const q = filtros.busca.trim().toLowerCase();
    return lista.filter((t) =>
      (!filtros.frente || t.frente === filtros.frente) &&
      (!filtros.prioridade || t.prioridade === filtros.prioridade) &&
      (!filtros.responsavel || t.responsavel === filtros.responsavel) &&
      (!filtros.projeto || t.projeto === filtros.projeto) &&
      (!filtros.canal || t.canal === filtros.canal) &&
      (!filtros.atrasadas || t.atrasada) &&
      (!q || [t.titulo, t.projeto, t.tipo, t.responsavel, t.etapa].join(' ').toLowerCase().includes(q))
    );
  }

  // ---------- render ----------
  function renderTudo() {
    const d = estado.dados;
    const todas = tarefas();
    const ab = abertas(todas);
    const conc = concluidasNoMes(todas);
    const atr = ab.filter((t) => t.atrasada);

    $('dot').className = d.aoVivo ? 'dot vivo' : 'dot';
    $('status').textContent = `${d.aoVivo ? 'Ao vivo' : 'Congelado'} · ${nomeMes(d.mes)} · atualizado às ${fmtHora.format(new Date(d.atualizadoEm))}`;
    $('k-ativas').textContent = ab.length;
    $('k-exec').textContent = ab.filter((t) => t.coluna === 'Em andamento').length;
    $('k-atr').textContent = atr.length;
    $('kpi-atr').classList.toggle('alerta', atr.length > 0);
    $('k-conc').textContent = conc.length;
    const agu = aguardandoCliente(todas);
    $('k-agu').textContent = d.aoVivo ? agu.length : '–';
    $('kpi-agu').classList.toggle('ativo', d.aoVivo && agu.length > 0);

    renderMeses();
    renderSaude(todas);
    renderSemanas(todas);
    renderAguardando(agu, d.aoVivo);
    renderAtrasos(atr);
    renderOpcoesFiltro(todas);
    renderKanban();
  }

  function renderMeses() {
    $('meses').innerHTML = mesesAnteriores(MESES_VISIVEIS).map((m, i) => `
      <button class="mes ${m === estado.mes ? 'ativo' : ''}" data-mes="${m}" type="button">
        <div class="t">${esc(nomeMes(m).replace(/ de \d{4}$/, ''))}</div>
        <div class="s ${i === 0 ? 'vivo' : ''}">${i === 0 ? 'Ao vivo' : 'Congelado'}</div>
      </button>`).join('');
  }

  function renderSaude(todas) {
    $('saude-titulo').textContent = estado.me && estado.me.variasFrentes ? 'Saúde por frente' : 'Saúde por projeto';
    const grupos = {};
    for (const t of todas) (grupos[frenteDe(t)] ||= []).push(t);
    const nomes = Object.keys(grupos).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    if (!nomes.length) { $('saude').innerHTML = '<div class="vazio">Nenhuma demanda neste período.</div>'; return; }
    $('saude').innerHTML = nomes.map((n) => {
      const ab = abertas(grupos[n]);
      const atrasadas = ab.filter((t) => t.atrasada).length;
      const urgentes = ab.filter((t) => t.prioridade === 'Urgente').length;
      const cor = atrasadas ? 'vermelho' : urgentes ? 'amarelo' : 'verde';
      return `<div class="cartao">
        <div class="saude-topo"><span class="farol ${cor}" title="${cor}"></span><span class="saude-nome">${esc(n)}</span></div>
        <div class="mini">
          <div><b>${ab.length}</b><small>Ativas</small></div>
          <div><b>${atrasadas}</b><small>Atrasadas</small></div>
          <div><b>${urgentes}</b><small>Urgentes</small></div>
        </div></div>`;
    }).join('');
  }

  function renderSemanas(todas) {
    const semanaDe = (iso) => Math.min(5, Math.ceil(Number(diaSP(iso).slice(8, 10)) / 7));
    const sem = {};
    for (let i = 1; i <= 5; i++) sem[i] = { abertas: 0, concluidas: 0 };
    for (const t of todas) {
      if (doMes(t.criadaEm)) sem[semanaDe(t.criadaEm)].abertas++;
      if (t.situacaoNum === 30 && doMes(t.concluidaEm)) sem[semanaDe(t.concluidaEm)].concluidas++;
    }
    const [a, m] = estado.mes.split('-').map(Number);
    const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
    $('semanas').innerHTML = Object.entries(sem).map(([i, s]) => {
      const ini = (i - 1) * 7 + 1;
      const fim = i === '5' ? ultimo : Math.min(i * 7, ultimo);
      if (ini > ultimo) return '';
      const pct = s.abertas ? Math.min(100, Math.round((s.concluidas / s.abertas) * 100)) : (s.concluidas ? 100 : 0);
      return `<div class="cartao semana">
        <div class="t">Semana ${String(i).padStart(2, '0')}</div>
        <div class="s">dias ${ini} a ${fim}</div>
        <div class="barra"><i style="width:${pct}%"></i></div>
        <div class="mini" style="grid-template-columns:1fr 1fr">
          <div><b>${s.abertas}</b><small>Abertas</small></div>
          <div><b>${s.concluidas}</b><small>Concluídas</small></div>
        </div></div>`;
    }).join('');
  }

  // Tarefas abertas na coluna "Em aprovação" (etapa de aprovação do cliente),
  // da que espera há mais tempo para a mais recente.
  function aguardandoCliente(todas) {
    return todas
      .filter((t) => t.situacaoNum === 10 && t.coluna === 'Em aprovação')
      .sort((a, b) => new Date(a.inicioEtapa || a.criadaEm) - new Date(b.inicioEtapa || b.criadaEm));
  }

  const devolutivaVencida = (t) => !!t.prazoEtapa && new Date(t.prazoEtapa).getTime() < Date.now();
  const diasAguardando = (t) => (t.inicioEtapa ? diasDesde(t.inicioEtapa) : null);
  const textoEspera = (n) => (n === null ? '' : n === 0 ? 'desde hoje' : n === 1 ? 'há 1 dia' : `há ${n} dias`);

  function renderAguardando(agu, aoVivo) {
    $('secao-aguardando').hidden = !aoVivo;
    if (!aoVivo) return;
    $('agu-sub').textContent = agu.length
      ? `${agu.length} demanda(s) dependem da sua devolutiva para seguir.`
      : 'Demandas que dependem da sua devolutiva para seguir.';
    if (!agu.length) { $('aguardando').innerHTML = '<div class="vazio">Nada aguardando sua aprovação no momento.</div>'; return; }
    $('aguardando').innerHTML = agu.map((t) => {
      const meta = [
        estado.me && estado.me.variasFrentes ? t.frente : t.projeto,
        t.tipo,
        t.prazoEtapa ? `devolutiva até ${fmtCurta.format(new Date(t.prazoEtapa))}` : '',
      ].filter(Boolean).map(esc).join(' · ');
      return `<div class="agu">
        <div><b>${esc(t.titulo)}</b>${devolutivaVencida(t) ? '<span class="tag vencida">Devolutiva vencida</span>' : ''}</div>
        <div class="espera">${esc(textoEspera(diasAguardando(t)))}</div>
        <div class="meta">${meta}</div>
      </div>`;
    }).join('');
  }

  function renderAtrasos(atr) {
    $('atr-sub').textContent = atr.length ? `${atr.length} demanda(s) com prazo vencido.` : '';
    if (!atr.length) { $('atrasos').innerHTML = '<div class="vazio">Nenhum atraso registrado no momento.</div>'; return; }
    const ord = [...atr].sort((a, b) => new Date(a.prazo) - new Date(b.prazo));
    const LIMITE = 8;
    const visiveis = estado.verTodosAtrasos ? ord : ord.slice(0, LIMITE);
    const mais = ord.length > LIMITE
      ? `<div class="vazio"><button class="btn" type="button" id="ver-atrasos">${estado.verTodosAtrasos ? 'Mostrar menos' : `Ver todos os ${ord.length}`}</button></div>`
      : '';
    $('atrasos').innerHTML = visiveis.map((t) => `
      <div class="atraso">
        <div><b>${esc(t.titulo)}</b></div>
        <div class="dias">${diasDesde(t.prazo)}d</div>
        <div class="meta">${esc(frenteDe(t))} · etapa: ${esc(t.etapa || '—')} · ${esc(t.responsavel || 'sem responsável')} · prazo ${fmtCurta.format(new Date(t.prazo))}</div>
      </div>`).join('') + mais;
    const botao = $('ver-atrasos');
    if (botao) botao.addEventListener('click', () => { estado.verTodosAtrasos = !estado.verTodosAtrasos; renderAtrasos(atr); });
  }

  function opcoes(sel, rotulo, valores, atual) {
    const unicos = [...new Set(valores.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    $(sel).innerHTML = `<option value="">${rotulo}</option>` +
      unicos.map((v) => `<option ${v === atual ? 'selected' : ''}>${esc(v)}</option>`).join('');
    $(sel).hidden = unicos.length < 2 && !atual;
  }

  function renderOpcoesFiltro(todas) {
    opcoes('f-frente', 'Todas as frentes', todas.map((t) => t.frente), filtros.frente);
    const prio = ['Urgente', 'Alta', 'Média', 'Baixa', 'Não priorizada'].filter((p) => todas.some((t) => t.prioridade === p));
    $('f-prioridade').innerHTML = '<option value="">Todas as prioridades</option>' +
      prio.map((p) => `<option ${p === filtros.prioridade ? 'selected' : ''}>${p}</option>`).join('');
    opcoes('f-responsavel', 'Todos os responsáveis', todas.map((t) => t.responsavel), filtros.responsavel);
    opcoes('f-projeto', 'Todos os projetos', todas.map((t) => t.projeto), filtros.projeto);
    opcoes('f-canal', 'Todos os canais', todas.map((t) => t.canal), filtros.canal);
  }

  function card(t) {
    const pClass = t.prioridade === 'Urgente' ? 'p-urgente' : t.prioridade === 'Alta' ? 'p-alta' : '';
    const ini = (t.responsavel || '?').trim().charAt(0).toUpperCase();
    const quando = t.situacaoNum === 30 && t.concluidaEm
      ? `Concluída em ${fmtCurta.format(new Date(t.concluidaEm))}`
      : t.prazo ? `Prazo ${fmtCurta.format(new Date(t.prazo))}` : `Aberta há ${diasDesde(t.criadaEm)} dias`;
    return `<article class="card ${t.atrasada ? 'atrasada' : ''}">
      <div class="tags">
        ${t.atrasada ? '<span class="tag atr">Atrasada</span>' : ''}
        <span class="tag ${pClass}">${esc(t.prioridade)}</span>
        ${estado.me && estado.me.variasFrentes && t.frente ? `<span class="tag">${esc(t.frente)}</span>` : ''}
        ${t.canal ? `<span class="tag">${esc(t.canal)}</span>` : ''}
      </div>
      <h3>${esc(t.titulo)}</h3>
      <div class="sub">${esc([t.tipo, t.projeto].filter(Boolean).join(' · '))}</div>
      ${t.situacaoNum !== 30 && t.etapa ? `<div class="sub">Etapa: ${esc(t.etapa)}</div>` : ''}
      ${t.descricao ? `<div class="desc">${esc(t.descricao)}</div>` : ''}
      <div class="rodape">
        <span class="avatar" aria-hidden="true">${esc(ini)}</span>
        <span>${esc(t.responsavel || 'Sem responsável')} · ${esc(quando)}</span>
        ${t.link ? `<a href="${esc(t.link)}" target="_blank" rel="noopener noreferrer">eKyte</a>` : ''}
      </div>
    </article>`;
  }

  function renderKanban() {
    const todas = tarefas();
    const visiveis = aplicarFiltros(todas);
    $('contagem').textContent = `${visiveis.length} de ${todas.length} demandas`;
    const urgentes = abertas(todas).filter((t) => t.prioridade === 'Urgente').length;
    $('urg-sub').textContent = urgentes ? `${urgentes} urgente(s) em aberto` : '';
    const ordem = (a, b) => (b.atrasada - a.atrasada) || (b.prioridadeNum - a.prioridadeNum) ||
      (new Date(a.prazo || 8.64e15) - new Date(b.prazo || 8.64e15));
    $('kanban').innerHTML = estado.dados.colunas.map((c) => {
      const lista = visiveis.filter((t) => t.coluna === c).sort(ordem);
      return `<div class="coluna">
        <div class="coluna-cab"><span>${esc(c)}</span><b>${lista.length}</b></div>
        ${lista.length ? lista.map(card).join('') : '<div class="vazio">Nada por aqui</div>'}
      </div>`;
    }).join('');
  }

  function resumoTexto() {
    const todas = tarefas();
    const ab = abertas(todas);
    const atr = ab.filter((t) => t.atrasada);
    const agu = estado.dados.aoVivo ? aguardandoCliente(todas) : [];
    const linhas = [
      `${estado.me.cliente} · Demandas · ${nomeMes(estado.mes)}`,
      `Ativas: ${ab.length} | Em execução: ${ab.filter((t) => t.coluna === 'Em andamento').length} | Atrasadas: ${atr.length} | Concluídas no mês: ${concluidasNoMes(todas).length}` +
        (estado.dados.aoVivo ? ` | Aguardando aprovação: ${agu.length}` : ''),
      '',
    ];
    if (agu.length) {
      linhas.push(`Aguardando sua aprovação (${agu.length}):`);
      for (const t of agu) {
        const partes = [t.titulo, estado.me.variasFrentes ? t.frente : t.projeto, textoEspera(diasAguardando(t))].filter(Boolean);
        linhas.push(`• ${partes.join(' — ')}${devolutivaVencida(t) ? ' [DEVOLUTIVA VENCIDA]' : ''}`);
      }
      linhas.push('');
    }
    for (const c of estado.dados.colunas.filter((c) => c !== 'Concluído' && !(agu.length && c === 'Em aprovação'))) {
      const l = ab.filter((t) => t.coluna === c);
      if (!l.length) continue;
      linhas.push(`${c} (${l.length}):`);
      for (const t of l) linhas.push(`• ${t.titulo}${t.responsavel ? ` — ${t.responsavel}` : ''}${t.atrasada ? ' [ATRASADA]' : ''}`);
      linhas.push('');
    }
    return linhas.join('\n').trim();
  }

  // ---------- eventos ----------
  function ligarEventos() {
    $('meses').addEventListener('click', (e) => {
      const b = e.target.closest('[data-mes]');
      if (!b || b.dataset.mes === estado.mes) return;
      estado.mes = b.dataset.mes;
      agendar();
      carregar();
    });
    $('atualizar').addEventListener('click', carregar);
    $('sair').addEventListener('click', async () => {
      await fetch('/api/logout', { method: 'POST' }).catch(() => {});
      location.href = '/login';
    });
    $('copiar').addEventListener('click', async () => {
      if (!estado.dados) return;
      try {
        await navigator.clipboard.writeText(resumoTexto());
        $('copiar').textContent = 'Copiado!';
      } catch { $('copiar').textContent = 'Não foi possível copiar'; }
      setTimeout(() => ($('copiar').textContent = 'Copiar resumo'), 1800);
    });
    const mapa = { 'f-frente': 'frente', 'f-prioridade': 'prioridade', 'f-responsavel': 'responsavel', 'f-projeto': 'projeto', 'f-canal': 'canal' };
    for (const [id, chave] of Object.entries(mapa)) {
      $(id).addEventListener('change', (e) => { filtros[chave] = e.target.value; renderKanban(); });
    }
    $('f-busca').addEventListener('input', (e) => { filtros.busca = e.target.value; renderKanban(); });
    $('f-atrasadas').addEventListener('change', (e) => { filtros.atrasadas = e.target.checked; renderKanban(); });
    $('limpar').addEventListener('click', () => {
      Object.assign(filtros, { busca: '', frente: '', prioridade: '', responsavel: '', projeto: '', canal: '', atrasadas: false });
      $('f-busca').value = '';
      $('f-atrasadas').checked = false;
      renderOpcoesFiltro(tarefas());
      renderKanban();
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && estado.mes === mesAtual()) carregar();
    });
  }

  // ---------- início ----------
  async function iniciar() {
    try {
      estado.me = await api('/api/me');
    } catch (e) {
      if (e.message !== '401') $('avisos').innerHTML = `<div class="erro-box">${esc(e.message)}</div>`;
      return;
    }
    const nome = estado.me.cliente;
    document.title = `${nome} · Gestão de Demandas`;
    $('marca').innerHTML = `<b>${esc(nome)}</b> · Gestão de demandas`;
    $('eyebrow').textContent = estado.me.agencia ? `${estado.me.agencia} · ${nome}` : nome;
    $('intro').textContent = `Acompanhamento diário das demandas de ${nome}: o que está em execução, o que é prioridade e o que precisa ser destravado.`;
    $('rodape').textContent = [estado.me.agencia, nome, estado.me.assinatura].filter(Boolean).join(' · ');
    estado.mes = mesAtual();
    ligarEventos();
    agendar();
    carregar();
  }

  iniciar();
})();
