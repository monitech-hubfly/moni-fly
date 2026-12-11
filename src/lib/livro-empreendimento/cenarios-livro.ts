import { parseMoneyText, parseNumeroPtBr } from '@/lib/dashboard-novos-negocios/parseMoney';
import type { CenariosPlanilha } from '@/lib/livro-empreendimento/cenarios-bca';

export type TrioTexto = [string, string, string];

export type CenariosLivroForm = {
  manual: boolean;
  venda: TrioTexto;
  metro: TrioTexto;
  mes: TrioTexto;
};

const VAZIO: TrioTexto = ['', '', ''];

export function cenariosLivroVazios(): CenariosLivroForm {
  return { manual: false, venda: [...VAZIO], metro: [...VAZIO], mes: [...VAZIO] };
}

function trio(valor: unknown): TrioTexto {
  const lista = Array.isArray(valor) ? valor : [];
  return [0, 1, 2].map((indice) => (typeof lista[indice] === 'string' ? lista[indice] : '')) as TrioTexto;
}

export function cenariosLivroFromRow(row: Record<string, unknown> | null | undefined): CenariosLivroForm {
  if (!row) return cenariosLivroVazios();
  const texto = (chave: string) => (typeof row[chave] === 'string' ? row[chave] : '');
  return {
    manual: row.cenarios_manual === true,
    venda: [texto('cen_venda_planta'), texto('cen_venda_target'), texto('cen_venda_liquidacao')],
    metro: [texto('cen_metro_planta'), texto('cen_metro_target'), texto('cen_metro_liquidacao')],
    mes: [texto('cen_mes_planta'), texto('cen_mes_target'), texto('cen_mes_liquidacao')],
  };
}

export function cenariosLivroPatch(form: CenariosLivroForm): Record<string, string | boolean | null> {
  const texto = (valor: string) => valor.trim() || null;
  return {
    cen_venda_planta: texto(form.venda[0]),
    cen_venda_target: texto(form.venda[1]),
    cen_venda_liquidacao: texto(form.venda[2]),
    cen_metro_planta: texto(form.metro[0]),
    cen_metro_target: texto(form.metro[1]),
    cen_metro_liquidacao: texto(form.metro[2]),
    cen_mes_planta: texto(form.mes[0]),
    cen_mes_target: texto(form.mes[1]),
    cen_mes_liquidacao: texto(form.mes[2]),
    cenarios_manual: form.manual === true,
  };
}

function moedaSlide(valor: string): string {
  const n = parseMoneyText(valor);
  if (n == null) return 'R$ 0';
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  }).format(n).replace(/\u00a0/g, ' ');
}

function metroSlide(valor: string): string {
  const n = parseNumeroPtBr(valor);
  if (n == null) return '0';
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(n).replace(/\u00a0/g, ' ');
}

function mesSlide(valor: string): string {
  const digitos = String(valor ?? '').match(/(\d+)/);
  return digitos ? `mês ${digitos[1]}` : 'mês 0';
}

/** Valores digitados no Book, no mesmo formato da tabela de cenários. */
export function cenariosParaApresentacao(form: CenariosLivroForm): CenariosPlanilha {
  return {
    vendaBruta: form.venda.map(moedaSlide) as TrioTexto,
    metroVendas: form.metro.map(metroSlide) as TrioTexto,
    mesVenda: form.mes.map(mesSlide) as TrioTexto,
  };
}

export function cenariosLivroIguais(a: CenariosLivroForm, b: CenariosLivroForm): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function cenariosLivroFromUnknown(venda: unknown, metro: unknown, mes: unknown, manual: unknown): CenariosLivroForm {
  return {
    manual: manual === true,
    venda: trio(venda),
    metro: trio(metro),
    mes: trio(mes),
  };
}
