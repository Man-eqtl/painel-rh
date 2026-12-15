/* =====================================================================
   Painel de Gestão: Recursos Humanos — tela inicial, pessoas e acessos, feriados
   ===================================================================== */
'use strict';

/* ---------- função "rotina-acesso" no Supabase (cria login e acessos) ---------- */
async function chamarFuncaoAcesso(corpo) {
  const nomeFuncao = CONFIG.FUNCAO_ACESSO || 'rotina-acesso';
  const { data, error } = await sb.functions.invoke(nomeFuncao, { body: corpo });
  if (error) {
    const status = error.context?.status;
    let detalhe = '';
    try { const j = await error.context.clone().json(); detalhe = j?.erro || j?.message || j?.msg || JSON.stringify(j); }
    catch { try { detalhe = await error.context.text(); } catch { /* sem corpo */ } }
    console.error('rotina-acesso', error.name, status, detalhe, error);
    let msg;
    if (error.name === 'FunctionsFetchError') msg = `O navegador não conseguiu chamar a função "${nomeFuncao}" (não existe neste projeto com esse endereço, quebrou ao iniciar ou foi bloqueada pela rede/CORS). Veja o teste no guia.`;
    else if (status === 404) msg = `A função "${nomeFuncao}" não existe neste projeto do Supabase. Confira o endereço dela em Edge Functions e o FUNCAO_ACESSO em js/config.js.`;
    else if (status === 401) msg = `A função recusou o login (401): ${detalhe || 'confira o "Verify JWT"'}. Saia e entre de novo; se continuar, veja o guia.`;
    else if (status === 403) msg = detalhe || 'Só o administrador pode fazer isso.';
    else if (status >= 500) msg = `A função deu erro (${status}): ${detalhe || 'veja os Logs da função no Supabase'}.`;
    else msg = detalhe || error.message;
    throw new Error(msg);
  }
  if (data?.erro) throw new Error(data.erro);
  return data;
}
function mostrarAcesso(nome, email, r) {
  const site = location.origin + location.pathname;
  const titulo = `${NOME_PORTAL}: ${SUB_PORTAL}`;
  const texto = r.redefinida
    ? `Olá, ${nome}! Sua nova senha provisória do ${titulo}.\nSite: ${site}\nE-mail: ${email}\nSenha provisória: ${r.senha}\nNo próximo acesso o sistema pede para você criar a sua senha.`
    : r.criado
      ? `Olá, ${nome}! Seu acesso ao ${titulo} foi liberado.\nSite: ${site}\nE-mail: ${email}\nSenha provisória: ${r.senha}\nNo primeiro acesso o sistema pede para você criar a sua senha.`
      : `Olá, ${nome}! Seu acesso ao ${titulo} foi atualizado.\nSite: ${site}\nE-mail: ${email}\nA senha continua a mesma que você já usa.`;
  const m = abrirModal({
    titulo: r.redefinida ? 'Nova senha provisória' : r.criado ? 'Acesso liberado' : 'Acesso atualizado',
    corpo: `<p style="margin-top:0"><b>${esc(nome)}</b> · ${esc(email)}</p>
      ${r.criado ? `<div class="small muted">${r.redefinida ? 'A senha anterior deixou de valer.' : 'Login criado.'} A senha abaixo só aparece agora: copie e envie para a pessoa.</div><div class="senha-box">${esc(r.senha)}</div>`
        : `<div class="alerta info" style="margin:0 0 10px">${ic('info')}<div>A pessoa já tinha login: ela entra com a mesma senha de antes.</div></div>`}
      <div class="campo mt"><label>Mensagem pronta para enviar (WhatsApp / Teams)</label><textarea class="input" id="msg-acesso" rows="6" readonly>${esc(texto)}</textarea></div>`,
    rodape: `<button class="btn" data-fechar>Fechar</button><button class="btn btn-primario" id="copiar">${ic('check')} Copiar mensagem</button>`,
  });
  m.querySelector('#copiar').onclick = async () => {
    try { await navigator.clipboard.writeText(texto); } catch { m.querySelector('#msg-acesso').select(); document.execCommand('copy'); }
    toast('Mensagem copiada.', 'ok');
  };
}

/* ---------- Tela inicial ---------- */
function cartaoHTML({ href, externo, icone, titulo, desc, stat, statCls = '' }) {
  return `<a class="lb-cd" href="${esc(href)}" ${externo ? 'target="_blank" rel="noopener"' : ''}>
    <div class="lb-ic">${ic(icone)}</div><div class="lb-tt">${esc(titulo)}</div><div class="lb-ds">${esc(desc)}</div>
    ${stat ? `<span class="lb-st ${statCls}">${esc(stat)}</span>` : ''}
    <div class="lb-ar">${ic(externo ? 'externo' : 'seta_dir')}</div></a>`;
}
function secaoHTML({ cor, icone, titulo, sub, cartoes, id = '' }) {
  return `<section class="lb-sec" ${id ? `id="${id}"` : ''} style="--c:${cor.c};--s:${cor.s};--k:${cor.k}">
    <div class="lb-cab"><div class="lb-ic-g">${ic(icone)}</div><div><h2>${esc(titulo)}</h2><div class="lb-sub">${esc(sub)}</div></div></div>
    <div class="lb-grid">${cartoes.join('')}</div></section>`;
}
const COR_BH = { c: '#2F6F9F', s: '#E6EFF6', k: '#24577D' };
const COR_ROT = { c: '#C8962E', s: '#FBF3E2', k: '#8A6416' };
const COR_ADM = { c: '#2B3F55', s: '#E7EDF3', k: '#2B3F55' };
const COR_EXT = { c: '#5E7489', s: '#E7EDF3', k: '#44586C' };

