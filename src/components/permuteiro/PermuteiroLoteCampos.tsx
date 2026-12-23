'use client';

import { useEffect, useMemo, useState } from 'react';
import { SearchableSelect } from '@/components/SearchableSelect';
import {
  criarCondominioPermuteiro,
  listarCondominiosPermuteiro,
  listarFranqueadosPermuteiro,
  listarMunicipiosPermuteiro,
  type PermuteiroCondominio,
  type PermuteiroFranqueadoOpcao,
  type PermuteiroLoteInput,
  type PermuteiroMunicipio,
} from '@/lib/actions/permuteiro-actions';
import {
  PERMUTEIRO_CANAIS,
  UFS_BRASIL,
  coordenadaNoBrasil,
  formatarCoordenadas,
  formatarNumeroPtBr,
  parseCoordenadas,
  parseNumeroPtBr,
} from '@/lib/permuteiro/permuteiro';

/** Campos do terreno como o usuário digita (texto). Usado no "Novo card" e em "Dados do terreno". */
export type PermuteiroLoteForm = {
  uf: string;
  codigoIbge: string;
  condominioId: string;
  quadraLote: string;
  coordenadas: string;
  area: string;
  valor: string;
  canal: string;
  franqueadosIds: string[];
  orgId: string;
  orgNome: string;
  personId: string;
  personNome: string;
  driveUrl: string;
  observacoes: string;
  feedbackCorretorEm: string;
};

export const PERMUTEIRO_FORM_VAZIO: PermuteiroLoteForm = {
  uf: '',
  codigoIbge: '',
  condominioId: '',
  quadraLote: '',
  coordenadas: '',
  area: '',
  valor: '',
  canal: '',
  franqueadosIds: [],
  orgId: '',
  orgNome: '',
  personId: '',
  personNome: '',
  driveUrl: '',
  observacoes: '',
  feedbackCorretorEm: '',
};

export function permuteiroFormDeLote(l: {
  uf: string | null;
  codigoIbge: number | null;
  condominioId: string | null;
  quadraLote: string | null;
  lat: number;
  lng: number;
  areaM2: number | null;
  valorPedido: number | null;
  canal: string | null;
  franqueadosIds: string[];
  pipedriveOrgId: number | null;
  pipedriveOrgNome: string | null;
  pipedrivePersonId: number | null;
  pipedrivePersonNome: string | null;
  driveUrl: string | null;
  observacoes: string | null;
  feedbackCorretorEm: string | null;
}): PermuteiroLoteForm {
  return {
    uf: l.uf ?? '',
    codigoIbge: l.codigoIbge ? String(l.codigoIbge) : '',
    condominioId: l.condominioId ?? '',
    quadraLote: l.quadraLote ?? '',
    coordenadas: formatarCoordenadas(l.lat, l.lng),
    area: formatarNumeroPtBr(l.areaM2),
    valor: formatarNumeroPtBr(l.valorPedido),
    canal: l.canal ?? '',
    franqueadosIds: [...l.franqueadosIds],
    orgId: l.pipedriveOrgId ? String(l.pipedriveOrgId) : '',
    orgNome: l.pipedriveOrgNome ?? '',
    personId: l.pipedrivePersonId ? String(l.pipedrivePersonId) : '',
    personNome: l.pipedrivePersonNome ?? '',
    driveUrl: l.driveUrl ?? '',
    observacoes: l.observacoes ?? '',
    feedbackCorretorEm: l.feedbackCorretorEm ?? '',
  };
}

