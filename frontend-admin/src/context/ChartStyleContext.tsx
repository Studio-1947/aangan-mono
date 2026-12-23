import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

/** How charts over time are drawn across the console: columns (the navbar switch was removed). */
export type ChartStyle = 'bar' | 'line';

const STORAGE_KEY = 'aangan_admin_chart_style';

// The navbar switch was removed: charts are columns everywhere. A saved "line" choice is ignored.
function initial(): ChartStyle {
  return 'bar';
}

type Ctx = { chartStyle: ChartStyle; setChartStyle: (s: ChartStyle) => void };
const ChartCtx = createContext<Ctx | null>(null);

export function ChartStyleProvider({ children }: { children: React.ReactNode }) {
  const [chartStyle, setState] = useState<ChartStyle>(initial);
  const setChartStyle = useCallback((s: ChartStyle) => {
    setState(s);
    try { window.localStorage.setItem(STORAGE_KEY, s); } catch { /* applied, not saved */ }
  }, []);
  const value = useMemo(() => ({ chartStyle, setChartStyle }), [chartStyle, setChartStyle]);
  return <ChartCtx.Provider value={value}>{children}</ChartCtx.Provider>;
}

export function useChartStyle(): Ctx {
  const v = useContext(ChartCtx);
  if (!v) throw new Error('useChartStyle must be used inside ChartStyleProvider');
  return v;
}
