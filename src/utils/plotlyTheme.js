/**
 * Theme-aware Plotly layout defaults for Qtegra Studio (Light & Dark modes)
 */
export function getPlotlyTheme(isDark) {
  return {
    paperBg: 'transparent',
    plotBg: isDark ? '#0f172a' : '#ffffff',
    fontColor: isDark ? '#94a3b8' : '#475569',
    titleColor: isDark ? '#e2e8f0' : '#0f172a',
    gridColor: isDark ? '#1e293b' : '#e2e8f0',
    zeroLineColor: isDark ? '#334155' : '#cbd5e1',
    legendBg: isDark ? 'rgba(15, 23, 42, 0.85)' : 'rgba(255, 255, 255, 0.9)',
    legendBorder: isDark ? '#334155' : '#cbd5e1',
    annotationBg: isDark ? 'rgba(15, 23, 42, 0.92)' : 'rgba(248, 250, 252, 0.95)',
    primaryBlue: isDark ? '#38bdf8' : '#0066b3',
    ciBandFill: isDark ? 'rgba(34, 197, 94, 0.16)' : 'rgba(34, 197, 94, 0.18)',
    ciBandLine: isDark ? 'rgba(34, 197, 94, 0.35)' : 'rgba(22, 163, 74, 0.35)',
    isBandFill: isDark ? 'rgba(34, 197, 94, 0.10)' : 'rgba(34, 197, 94, 0.10)',
    passColor: isDark ? '#4ade80' : '#15803d',
    warnColor: isDark ? '#fbbf24' : '#d97706',
    failColor: isDark ? '#f87171' : '#dc2626',
    unknownMarker: isDark ? '#fbbf24' : '#ea580c',
  };
}

export const RUN_PALETTE = [
  '#0066b3', '#0f766e', '#d97706', '#dc2626', '#7c3aed', '#0284c7', '#059669', '#db2777',
];