/** Converte o que foi digitado no que as ações esperam. Devolve a mensagem de erro quando algo não fecha. */
export function permuteiroFormParaInput(
  f: PermuteiroLoteForm,
): { ok: true; input: PermuteiroLoteInput } | { ok: false; error: string } {
  const coord = parseCoordenadas(f.coordenadas);
  if (!coord) {
    return { ok: false, error: 'Informe as coordenadas no formato "latitude, longitude" (ex.: -22.832100, -46.987600).' };
  }
  if (!coordenadaNoBrasil(coord.lat, coord.lng)) {
    return { ok: false, error: 'As coordenadas estão fora do Brasil. Confira latitude e longitude.' };
  }
  const area = parseNumeroPtBr(f.area);
  if (f.area.trim() && (area == null || area <= 0)) return { ok: false, error: 'Área inválida.' };
  const valor = parseNumeroPtBr(f.valor);
  if (f.valor.trim() && (valor == null || valor <= 0)) return { ok: false, error: 'Valor inválido.' };
  const orgId = f.orgId.trim() ? Number(f.orgId) : null;
  if (orgId != null && !(Number.isInteger(orgId) && orgId > 0)) {
    return { ok: false, error: 'O ID da imobiliária no Pipedrive deve ser um número.' };
  }
  const personId = f.personId.trim() ? Number(f.personId) : null;
  if (personId != null && !(Number.isInteger(personId) && personId > 0)) {
    return { ok: false, error: 'O ID do corretor no Pipedrive deve ser um número.' };
  }
  return {
    ok: true,
    input: {
      uf: f.uf || null,
      codigoIbge: f.codigoIbge ? Number(f.codigoIbge) : null,
      condominioId: f.condominioId || null,
      quadraLote: f.quadraLote.trim() || null,
      lat: coord.lat,
      lng: coord.lng,
      areaM2: area,
      valorPedido: valor,
      observacoes: f.observacoes.trim() || null,
      driveUrl: f.driveUrl.trim() || null,
      canal: f.canal || null,
      pipedriveOrgId: orgId,
      pipedriveOrgNome: f.orgNome.trim() || null,
      pipedrivePersonId: personId,
      pipedrivePersonNome: f.personNome.trim() || null,
      franqueadosIds: f.franqueadosIds,
      feedbackCorretorEm: f.feedbackCorretorEm || null,
    },
  };
}

const CAMPO =
  'mt-1 w-full min-h-[44px] px-3 py-2 text-sm outline-none border-[0.5px] border-[var(--moni-border-default)] rounded-[var(--moni-radius-md)] bg-[var(--moni-surface-0)] text-[var(--moni-text-primary)] placeholder:text-[var(--moni-text-tertiary)] disabled:opacity-60';
const GATILHO =
  'w-full min-h-[44px] px-3 py-2 text-sm border-[0.5px] border-[var(--moni-border-default)] rounded-[var(--moni-radius-md)]';
const OPCOES_UF = UFS_BRASIL.map((uf) => ({ value: uf, label: uf }));
const OPCOES_CANAL = PERMUTEIRO_CANAIS.map((c) => ({ value: c.value, label: c.label }));

function Rotulo({ htmlFor, children, obrigatorio }: { htmlFor?: string; children: React.ReactNode; obrigatorio?: boolean }) {
  return (
    <label
      htmlFor={htmlFor}
      className="block text-sm font-medium"
      style={{ color: 'var(--moni-text-primary)', fontFamily: 'var(--moni-font-sans)' }}
    >
      {children}
      {obrigatorio ? <span style={{ color: 'var(--moni-text-secondary)' }}> *</span> : null}
    </label>
  );
}

