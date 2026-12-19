import { useState, useRef } from 'react';
import { PROCESSING_GLOSSARY } from '../utils/formulaExplain';

/**
 * Compact (?) scientific help popover explaining What / When / Effect + optional live formula.
 */
export default function InfoTip({ topic, customInfo, size = 15 }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const btnRef = useRef(null);

  const info = customInfo || PROCESSING_GLOSSARY[topic];
  if (!info) return null;

  const showPopover = () => {
    if (!btnRef.current) return;
    const rect = btnRef.current.getBoundingClientRect();
    const cardW = 310;
    const cardH = 195;
    let left = rect.left + rect.width / 2 - cardW / 2;
    left = Math.max(10, Math.min(window.innerWidth - cardW - 10, left));
    let top = rect.bottom + 8;
    if (top + cardH > window.innerHeight - 10) {
      top = Math.max(10, rect.top - cardH - 8);
    }
    setPos({ top, left });
    setOpen(true);
  };

  return (
    <span className="q-infotip-wrap">
      <button
        ref={btnRef}
        type="button"
        className="q-infotip-btn"
        style={{ width: size, height: size, fontSize: Math.max(9, size - 5) }}
        onMouseEnter={showPopover}
        onMouseLeave={() => setOpen(false)}
        onClick={(e) => {
          e.stopPropagation();
          open ? setOpen(false) : showPopover();
        }}
        aria-label={`Explain ${info.title || topic}`}
      >
        ?
      </button>

      {open && (
        <div
          className="q-infotip-popover"
          style={{ top: pos.top, left: pos.left }}
          onMouseEnter={() => setOpen(true)}
          onMouseLeave={() => setOpen(false)}
        >
          {info.title && <div className="q-infotip-title">{info.title}</div>}
          {info.liveCalc && (
            <div className="q-infotip-calc">{info.liveCalc}</div>
          )}
          {info.what && (
            <div className="q-infotip-row">
              <strong>What it does:</strong> {info.what}
            </div>
          )}
          {info.when && (
            <div className="q-infotip-row">
              <strong>When to use:</strong> {info.when}
            </div>
          )}
          {info.effect && (
            <div className="q-infotip-row">
              <strong>Effect on data:</strong> {info.effect}
            </div>
          )}
        </div>
      )}
    </span>
  );
}
