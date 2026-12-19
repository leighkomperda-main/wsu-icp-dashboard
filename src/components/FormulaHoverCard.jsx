/**
 * Floating "Show My Math" Hover Card for Concentration Matrix Cells
 * Renders fixed near the hovered cell (clamped inside viewport, pointer-events: none).
 */
export default function FormulaHoverCard({ hoverState }) {
  if (!hoverState?.explanation) return null;
  const { x, y, explanation, delta } = hoverState;

  const cardW = 375;
  const cardH = 330;
  let left = x + 16;
  if (left + cardW > window.innerWidth - 12) left = Math.max(12, x - cardW - 16);
  let top = y + 14;
  if (top + cardH > window.innerHeight - 12) top = Math.max(12, window.innerHeight - cardH - 12);

  return (
    <div className="q-hover-card" style={{ left, top, width: cardW }}>
      <div className="q-hover-card-header">
        <span style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {explanation.title}
        </span>
        <span className="badge badge-blue">{explanation.finalDisplay}</span>
      </div>

      {delta && Math.abs(delta.deltaPct) >= 0.05 && (
        <div className="q-hover-delta-bar">
          <span>Impact vs Baseline:</span>
          <span style={{ fontWeight: 700 }}>
            {delta.before.toFixed(3)} → {delta.after.toFixed(3)}{' '}
            <span className={Math.abs(delta.deltaPct) > 10 ? 'text-warn' : 'text-pass'}>
              ({delta.deltaPct > 0 ? '+' : ''}{delta.deltaPct.toFixed(1)}%)
            </span>
          </span>
        </div>
      )}

      <div className="q-hover-steps">
        {explanation.steps.map(st => (
          <div key={st.stepNo} className={`q-hover-step ${st.active ? '' : 'dim'}`}>
            <div className="q-hover-step-top">
              <span className="q-hover-step-name">{st.stepNo}. {st.name}</span>
              <span className="q-hover-step-res">{st.result}</span>
            </div>
            <div className="q-hover-formula">{st.formula}</div>
            <div className="q-hover-sub">{st.substituted}</div>
          </div>
        ))}
      </div>

      <div className="q-hover-footer">
        Click cell to inspect &amp; jump to any source value in the Inspector below
      </div>
    </div>
  );
}
