'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getMonthLabel } from '@/hooks/useFechamentoBoneDay';
import { MES_INICIO_REGRA_METAS } from '@/lib/carometro/fechamento-scores';
import type { HistoricoBoneDay } from '@/lib/carometro/historico-bone-day';

export type AreaOpcao = { id: string; nome: string };

function mesAtual(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

/** Meses com histórico: do mês atual para trás, até o início da regra vigente. */
export function getMesesHistorico(): { value: string; label: string }[] {
  const meses: { value: string; label: string }[] = [];
  const now = new Date();
  for (let i = 0; i < 24; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    if (value < MES_INICIO_REGRA_METAS) break;
    meses.push({ value, label: getMonthLabel(value) });
  }
  return meses;
}

type Resposta = {
  areas?: AreaOpcao[];
  areaPadraoId?: string | null;
  historico?: HistoricoBoneDay | null;
  error?: string;
};

/**
 * Histórico do Boné Day de uma área no mês (rota /api/carometro/historico-bone-day).
 * A rota só responde a quem está na lista de acesso; para os demais, `semAcesso` fica true.
 */
export function useHistoricoBoneDay() {
  const mesInicial = useMemo(() => {
    const atual = mesAtual();
    return atual < MES_INICIO_REGRA_METAS ? MES_INICIO_REGRA_METAS : atual;
  }, []);
  const [mes, setMes] = useState(mesInicial);
  const [areaId, setAreaId] = useState<string | null>(null);
  const [areas, setAreas] = useState<AreaOpcao[]>([]);
  const [historico, setHistorico] = useState<HistoricoBoneDay | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [semAcesso, setSemAcesso] = useState(false);
  const pedidoAtual = useRef(0);

  const carregar = useCallback(async () => {
    const pedido = ++pedidoAtual.current;
    setIsLoading(true);
    setError(null);
    let aguardandoArea = false;
    try {
      const params = new URLSearchParams({ mes });
      if (areaId) params.set('area_id', areaId);
      const res = await fetch(`/api/carometro/historico-bone-day?${params.toString()}`, { cache: 'no-store' });
      const json = (await res.json().catch(() => null)) as Resposta | null;
      if (pedido !== pedidoAtual.current) return; // chegou uma consulta mais nova

      if (res.status === 401 || res.status === 403) {
        setSemAcesso(true);
        setHistorico(null);
        return;
      }
      if (!res.ok || !json) throw new Error(json?.error ?? 'Não foi possível carregar o histórico');

      setAreas(json.areas ?? []);
      if (!areaId) {
        // Primeira carga: a rota sugere a área de quem está consultando
        if (json.areaPadraoId) {
          aguardandoArea = true; // a troca de área dispara a consulta do histórico
          setAreaId(json.areaPadraoId);
          return;
        }
        setHistorico(null);
        return;
      }
      setHistorico(json.historico ?? null);
    } catch (e) {
      if (pedido !== pedidoAtual.current) return;
      setError(e instanceof Error ? e.message : String(e));
      setHistorico(null);
    } finally {
      if (pedido === pedidoAtual.current && !aguardandoArea) setIsLoading(false);
    }
  }, [mes, areaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  return { mes, setMes, areaId, setAreaId, areas, historico, isLoading, error, semAcesso };
}