Paginas.inicio = async (alvo) => {
  const h = hojeSP();
  const primeiro = (App.pessoa.nome || '').split(/\s+/)[0];
  let dataExt = new Date(h + 'T12:00:00Z').toLocaleDateString('pt-BR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  dataExt = dataExt.charAt(0).toUpperCase() + dataExt.slice(1);
  alvo.innerHTML = `<div class="lb">
    <div class="pagina-cab"><div><div class="muted" style="font-size:13px">${esc(dataExt)}</div><h1>Olá, ${esc(primeiro)}</h1><p>Escolha um sistema ou resolva o que está esperando por você.</p></div></div>
    <div class="lb-pend" id="lb-pend"></div>
    <div id="lb-secoes"></div></div>`;
  const secoes = [];

  // Acompanhamento de Rotina
  let rotHoje = null; let rotMes = null; let pedidos = 0; let bhInfo = null; let correcoes = 0; let pedidosFolga = 0;
  let minhas = null; let novidades = null; let cancelamentos = 0; let ctrlMes = null;
  if (temRotina()) {
    const cs = [];
    const eu = App.eu;
    if (eu.segue_rotina || veOutros()) cs.push({ href: '#/rotina', icone: 'rotina', titulo: eu.segue_rotina ? 'Minha rotina' : 'Rotina da equipe', desc: 'Registro das atividades do dia, com evidências', id: 'rot-hoje' });
    cs.push({ href: '#/dashboard', icone: 'dash', titulo: 'Dashboard', desc: veOutros() ? 'Aderência por pessoa, dia e atividade' : 'Sua aderência por dia e atividade', id: 'rot-mes' });
    cs.push({ href: '#/relatorios', icone: 'relatorio', titulo: 'Relatórios', desc: 'Geral, mês a mês, metas e o detalhado linha por linha' });
    cs.push({ href: '#/evidencias', icone: 'evid', titulo: 'Evidências', desc: 'Fotos e arquivos anexados (guardados por 45 dias)' });
    if (veOutros()) {
      cs.push({ href: '#/auditoria', icone: 'auditoria', titulo: 'Auditoria', desc: 'Confere as evidências, rejeita o que não estiver ok e decide as correções', id: 'rot-aud' });
      cs.push({ href: '#/ausencias', icone: 'ausencia', titulo: 'Ausências', desc: ehGestor() ? 'Folga, férias e atestado da equipe' : 'Folga, férias e atestado dos controllers da base' });
    }
    if (ehAdmin()) cs.push({ href: '#/admin', icone: 'admin', titulo: 'Configurar a Rotina', desc: 'Atividades e metas de líderes e controllers' });
    secoes.push({ chave: 'rot', cor: COR_ROT, icone: 'rotina', titulo: NOME_ROTINA, sub: 'Disciplina operacional e aderência à rotina', cs });
  }
  // Banco de Horas
  if (temBH()) {
    const cs = [];
    if (bhTemCadastro()) {
      cs.push({ href: '#/bh-minhas', icone: 'relogio', titulo: 'Minhas horas', desc: 'Seu saldo, suas folgas e os pedidos', id: 'bh-minhas' });
      cs.push({ href: '#/bh-minhas?pedir', icone: 'mais', titulo: 'Pedir folga', desc: 'Escolha o dia e mande para aprovação', id: 'bh-pedir' });
    }
    if (!bhColaborador()) {
      cs.push({ href: '#/bh', icone: 'dash', titulo: 'Painel do Banco de Horas', desc: 'Saldos, folgas por dia, escala e pontos de atenção', id: 'bh-painel' });
      cs.push({ href: '#/bh?confirmar', icone: 'check', titulo: 'Folgas a confirmar', desc: 'Folgas com data passada: realizada, parcial ou não aconteceu', id: 'bh-confirmar' });
    }
    if (bhDecide()) cs.push({ href: '#/bh-aprovacoes', icone: 'check', titulo: 'Aprovações', desc: 'Pedidos de folga dos colaboradores', id: 'bh-aprov' });
    if (App.bh.perfil === 'administrador') cs.push({ href: '#/bh-importar', icone: 'baixar', titulo: 'Importar ponto semanal', desc: 'Planilha do ponto (banco 1012): atualiza os saldos', id: 'bh-importar' });
    secoes.push({ chave: 'bh', cor: COR_BH, icone: 'relogio', titulo: 'Banco de Horas', sub: bhColaborador() ? 'Suas horas e pedidos de folga' : 'Saldos, folgas, aprovações e importação do ponto', cs });
  }
  // Administração do portal
  if (ehPortalAdmin()) {
    secoes.push({ chave: 'adm', cor: COR_ADM, icone: 'usuarios', titulo: 'Administração', sub: 'Pessoas, acessos e calendário · só administrador', cs: [
      { href: '#/pessoas', icone: 'usuarios', titulo: 'Pessoas e acessos', desc: 'Quem entra e o que vê em cada sistema' },
      { href: '#/pessoas?pedidos', icone: 'chave', titulo: 'Pedidos de acesso', desc: 'Aprovar e criar o login com senha provisória', id: 'adm-pedidos' },
      { href: '#/feriados', icone: 'cal', titulo: 'Feriados', desc: 'Nacionais e locais, para os dois sistemas' },
    ] });
  }
  // Outros sistemas (links em js/config.js)
  const links = Array.isArray(CONFIG.LINKS) ? CONFIG.LINKS.filter((l) => l && l.url) : [];
  if (links.length) secoes.push({ chave: 'ext', cor: COR_EXT, icone: 'externo', titulo: 'Outros sistemas', sub: 'Atalhos que abrem em outra aba', cs: links.map((l) => ({ href: l.url, externo: true, icone: 'externo', titulo: l.titulo, desc: l.descricao || '' })) });

  const desenhar = () => {
    alvo.querySelector('#lb-secoes').innerHTML = secoes.map((s) => secaoHTML({ ...s, cartoes: s.cs.map((c) => cartaoHTML(c)) })).join('');
    const pend = [];
    if (pedidos) pend.push(`<a class="lb-p quente" href="#/pessoas?pedidos"><b>${pedidos}</b><div><div class="t">Pedidos de acesso</div><div class="d">Administração · aguardando você</div></div></a>`);
    if (rotHoje && App.eu?.segue_rotina) pend.push(`<a class="lb-p ${rotHoje.feitas < rotHoje.total ? 'quente' : ''}" href="#/rotina"><b>${rotHoje.feitas}/${rotHoje.total}</b><div><div class="t">Sua rotina de hoje</div><div class="d">${rotHoje.feitas < rotHoje.total ? 'Fecha às 23:59' : 'Tudo registrado'}</div></div></a>`);
    if (correcoes) pend.push(`<a class="lb-p quente" href="#/auditoria?correcoes"><b>${correcoes}</b><div><div class="t">Correções de apontamento</div><div class="d">Esperando a sua decisão</div></div></a>`);
    if (rotMes && rotMes.aderencia != null && ehGestor()) pend.push(`<a class="lb-p" href="#/dashboard"><b style="color:${COR_FAIXA[faixa(rotMes.aderencia)]}">${pct(rotMes.aderencia)}</b><div><div class="t">Aderência da equipe</div><div class="d">${NOME_ROTINA} · ${MESES[Number(h.slice(5, 7)) - 1].toLowerCase()}</div></div></a>`);
    if (ctrlMes && ctrlMes.aderencia != null) pend.push(`<a class="lb-p" href="#/dashboard"><b style="color:${COR_FAIXA[faixa(ctrlMes.aderencia)]}">${pct(ctrlMes.aderencia)}</b><div><div class="t">${meusControllers().length > 1 ? 'Seus controllers' : 'Seu controller'}</div><div class="d">Aderência em ${MESES[Number(h.slice(5, 7)) - 1].toLowerCase()}</div></div></a>`);
    if (pedidosFolga) pend.push(`<a class="lb-p quente" href="#/bh-aprovacoes"><b>${pedidosFolga}</b><div><div class="t">Pedidos de folga</div><div class="d">Banco de Horas · aguardando aprovação</div></div></a>`);
    if (cancelamentos) pend.push(`<a class="lb-p" href="#/bh-aprovacoes?historico"><b>${cancelamentos}</b><div><div class="t">Folgas canceladas</div><div class="d">Pelos colaboradores · últimos 7 dias</div></div></a>`);
    if (bhInfo?.pendentes && !bhColaborador()) pend.push(`<a class="lb-p quente" href="#/bh?confirmar"><b>${bhInfo.pendentes}</b><div><div class="t">Folgas a confirmar</div><div class="d">Banco de Horas · data já passou</div></div></a>`);
    if (novidades?.total) pend.push(`<a class="lb-p ${novidades.recusadas ? 'quente' : ''}" href="#/bh-minhas"><b>${novidades.total}</b><div><div class="t">Seus pedidos de folga</div><div class="d">${[novidades.aprovadas && `${novidades.aprovadas} aprovado(s)`, novidades.recusadas && `${novidades.recusadas} recusado(s)`].filter(Boolean).join(' · ')} nos últimos 7 dias</div></div></a>`);
    alvo.querySelector('#lb-pend').innerHTML = pend.join('');
    alvo.querySelector('#lb-pend').classList.toggle('oculto', !pend.length);
  };
  // números dos cartões
  const stat = (chave, id, texto, cls = '') => { const c = secoes.find((s) => s.chave === chave)?.cs.find((x) => x.id === id); if (c) { c.stat = texto; c.statCls = cls; } };
  desenhar();

  const tarefas = [];
  if (temRotina()) {
    if (App.eu.segue_rotina) tarefas.push(previsto(h, h).then((rows) => {
      const meus = rows.filter((r) => r.usuario_id === App.eu.id);
      rotHoje = { total: meus.length, feitas: meus.filter((r) => r.registro_id).length };
      if (meus.length) stat('rot', 'rot-hoje', `Hoje: ${rotHoje.feitas} de ${rotHoje.total}`);
    }));
    if (veOutros()) tarefas.push(contarCorrecoes().then((n) => { correcoes = n; if (n) stat('rot', 'rot-aud', `${n} correção(ões) para decidir`, 'quente'); }));
    if (!ehGestor() && meusControllers().length) tarefas.push(previsto(inicioMes(h), h).then((rows) => {
      const R = resumo(rows.filter((r) => r.perfil === 'controller'));
      if (R.base) ctrlMes = R;
      const eu = resumo(rows.filter((r) => r.usuario_id === App.eu.id));
      if (eu.aderencia != null) stat('rot', 'rot-mes', `${pct(eu.aderencia)} no mês`, `f-${faixa(eu.aderencia)}`);
    }));
    else if (ehGestor()) tarefas.push(previsto(inicioMes(h), h).then((rows) => {
      rotMes = resumo(rows);
      if (!App.eu.segue_rotina) { const hj = rows.filter((r) => r.data === h); if (hj.length) stat('rot', 'rot-hoje', `Hoje: ${hj.filter((r) => r.registro_id).length} de ${hj.length}`); }
      if (rotMes.aderencia != null) stat('rot', 'rot-mes', `${pct(rotMes.aderencia)} no mês`, `f-${faixa(rotMes.aderencia)}`);
    }));
    else tarefas.push(previsto(inicioMes(h), h).then((rows) => {
      const R = resumo(rows.filter((r) => r.usuario_id === App.eu.id));
      if (R.aderencia != null) stat('rot', 'rot-mes', `${pct(R.aderencia)} no mês`, `f-${faixa(R.aderencia)}`);
    }));
  }
  if (ehPortalAdmin()) tarefas.push(sb.from('rotina_solicitacoes').select('id', { count: 'exact', head: true }).eq('status', 'pendente').then(({ count }) => {
    pedidos = count || 0;
    if (pedidos) stat('adm', 'adm-pedidos', `${pedidos} aguardando`, 'quente');
  }));
  if (bhDecide()) {
    tarefas.push(contarPedidosFolga().then((n) => { pedidosFolga = n; stat('bh', 'bh-aprov', n ? `${n} aguardando` : 'Nada pendente', n ? 'quente' : ''); }));
    const semana = new Date(Date.now() - 7 * 864e5).toISOString();
    tarefas.push(sb.from('folga').select('id', { count: 'exact', head: true }).not('cancelado_por', 'is', null).gte('cancelado_em', semana).then(({ count }) => { cancelamentos = count || 0; }));
  }
  if (bhTemCadastro()) {
    tarefas.push(sb.from('v_colaborador').select('saldo_atual,saldo_projetado').eq('id', App.bh.colaborador_id).maybeSingle().then(({ data }) => {
      if (data) stat('bh', 'bh-minhas', `Saldo: ${String(Number(data.saldo_atual).toFixed(1)).replace('.', ',')} h`, Number(data.saldo_atual) < 0 ? 'f-bad' : '');
    }));
    const semana = new Date(Date.now() - 7 * 864e5).toISOString();
    tarefas.push(sb.from('folga').select('status,decidido_em').eq('colaborador_id', App.bh.colaborador_id).eq('origem', 'pedido').gte('decidido_em', semana).then(({ data }) => {
      const l = data || [];
      novidades = { aprovadas: l.filter((f) => f.status !== 'recusada').length, recusadas: l.filter((f) => f.status === 'recusada').length };
      novidades.total = novidades.aprovadas + novidades.recusadas;
    }));
    tarefas.push(sb.from('folga').select('id', { count: 'exact', head: true }).eq('colaborador_id', App.bh.colaborador_id).eq('status', 'pendente').then(({ count }) => {
      if (count) stat('bh', 'bh-pedir', `${count} aguardando aprovação`);
    }));
  }
  if (temBH() && !bhColaborador()) tarefas.push(sb.from('v_colaborador').select('saldo_elevado,folgas_pendentes').eq('ativo', true).then(({ data }) => {
    if (!data) return;
    bhInfo = { pessoas: data.length, elevado: data.filter((x) => x.saldo_elevado).length, pendentes: data.reduce((s, x) => s + (x.folgas_pendentes || 0), 0) };
    stat('bh', 'bh-painel', `${bhInfo.pessoas} pessoas · ${bhInfo.elevado} com saldo elevado`);
    stat('bh', 'bh-confirmar', bhInfo.pendentes ? `${bhInfo.pendentes} aguardando` : 'Nada pendente', bhInfo.pendentes ? 'quente' : '');
  }));
  if (App.bh?.perfil === 'administrador') tarefas.push(sb.from('importacao').select('data_referencia').eq('status', 'confirmada').order('data_referencia', { ascending: false }).limit(1).then(({ data }) => {
    const d = data?.[0]?.data_referencia;
    if (d) stat('bh', 'bh-importar', `Saldo vigente: ${fmtData(d)}`, (Date.parse(hojeSP()) - Date.parse(d)) / 864e5 > 9 ? 'quente' : '');
  }));
  await Promise.allSettled(tarefas);
  desenhar();
};

/* ---------- Pessoas e acessos ---------- */
const stPes = { aba: 'pessoas', busca: '', filtro: '' };
const PERFIS_BH = [['', 'Sem acesso'], ['colaborador', 'Colaborador (só as próprias horas)'], ['consulta', 'Consulta'], ['executivo', 'Executivo'], ['gerente', 'Gerente'], ['administrador', 'Administrador']];
const PERFIS_ROT = [['', 'Sem acesso'], ['lider', 'Líder'], ['controller', 'Controller'], ['executivo', 'Executivo'], ['gerente', 'Gerente'], ['admin', 'Administrador']];
const BASE_REGIONAL = { Floriano: 'Floriano', 'Bom Jesus': 'Floriano', 'São Raimundo Nonato': 'Floriano', Picos: 'Picos', Oeiras: 'Picos', 'AT Sul': 'AT Sul' };
const FUNCAO_PERFIL = { 'Líder': 'lider', Controller: 'controller', Executivo: 'executivo', Gerente: 'gerente' };
// perfil sugerido no BH para quem pediu acesso
const bhSugerido = (funcao, matricula) => ({ Colaborador: 'colaborador', Executivo: 'executivo', Gerente: 'gerente' }[funcao] || (matricula ? 'colaborador' : 'consulta'));
const normNome = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const normMatr = (t) => String(t || '').replace(/\D/g, '').replace(/^0+/, '');
let COLABS = null; // cadastros do BH (para ligar o login)
async function carregarColaboradores() {
  if (COLABS) return COLABS;
  const { data, error } = await sb.rpc('portal_listar_colaboradores');
  COLABS = error ? [] : data;
  return COLABS;
}

async function carregarUnidades() {
  const { data, error } = await sb.from('unidade').select('id,nome,tipo,pai_id,ativa').order('id');
  if (error) throw error;
  const porId = new Map(data.map((u) => [u.id, u]));
  // nome com o caminho: "Regional Floriano › Bom Jesus"
  return data.filter((u) => u.ativa !== false).map((u) => {
    const pai = porId.get(u.pai_id);
    return { ...u, rotulo: pai && pai.tipo !== 'gerencia' ? `${pai.nome} › ${u.nome}` : u.nome };
  });
}

Paginas.pessoas = async (alvo) => {
  if (/pedidos/.test(location.hash)) stPes.aba = 'pedidos';
  const { count: pend } = await sb.from('rotina_solicitacoes').select('id', { count: 'exact', head: true }).eq('status', 'pendente');
  alvo.innerHTML = `
    <div class="pagina-cab"><div><h1>Pessoas e acessos</h1><p>Um cadastro só: o que cada pessoa pode ver no Banco de Horas e no ${NOME_ROTINA}</p></div>
      <button class="btn btn-primario" id="ps-novo">${ic('mais')} Nova pessoa</button></div>
    <div class="abas"><button data-aba="pessoas" class="${stPes.aba === 'pessoas' ? 'ativo' : ''}">${ic('usuarios')} Pessoas</button>
      <button data-aba="pedidos" class="${stPes.aba === 'pedidos' ? 'ativo' : ''}">${ic('chave')} Pedidos de acesso${pend ? ` <b class="nav-badge">${pend}</b>` : ''}</button></div>
    <div id="ps-corpo"></div>`;
  alvo.querySelectorAll('.abas button').forEach((b) => b.onclick = () => { stPes.aba = b.dataset.aba; history.replaceState(null, '', '#/pessoas'); Paginas.pessoas(alvo); });
  const corpo = alvo.querySelector('#ps-corpo');
  carregando(corpo);
  const [unidades] = await Promise.all([carregarUnidades(), carregarColaboradores()]);
  const recarregar = () => { atualizarBadgePedidos(); COLABS = null; return carregarColaboradores().then(() => Paginas.pessoas(alvo)); };
  alvo.querySelector('#ps-novo').onclick = () => modalPessoa(null, unidades, recarregar);
  if (stPes.aba === 'pedidos') return pesPedidos(corpo, unidades, recarregar);
  return pesLista(corpo, unidades, recarregar);
};

async function pesLista(corpo, unidades, recarregar) {
  const { data, error } = await sb.rpc('portal_listar_pessoas');
  if (error) throw error;
  const rotBH = (p) => p.bh_perfil && p.bh_ativo ? `${PERFIL_BH_ROT[p.bh_perfil]}${p.bh_perfil === 'colaborador' ? '' : p.bh_unidade ? ' · ' + p.bh_unidade : p.bh_perfil === 'administrador' || p.bh_perfil === 'gerente' ? ' · tudo' : ''}` : '';
  const rotRot = (p) => p.rot_perfil && p.rot_ativo ? `${PERFIL_ROT[p.rot_perfil]}${p.rot_base ? ' · ' + p.rot_base : p.rot_regional ? ' · Regional ' + p.rot_regional : ''}` : '';
  const situacao = (p) => !p.tem_login ? '<span class="selo s-pendente">Sem login</span>'
    : p.bloqueado ? '<span class="selo s-nao_concluido">Bloqueado</span>'
    : !p.ultimo_acesso ? '<span class="selo s-em_andamento">Nunca entrou</span>'
    : `<span class="small muted">${fmtDataHora(p.ultimo_acesso)}</span>`;
  const desenhar = () => {
    const b = stPes.busca.trim().toLowerCase();
    const lista = data.filter((p) => (!b || `${p.nome} ${p.email}`.toLowerCase().includes(b))
      && ((!stPes.filtro && (rotBH(p) || rotRot(p))) || stPes.filtro === 'todos' || (stPes.filtro === 'bh' && rotBH(p)) || (stPes.filtro === 'rot' && rotRot(p)) || (stPes.filtro === 'sem' && !rotBH(p) && !rotRot(p)) || (stPes.filtro === 'nunca' && p.tem_login && !p.ultimo_acesso)));
    corpo.querySelector('#ps-tab').innerHTML = lista.length ? `<div class="tabela-wrap"><table class="tabela"><thead><tr><th>Nome</th><th>Banco de Horas</th><th>Rotina</th><th>Último acesso</th><th></th></tr></thead><tbody>
      ${lista.map((p) => `<tr class="clicavel" data-email="${esc(p.email)}">
        <td><div style="display:flex;gap:10px;align-items:center"><div class="avatar" style="width:30px;height:30px;font-size:11px;background:${rotBH(p) || rotRot(p) ? '#2B3F55' : '#B8C3CF'}">${esc(iniciais(p.nome))}</div><div><b>${esc(p.nome)}</b><div class="small muted">${esc(p.email)}</div></div></div></td>
        <td>${rotBH(p) ? `<span class="chip" style="background:#E6EFF6;color:#24577D">${esc(rotBH(p))}</span>` : '<span class="small muted">—</span>'}${p.matricula ? `<div class="small muted">matrícula ${esc(p.matricula)}</div>` : ''}</td>
        <td>${rotRot(p) ? `<span class="chip ouro">${esc(rotRot(p))}</span>${p.rot_segue === false ? ' <span class="small muted">sem rotina</span>' : ''}` : '<span class="small muted">—</span>'}</td>
        <td class="nowrap">${situacao(p)}</td>
        <td class="r"><button class="icone-btn" title="Editar">${ic('editar')}</button></td></tr>`).join('')}</tbody></table></div>`
      : `<div class="card">${vazio('Ninguém encontrado.', 'usuarios')}</div>`;
    corpo.querySelectorAll('tr[data-email]').forEach((tr) => tr.onclick = () => modalPessoa(data.find((p) => p.email === tr.dataset.email), unidades, recarregar));
  };
  corpo.innerHTML = `<div class="card" style="margin-bottom:14px"><div class="filtros">
      <div class="campo largo"><label>Buscar</label><input class="input" id="ps-busca" placeholder="Nome ou e-mail" value="${esc(stPes.busca)}"></div>
      <div class="campo"><label>Mostrar</label><select class="input" id="ps-filtro">
        ${[['', 'Com acesso'], ['bh', 'Com Banco de Horas'], ['rot', 'Com Rotina'], ['nunca', 'Nunca entraram'], ['sem', 'Acesso removido'], ['todos', 'Todos']].map(([k, r]) => `<option value="${k}" ${stPes.filtro === k ? 'selected' : ''}>${r}</option>`).join('')}</select></div>
      <div class="acoes-filtro small muted" style="align-self:center">${data.length} pessoa(s)</div></div></div>
    <div id="ps-tab"></div>`;
  let t; corpo.querySelector('#ps-busca').oninput = (e) => { clearTimeout(t); t = setTimeout(() => { stPes.busca = e.target.value; desenhar(); }, 200); };
  corpo.querySelector('#ps-filtro').onchange = (e) => { stPes.filtro = e.target.value; desenhar(); };
  desenhar();
}

// Cadastro de uma pessoa nos dois sistemas. p = linha de portal_listar_pessoas, ou null (nova)
// pedido = pedido de acesso sendo aprovado (opcional)
const temAlgum = (p) => !!p && (p.bh_ativo || p.rot_ativo);
function modalPessoa(p, unidades, recarregar, pedido = null) {
  const nova = !p;
  const h = hojeSP();
  const sist = pedido?.sistemas || [];
  const v = {
    nome: p?.nome || pedido?.nome || '', email: p?.email || pedido?.email || '',
    bh: p?.bh_ativo ? p.bh_perfil : (pedido && sist.includes('bh') ? bhSugerido(pedido.funcao, pedido.matricula) : ''),
    bhUnid: p?.bh_unidade_id || (pedido && sist.includes('bh') ? unidades.find((u) => u.nome === pedido.base)?.id : '') || '',
    rot: p?.rot_ativo ? p.rot_perfil : (pedido && sist.includes('rotina') ? FUNCAO_PERFIL[pedido.funcao] || 'lider' : ''),
    reg: p?.rot_regional || (pedido ? BASE_REGIONAL[pedido.base] || '' : ''),
    base: p?.rot_base || (pedido && BASE_REGIONAL[pedido.base] ? pedido.base : ''),
    segue: p ? p.rot_segue !== false : true,
    inicio: p?.rot_inicio || h,
    colab: p?.colaborador_id || '',
  };
  // ligação com o cadastro do BH: a que já existe, a matrícula do pedido ou o mesmo nome
  const colabs = COLABS || [];
  if (!v.colab && pedido?.matricula) v.colab = colabs.find((c) => normMatr(c.matricula) === normMatr(pedido.matricula))?.id || '';
  const sugerido = !v.colab && v.nome ? colabs.find((c) => normNome(c.nome) === normNome(v.nome)) : null;
  if (sugerido) v.colab = sugerido.id;
  const opcoes = (lista, sel) => lista.map(([k, r]) => `<option value="${k}" ${String(sel) === String(k) ? 'selected' : ''}>${r}</option>`).join('');
  const m = abrirModal({
    titulo: pedido ? 'Aprovar pedido de acesso' : nova ? 'Nova pessoa' : 'Editar acessos',
    largo: true,
    corpo: `${pedido ? `<div class="alerta info" style="margin:0 0 12px">${ic('info')}<div>Pediu: <b>${sist.map((s) => s === 'bh' ? 'Banco de Horas' : NOME_ROTINA).join(' e ')}</b> · ${esc(pedido.base || '')} · ${esc(pedido.funcao || '')}${pedido.matricula ? ` · matrícula ${esc(pedido.matricula)}` : ''}${pedido.observacao ? ` · “${esc(pedido.observacao)}”` : ''}</div></div>` : ''}
      <div class="linha-campos"><div class="campo"><label>Nome</label><input class="input" id="pp-nome" value="${esc(v.nome)}"></div>
        <div class="campo"><label>E-mail corporativo</label><input class="input" id="pp-email" type="email" value="${esc(v.email)}" ${nova && !pedido ? '' : 'readonly style="background:#F7F9FB"'} placeholder="nome@${esc(CONFIG.DOMINIO_EMAIL)}"></div></div>
      <div class="grade g2 mt">
        <div class="card" style="box-shadow:none;border-top:3px solid #2F6F9F"><div class="card-tit">Banco de Horas</div><div class="card-sub">O que a pessoa enxerga e pode fazer no BH</div>
          <div class="campo"><label>Perfil</label><select class="input" id="pp-bh">${opcoes(PERFIS_BH, v.bh)}</select></div>
          <div class="campo" id="pp-bh-esc"><label>Enxerga</label><select class="input" id="pp-bh-unid"><option value="">Toda a gerência</option>${unidades.filter((u) => u.tipo !== 'gerencia').map((u) => `<option value="${u.id}" ${String(v.bhUnid) === String(u.id) ? 'selected' : ''}>${esc(u.rotulo)}</option>`).join('')}</select></div>
          <div class="small muted mt-s">Colaborador vê as próprias horas e pede folga · Consulta só olha · Executivo programa e aprova folgas do escopo · Gerente vê tudo e aprova · Administrador mexe em tudo.</div></div>
        <div class="card" style="box-shadow:none;border-top:3px solid #C8962E;margin-top:0"><div class="card-tit">${NOME_ROTINA}</div><div class="card-sub">Rotina diária, auditoria e relatórios</div>
          <div class="campo"><label>Perfil</label><select class="input" id="pp-rot">${opcoes(PERFIS_ROT, v.rot)}</select></div>
          <div class="linha-campos" id="pp-rot-loc"><div class="campo"><label>Regional</label><select class="input" id="pp-reg"><option value="">—</option>${REGIONAIS.map((r) => `<option ${v.reg === r ? 'selected' : ''}>${r}</option>`).join('')}</select></div>
            <div class="campo"><label>Base</label><select class="input" id="pp-base"></select></div></div>
          <div class="linha-campos" id="pp-rot-mais"><div class="campo"><label>Início da rotina</label><input class="input" id="pp-inicio" type="date" value="${v.inicio}"></div>
            <div class="campo"><label>&nbsp;</label><label class="check"><input type="checkbox" id="pp-segue" ${v.segue ? 'checked' : ''}> Tem rotina diária</label></div></div>
          <div class="small muted mt-s">Controller vê só os dados dele · Líder vê os dele e os dos controllers da base · Executivo vê a regional · Gerente e Administrador veem tudo.</div></div>
      </div>
      <div class="card mt" style="box-shadow:none;border-top:3px solid #5E7489"><div class="card-tit">Cadastro no Banco de Horas</div>
        <div class="card-sub">Liga o login às horas da pessoa: ela vê o próprio saldo e pede folga, e a folga aprovada vira ausência na Rotina.${sugerido ? ' <b>Sugerido pelo nome: confira.</b>' : ''}</div>
        <div class="linha-campos"><div class="campo"><label>Buscar</label><input class="input" id="pp-colab-busca" placeholder="Nome ou matrícula"></div>
          <div class="campo"><label>Pessoa no BH</label><select class="input" id="pp-colab"></select></div></div></div>
      <div class="small muted mt"><b>Remover acesso</b> bloqueia o login e guarda o histórico (dá para liberar de novo). <b>Excluir</b> apaga o cadastro e o login de vez: use para e-mail cadastrado errado.</div>`,
    rodape: `${p ? `<button class="btn btn-perigo" id="pp-excluir" title="Apaga o cadastro e o login (para e-mail cadastrado errado)">${ic('lixo')} Excluir</button>` : ''}
      ${temAlgum(p) ? `<button class="btn" id="pp-remover" title="Tira o acesso aos dois sistemas e bloqueia o login, mantendo o histórico">${ic('x')} Remover acesso</button>` : ''}
      ${p?.tem_login ? `<button class="btn" id="pp-senha" style="margin-right:auto" title="Para quem esqueceu a senha">${ic('chave')} Gerar senha provisória</button>` : '<span style="margin-right:auto"></span>'}
      <button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" id="pp-ok">${ic('check')} ${pedido ? 'Aprovar e liberar' : 'Salvar'}</button>`,
  });
  const reg = m.querySelector('#pp-reg'); const base = m.querySelector('#pp-base');
  const preencheBases = () => { base.innerHTML = `<option value="">—</option>${(BASES[reg.value] || []).map((x) => `<option ${v.base === x ? 'selected' : ''}>${x}</option>`).join('')}`; };
  reg.onchange = () => { v.base = ''; preencheBases(); };
  preencheBases();
  const selColab = m.querySelector('#pp-colab');
  const listaColabs = () => {
    const b = normNome(m.querySelector('#pp-colab-busca').value);
    const atual = selColab.value || String(v.colab || '');
    const l = colabs.filter((c) => !b || normNome(c.nome).includes(b) || normMatr(c.matricula).includes(normMatr(b) || '#') || String(c.id) === atual);
    selColab.innerHTML = `<option value="">Nenhum</option>${l.slice(0, 300).map((c) => `<option value="${c.id}" ${String(c.id) === atual ? 'selected' : ''}>${esc(c.matricula)} · ${esc(c.nome)} · ${esc(c.base)}${c.ativo ? '' : ' (inativo)'}</option>`).join('')}`;
  };
  m.querySelector('#pp-colab-busca').oninput = listaColabs; listaColabs();
  const ajusta = () => {
    const bh = m.querySelector('#pp-bh').value; const rot = m.querySelector('#pp-rot').value;
    m.querySelector('#pp-bh-esc').classList.toggle('oculto', !bh || bh === 'administrador' || bh === 'gerente' || bh === 'colaborador');
    m.querySelector('#pp-rot-loc').classList.toggle('oculto', !rot || rot === 'gerente' || rot === 'admin');
    m.querySelector('#pp-rot-mais').classList.toggle('oculto', !rot);
  };
  m.querySelector('#pp-bh').onchange = ajusta; m.querySelector('#pp-rot').onchange = ajusta; ajusta();

  const bs = m.querySelector('#pp-senha');
  if (bs) bs.onclick = async () => {
    if (!(await confirmar(`Gerar uma nova senha provisória para ${esc(v.nome)}? A senha atual deixa de valer nos dois sistemas.`))) return;
    try { const r = await chamarFuncaoAcesso({ acao: 'nova_senha', email: v.email }); mostrarAcesso(v.nome, v.email, r); }
    catch (e) { toast(erroMsg(e), 'erro'); }
  };

  m.querySelector('#pp-excluir')?.addEventListener('click', async (ev) => {
    if (p.email === App.pessoa.email) return toast('Você não pode excluir o seu próprio cadastro.', 'erro');
    if (!(await confirmar(`Excluir <b>${esc(p.nome || p.email)}</b> (${esc(p.email)}) de vez? O cadastro e o login somem da lista. Use para e-mail cadastrado errado. Se a pessoa já tiver registros na Rotina, o painel não deixa excluir: aí use “Remover acesso”.`, { ok: 'Excluir', perigo: true }))) return;
    ev.target.disabled = true;
    try {
      await chamarFuncaoAcesso({ acao: 'excluir', email: p.email });
      fecharModal(); toast('Cadastro excluído.', 'ok'); await recarregar();
    } catch (e) { toast(erroMsg(e), 'erro'); ev.target.disabled = false; }
  });
  m.querySelector('#pp-remover')?.addEventListener('click', async (ev) => {
    if (p.email === App.pessoa.email) return toast('Você não pode remover o seu próprio acesso.', 'erro');
    if (!(await confirmar(`Remover o acesso de <b>${esc(p.nome)}</b>? Ele deixa de entrar no painel (Banco de Horas e Rotina). O histórico dele continua guardado e dá para liberar de novo depois, abrindo o cadastro em “Mostrar: Acesso removido”.`, { ok: 'Remover acesso', perigo: true }))) return;
    ev.target.disabled = true;
    try {
      await chamarFuncaoAcesso({ acao: 'salvar_pessoa', pessoa: { nome: p.nome, email: p.email, colaborador_id: null, bh: null, rotina: null } });
      fecharModal(); toast('Acesso removido.', 'ok'); await recarregar();
    } catch (e) { toast(erroMsg(e), 'erro'); ev.target.disabled = false; }
  });
  m.querySelector('#pp-ok').onclick = async (ev) => {
    const bh = m.querySelector('#pp-bh').value; const rot = m.querySelector('#pp-rot').value;
    const pessoa = {
      nome: m.querySelector('#pp-nome').value.trim(),
      email: m.querySelector('#pp-email').value.trim().toLowerCase(),
      colaborador_id: Number(selColab.value) || null,
      bh: bh ? { perfil: bh, unidade_id: (bh === 'administrador' || bh === 'gerente' || bh === 'colaborador') ? null : Number(m.querySelector('#pp-bh-unid').value) || null } : null,
      rotina: rot ? {
        perfil: rot, regional: (rot === 'gerente' || rot === 'admin') ? null : reg.value || null, base: (rot === 'gerente' || rot === 'admin') ? null : base.value || null,
        segue_rotina: m.querySelector('#pp-segue').checked, inicio_rotina: m.querySelector('#pp-inicio').value || h,
      } : null,
    };
    if (!pessoa.nome || !pessoa.email) return toast('Preencha nome e e-mail.', 'erro');
    if (pessoa.bh && ['executivo', 'consulta'].includes(bh) && !pessoa.bh.unidade_id) return toast('No Banco de Horas, executivo e consulta precisam de uma regional, base ou equipe.', 'erro');
    if (bh === 'colaborador' && !pessoa.colaborador_id) return toast('Para o perfil Colaborador, escolha o cadastro da pessoa no Banco de Horas.', 'erro');
    if (['lider', 'controller'].includes(rot) && (!pessoa.rotina.regional || !pessoa.rotina.base)) return toast('Na Rotina, líder e controller precisam de regional e base.', 'erro');
    if (rot === 'executivo' && !pessoa.rotina.regional) return toast('Na Rotina, executivo precisa de regional.', 'erro');
    if (!pessoa.bh && !pessoa.rotina && nova) return toast('Escolha o acesso a pelo menos um sistema.', 'erro');
    if (!pessoa.email.endsWith('@' + CONFIG.DOMINIO_EMAIL) && !(await confirmar(`O e-mail não termina com @${esc(CONFIG.DOMINIO_EMAIL)}. Salvar mesmo assim?`))) return;
    if (!pessoa.bh && !pessoa.rotina && !(await confirmar(`${esc(pessoa.nome)} vai ficar sem acesso aos dois sistemas e o login será bloqueado. Continuar?`, { ok: 'Bloquear', perigo: true }))) return;
    ev.target.disabled = true; ev.target.innerHTML = '<span class="spinner pequeno"></span> Salvando...';
    try {
      const r = pedido
        ? await chamarFuncaoAcesso({ acao: 'aprovar', id: pedido.id, pessoa })
        : await chamarFuncaoAcesso({ acao: 'salvar_pessoa', pessoa });
      await recarregar();
      if (r.criado || pedido || nova) mostrarAcesso(pessoa.nome, pessoa.email, r);
      else toast('Acessos salvos.', 'ok');
      if (App.pessoa.email === pessoa.email) await carregarCadastros();
    } catch (e) { toast(erroMsg(e), 'erro'); ev.target.disabled = false; ev.target.innerHTML = `${ic('check')} ${pedido ? 'Aprovar e liberar' : 'Salvar'}`; }
  };
}

async function pesPedidos(corpo, unidades, recarregar) {
  const { data, error } = await sb.from('rotina_solicitacoes').select('*').order('criado_em', { ascending: false }).limit(200);
  if (error) throw error;
  const pend = data.filter((p) => p.status === 'pendente');
  const hist = data.filter((p) => p.status !== 'pendente').slice(0, 50);
  const sistemas = (p) => (p.sistemas || ['rotina']).map((s) => s === 'bh' ? '<span class="chip" style="background:#E6EFF6;color:#24577D">Banco de Horas</span>' : '<span class="chip ouro">Rotina</span>').join(' ');
  corpo.innerHTML = `
    <div class="alerta info" style="margin:0 0 14px">${ic('info')}<div>As pessoas pedem acesso em <b>“Solicitar acesso”</b>, na tela de login. Ao aprovar, você confere os acessos e o sistema cria o login com uma senha provisória (quem já tinha login continua com a mesma senha).</div></div>
    <div class="card"><div class="card-tit">Aguardando aprovação (${pend.length})</div>
      ${pend.length ? `<div class="tabela-wrap mt-s"><table class="tabela"><thead><tr><th>Pedido em</th><th>Nome</th><th>Base · função</th><th>Quer acessar</th><th>Observação</th><th></th></tr></thead><tbody>
        ${pend.map((p) => `<tr><td class="small nowrap">${fmtDataHora(p.criado_em)}</td><td><b>${esc(p.nome)}</b><div class="small muted">${esc(p.email)}</div></td><td>${esc(p.base || '—')} · ${esc(p.funcao || '—')}${p.matricula ? `<div class="small muted">matrícula ${esc(p.matricula)}</div>` : ''}</td><td>${sistemas(p)}</td><td class="small">${esc(p.observacao || '')}</td>
          <td class="r nowrap"><button class="btn btn-peq btn-primario" data-aprovar="${p.id}">${ic('check')} Aprovar</button> <button class="btn btn-peq btn-perigo" data-recusar="${p.id}">${ic('x')} Recusar</button></td></tr>`).join('')}</tbody></table></div>`
        : vazio('Nenhum pedido aguardando.', 'chave')}</div>
    ${hist.length ? `<div class="card mt"><div class="card-tit">Já decididos</div><div class="tabela-wrap mt-s"><table class="tabela"><thead><tr><th>Pedido em</th><th>Nome</th><th>Quer acessar</th><th>Situação</th><th>Por</th></tr></thead><tbody>
      ${hist.map((p) => `<tr><td class="small nowrap">${fmtDataHora(p.criado_em)}</td><td>${esc(p.nome)}<div class="small muted">${esc(p.email)}</div></td><td>${sistemas(p)}</td>
        <td>${p.status === 'aprovada' ? '<span class="selo s-concluido">Aprovado</span>' : `<span class="selo s-nao_concluido" title="${esc(p.motivo || '')}">Recusado</span>`}</td>
        <td class="small muted">${esc(p.decidido_por || '')} · ${fmtDataHora(p.decidido_em)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}`;
  corpo.querySelectorAll('[data-aprovar]').forEach((b) => b.onclick = async () => {
    const pedido = pend.find((x) => x.id === Number(b.dataset.aprovar));
    // se a pessoa já existe (ex.: já usa o BH), parte do cadastro dela
    const { data: lista } = await sb.rpc('portal_listar_pessoas');
    const existe = (lista || []).find((x) => x.email === pedido.email) || null;
    modalPessoa(existe, unidades, recarregar, pedido);
    if (existe) {
      // acrescenta o que foi pedido sem tirar o que já tem
      const m = document.querySelector('.modal');
      if ((pedido.sistemas || []).includes('rotina') && !existe.rot_ativo) m.querySelector('#pp-rot').value = FUNCAO_PERFIL[pedido.funcao] || 'lider';
      if ((pedido.sistemas || []).includes('bh') && !existe.bh_ativo) m.querySelector('#pp-bh').value = bhSugerido(pedido.funcao, pedido.matricula);
      m.querySelector('#pp-rot').dispatchEvent(new Event('change'));
    }
  });
  corpo.querySelectorAll('[data-recusar]').forEach((b) => b.onclick = () => {
    const p = pend.find((x) => x.id === Number(b.dataset.recusar));
    const m = abrirModal({
      titulo: 'Recusar pedido',
      corpo: `<p style="margin-top:0"><b>${esc(p.nome)}</b> · ${esc(p.email)}</p><div class="campo"><label>Motivo (opcional, só para registro)</label><input class="input" id="rc-motivo"></div>`,
      rodape: '<button class="btn" data-fechar>Cancelar</button><button class="btn btn-perigo" id="rc-ok">Recusar</button>',
    });
    m.querySelector('#rc-ok').onclick = async () => {
      const { error: e } = await sb.rpc('rotina_recusar_solicitacao', { p_id: p.id, p_motivo: m.querySelector('#rc-motivo').value });
      if (e) return toast(erroMsg(e), 'erro');
      fecharModal(); toast('Pedido recusado.'); recarregar();
    };
  });
}

/* ---------- Feriados (um calendário para os dois sistemas) ---------- */
Paginas.feriados = async (alvo) => {
  alvo.innerHTML = `<div class="pagina-cab"><div><h1>Feriados</h1><p>Valem para o Banco de Horas e para o Acompanhamento de Rotina. Sem unidade = nacional (todos); com unidade = só ali.</p></div></div><div id="fe-corpo"></div>`;
  const corpo = alvo.querySelector('#fe-corpo');
  carregando(corpo);
  const [unidades, fer] = await Promise.all([carregarUnidades(), sb.from('feriado').select('*').order('data')]);
  if (fer.error) throw fer.error;
  const nomeUn = (id) => unidades.find((u) => u.id === id)?.rotulo || 'Todos (nacional)';
  const h = hojeSP();
  corpo.innerHTML = `<div class="card"><div class="card-tit">Adicionar feriado</div><div class="card-sub">Feriado municipal: escolha a base. Escolhendo uma regional, vale para todas as bases dela.</div>
      <div class="filtros"><div class="campo"><label>Data</label><input type="date" class="input" id="fe-data"></div>
        <div class="campo largo"><label>Nome</label><input class="input" id="fe-nome" placeholder="Ex.: Aniversário da cidade"></div>
        <div class="campo largo"><label>Onde vale</label><select class="input" id="fe-un"><option value="">Todos (nacional)</option>${unidades.filter((u) => u.tipo !== 'gerencia').map((u) => `<option value="${u.id}">${esc(u.rotulo)}</option>`).join('')}</select></div>
        <div class="acoes-filtro"><button class="btn btn-primario" id="fe-ok">${ic('mais')} Adicionar</button></div></div></div>
    <div class="tabela-wrap mt"><table class="tabela"><thead><tr><th>Data</th><th>Dia</th><th>Feriado</th><th>Onde vale</th><th></th></tr></thead><tbody>
    ${fer.data.map((f) => `<tr style="${f.data < h ? 'opacity:.55' : ''}"><td class="nowrap"><b>${fmtData(f.data)}</b></td><td>${DIAS[diaSemana(f.data)]}</td><td>${esc(f.nome)}</td><td>${esc(nomeUn(f.unidade_id))}</td><td class="r"><button class="icone-btn" data-apagar="${f.id}" title="Apagar">${ic('lixo')}</button></td></tr>`).join('') || '<tr><td colspan="5" class="muted">Nenhum feriado cadastrado.</td></tr>'}
    </tbody></table></div>`;
  corpo.querySelector('#fe-ok').onclick = async () => {
    const reg = { data: corpo.querySelector('#fe-data').value, nome: corpo.querySelector('#fe-nome').value.trim(), unidade_id: Number(corpo.querySelector('#fe-un').value) || null };
    if (!reg.data || !reg.nome) return toast('Informe data e nome.', 'erro');
    const { error: e } = await sb.from('feriado').insert(reg);
    if (e) return toast(erroMsg(e), 'erro');
    toast('Feriado adicionado.', 'ok'); Paginas.feriados(alvo);
  };
  corpo.querySelectorAll('[data-apagar]').forEach((b) => b.onclick = async () => {
    if (!(await confirmar('Apagar este feriado? Ele deixa de valer nos dois sistemas.', { ok: 'Apagar', perigo: true }))) return;
    const { error: e } = await sb.from('feriado').delete().eq('id', Number(b.dataset.apagar));
    if (e) return toast(erroMsg(e), 'erro');
    Paginas.feriados(alvo);
  });
};