export function PermuteiroLoteCampos({
  form,
  onChange,
  disabled = false,
  mostrarFeedbackCorretor = false,
  onCondominioNome,
  idPrefix = 'pmt',
  compacto = false,
}: {
  form: PermuteiroLoteForm;
  onChange: (patch: Partial<PermuteiroLoteForm>) => void;
  disabled?: boolean;
  /** Campo "Feedback ao corretor em" — só faz sentido no card já criado. */
  mostrarFeedbackCorretor?: boolean;
  /** Nome do condomínio escolhido (para a prévia do título). */
  onCondominioNome?: (nome: string) => void;
  idPrefix?: string;
  /** Painel lateral do card: uma coluna só. */
  compacto?: boolean;
}) {
  const [municipios, setMunicipios] = useState<PermuteiroMunicipio[]>([]);
  const [condominios, setCondominios] = useState<PermuteiroCondominio[]>([]);
  const [franqueados, setFranqueados] = useState<PermuteiroFranqueadoOpcao[]>([]);
  const [novoCondAberto, setNovoCondAberto] = useState(false);
  const [novoCondNome, setNovoCondNome] = useState('');
  const [novoCondErro, setNovoCondErro] = useState<string | null>(null);
  const [criandoCond, setCriandoCond] = useState(false);

  useEffect(() => {
    let cancelado = false;
    void listarFranqueadosPermuteiro().then((lista) => {
      if (!cancelado) setFranqueados(lista);
    });
    return () => {
      cancelado = true;
    };
  }, []);

  useEffect(() => {
    let cancelado = false;
    if (!form.uf) {
      setMunicipios([]);
      return;
    }
    void listarMunicipiosPermuteiro(form.uf).then((lista) => {
      if (!cancelado) setMunicipios(lista);
    });
    return () => {
      cancelado = true;
    };
  }, [form.uf]);

  useEffect(() => {
    let cancelado = false;
    if (!form.codigoIbge) {
      setCondominios([]);
      return;
    }
    void listarCondominiosPermuteiro(Number(form.codigoIbge)).then((lista) => {
      if (!cancelado) setCondominios(lista);
    });
    return () => {
      cancelado = true;
    };
  }, [form.codigoIbge]);

  const nomeCondominio = useMemo(
    () => condominios.find((c) => c.id === form.condominioId)?.nome ?? '',
    [condominios, form.condominioId],
  );
  useEffect(() => {
    onCondominioNome?.(nomeCondominio);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só reage ao nome
  }, [nomeCondominio]);

  const opcoesMunicipio = useMemo(
    () => municipios.map((m) => ({ value: String(m.codigo_ibge), label: m.nome })),
    [municipios],
  );
  const opcoesCondominio = useMemo(
    () => condominios.map((c) => ({ value: c.id, label: c.nome, keywords: c.nome_busca })),
    [condominios],
  );
  const opcoesFranqueado = useMemo(
    () =>
      franqueados.map((f) => ({
        value: f.id,
        label: f.nome ? `${f.codigo} — ${f.nome}` : f.codigo,
        keywords: `${f.codigo} ${f.nome}`,
      })),
    [franqueados],
  );

  /** Campo que ocupa a linha inteira no formulário de duas colunas. */
  const largo = compacto ? '' : 'sm:col-span-2';

  async function adicionarCondominio() {
    setNovoCondErro(null);
    if (!form.codigoIbge) {
      setNovoCondErro('Escolha a cidade primeiro.');
      return;
    }
    setCriandoCond(true);
    const res = await criarCondominioPermuteiro({ nome: novoCondNome, codigoIbge: Number(form.codigoIbge) });
    setCriandoCond(false);
    if (!res.ok) {
      setNovoCondErro(res.error);
      return;
    }
    setCondominios((lista) =>
      lista.some((c) => c.id === res.condominio.id)
        ? lista
        : [...lista, res.condominio].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    );
    onChange({ condominioId: res.condominio.id });
    setNovoCondNome('');
    setNovoCondAberto(false);
  }

  return (
    <div className={compacto ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-1 gap-4 sm:grid-cols-2'}>
      <div>
        <Rotulo htmlFor={`${idPrefix}-uf`}>Estado</Rotulo>
        <SearchableSelect
          id={`${idPrefix}-uf`}
          value={form.uf}
          onChange={(uf) => onChange({ uf, codigoIbge: '', condominioId: '' })}
          options={OPCOES_UF}
          emptyOption={{ value: '', label: 'Selecione' }}
          placeholder="Selecione"
          searchPlaceholder="Buscar estado"
          disabled={disabled}
          size="md"
          className="mt-1"
          menuPortal
          aria-label="Estado"
          triggerClassName={GATILHO}
        />
      </div>

      <div>
        <Rotulo htmlFor={`${idPrefix}-cidade`}>Cidade</Rotulo>
        <SearchableSelect
          id={`${idPrefix}-cidade`}
          value={form.codigoIbge}
          onChange={(codigoIbge) => onChange({ codigoIbge, condominioId: '' })}
          options={opcoesMunicipio}
          emptyOption={{ value: '', label: 'Selecione' }}
          placeholder={form.uf ? 'Selecione' : 'Escolha o estado'}
          searchPlaceholder="Buscar cidade"
          disabled={disabled || !form.uf}
          size="md"
          className="mt-1"
          menuPortal
          aria-label="Cidade"
          triggerClassName={GATILHO}
        />
      </div>

      <div className={largo}>
        <div className="flex items-center justify-between gap-3">
          <Rotulo htmlFor={`${idPrefix}-condominio`}>Condomínio</Rotulo>
          {!disabled && form.codigoIbge ? (
            <button
              type="button"
              className="text-sm underline"
              style={{ color: 'var(--moni-text-secondary)' }}
              onClick={() => {
                setNovoCondAberto((v) => !v);
                setNovoCondErro(null);
              }}
            >
              {novoCondAberto ? 'Cancelar' : '+ adicionar novo'}
            </button>
          ) : null}
        </div>
        {novoCondAberto ? (
          <div className="mt-1 flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={novoCondNome}
              onChange={(e) => setNovoCondNome(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void adicionarCondominio();
                }
              }}
              placeholder="Nome do condomínio"
              aria-label="Nome do novo condomínio"
              className={`${CAMPO} mt-0 flex-1`}
              disabled={criandoCond}
              maxLength={160}
              autoFocus
            />
            <button
              type="button"
              onClick={() => void adicionarCondominio()}
              disabled={criandoCond || !novoCondNome.trim()}
              className="px-4 text-sm font-medium text-white disabled:opacity-50"
              style={{ background: 'var(--moni-navy-800)', borderRadius: 'var(--moni-radius-md)', minHeight: 44 }}
            >
              {criandoCond ? 'Adicionando…' : 'Adicionar'}
            </button>
          </div>
        ) : (
          <SearchableSelect
            id={`${idPrefix}-condominio`}
            value={form.condominioId}
            onChange={(condominioId) => onChange({ condominioId })}
            options={opcoesCondominio}
            emptyOption={{ value: '', label: 'Selecione' }}
            placeholder={form.codigoIbge ? 'Selecione' : 'Escolha a cidade'}
            searchPlaceholder="Buscar condomínio"
            disabled={disabled || !form.codigoIbge}
            size="md"
            className="mt-1"
            menuPortal
            aria-label="Condomínio"
            triggerClassName={GATILHO}
          />
        )}
        {novoCondErro ? (
          <p className="mt-1 text-sm" style={{ color: 'var(--moni-text-primary)' }}>
            {novoCondErro}
          </p>
        ) : null}
      </div>

      <div>
        <Rotulo htmlFor={`${idPrefix}-quadra`}>Quadra / lote</Rotulo>
        <input
          id={`${idPrefix}-quadra`}
          type="text"
          value={form.quadraLote}
          onChange={(e) => onChange({ quadraLote: e.target.value })}
          placeholder="Ex.: Quadra T Lote 7"
          className={CAMPO}
          disabled={disabled}
          maxLength={80}
        />
      </div>

      <div>
        <Rotulo htmlFor={`${idPrefix}-coord`} obrigatorio>
          Coordenadas
        </Rotulo>
        <input
          id={`${idPrefix}-coord`}
          type="text"
          value={form.coordenadas}
          onChange={(e) => onChange({ coordenadas: e.target.value })}
          placeholder="-22.832100, -46.987600"
          className={CAMPO}
          disabled={disabled}
          inputMode="text"
        />
      </div>

      <div>
        <Rotulo htmlFor={`${idPrefix}-area`}>Área (m²)</Rotulo>
        <input
          id={`${idPrefix}-area`}
          type="text"
          inputMode="decimal"
          value={form.area}
          onChange={(e) => onChange({ area: e.target.value })}
          placeholder="Ex.: 1.010"
          className={CAMPO}
          disabled={disabled}
        />
      </div>

      <div>
        <Rotulo htmlFor={`${idPrefix}-valor`}>Valor pedido (R$)</Rotulo>
        <input
          id={`${idPrefix}-valor`}
          type="text"
          inputMode="decimal"
          value={form.valor}
          onChange={(e) => onChange({ valor: e.target.value })}
          placeholder="Ex.: 1.280.000"
          className={CAMPO}
          disabled={disabled}
        />
      </div>

      <div>
        <Rotulo htmlFor={`${idPrefix}-canal`}>Canal de aquisição</Rotulo>
        <SearchableSelect
          id={`${idPrefix}-canal`}
          value={form.canal}
          onChange={(canal) => onChange({ canal })}
          options={OPCOES_CANAL}
          emptyOption={{ value: '', label: 'Selecione' }}
          placeholder="Selecione"
          searchPlaceholder="Buscar canal"
          disabled={disabled}
          size="md"
          className="mt-1"
          menuPortal
          aria-label="Canal de aquisição"
          triggerClassName={GATILHO}
        />
      </div>

      <div>
        <Rotulo htmlFor={`${idPrefix}-franqueados`}>Franqueados vinculados</Rotulo>
        <SearchableSelect
          id={`${idPrefix}-franqueados`}
          multiple
          values={form.franqueadosIds}
          onValuesChange={(franqueadosIds) => onChange({ franqueadosIds })}
          options={opcoesFranqueado}
          emptyOption={null}
          placeholder="Selecione"
          searchPlaceholder="Buscar por código ou nome"
          disabled={disabled}
          size="md"
          className="mt-1"
          menuPortal
          aria-label="Franqueados vinculados"
          triggerClassName={GATILHO}
        />
      </div>

      <div>
        <Rotulo htmlFor={`${idPrefix}-org-nome`}>Imobiliária (Pipedrive)</Rotulo>
        <div className="flex gap-2">
          <input
            type="text"
            inputMode="numeric"
            value={form.orgId}
            onChange={(e) => onChange({ orgId: e.target.value.replace(/\D/g, '') })}
            placeholder="ID"
            aria-label="ID da imobiliária no Pipedrive"
            className={`${CAMPO} w-24 shrink-0`}
            disabled={disabled}
          />
          <input
            id={`${idPrefix}-org-nome`}
            type="text"
            value={form.orgNome}
            onChange={(e) => onChange({ orgNome: e.target.value })}
            placeholder="Nome"
            className={CAMPO}
            disabled={disabled}
            maxLength={200}
          />
        </div>
      </div>

      <div>
        <Rotulo htmlFor={`${idPrefix}-person-nome`}>Corretor (Pipedrive)</Rotulo>
        <div className="flex gap-2">
          <input
            type="text"
            inputMode="numeric"
            value={form.personId}
            onChange={(e) => onChange({ personId: e.target.value.replace(/\D/g, '') })}
            placeholder="ID"
            aria-label="ID do corretor no Pipedrive"
            className={`${CAMPO} w-24 shrink-0`}
            disabled={disabled}
          />
          <input
            id={`${idPrefix}-person-nome`}
            type="text"
            value={form.personNome}
            onChange={(e) => onChange({ personNome: e.target.value })}
            placeholder="Nome"
            className={CAMPO}
            disabled={disabled}
            maxLength={200}
          />
        </div>
      </div>

      <div className={mostrarFeedbackCorretor ? '' : largo}>
        <Rotulo htmlFor={`${idPrefix}-drive`}>Pasta no Drive</Rotulo>
        <input
          id={`${idPrefix}-drive`}
          type="url"
          value={form.driveUrl}
          onChange={(e) => onChange({ driveUrl: e.target.value })}
          placeholder="https://drive.google.com/…"
          className={CAMPO}
          disabled={disabled}
        />
      </div>

      {mostrarFeedbackCorretor ? (
        <div>
          <Rotulo htmlFor={`${idPrefix}-feedback`}>Feedback ao corretor em</Rotulo>
          <input
            id={`${idPrefix}-feedback`}
            type="date"
            value={form.feedbackCorretorEm}
            onChange={(e) => onChange({ feedbackCorretorEm: e.target.value })}
            className={CAMPO}
            disabled={disabled}
          />
        </div>
      ) : null}

      <div className={largo}>
        <Rotulo htmlFor={`${idPrefix}-obs`}>Observações</Rotulo>
        <textarea
          id={`${idPrefix}-obs`}
          value={form.observacoes}
          onChange={(e) => onChange({ observacoes: e.target.value })}
          rows={3}
          className={CAMPO}
          disabled={disabled}
          maxLength={4000}
        />
      </div>
    </div>
  );
}
