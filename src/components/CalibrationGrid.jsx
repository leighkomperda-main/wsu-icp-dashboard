import { useState, useMemo } from 'react';
import CalibrationMiniPlot from './CalibrationMiniPlot';
import '../styles/CalibrationGrid.css';

export default function CalibrationGrid({ run }) {
    const [selectedAnalytes, setSelectedAnalytes] = useState([]);

    // Auto-populate first 3 analytes when run changes
    const defaultAnalytes = useMemo(() => {
        if (!run?.analytes?.length) return [];
        return run.analytes.slice(0, Math.min(3, run.analytes.length));
    }, [run]);

    const activeAnalytes = selectedAnalytes.length > 0 ? selectedAnalytes : defaultAnalytes;

    const toggleAnalyte = (iso) => {
        setSelectedAnalytes(prev => {
            if (prev.includes(iso)) return prev.filter(a => a !== iso);
            if (prev.length >= 6) return prev; // max 6 panels
            return [...prev, iso];
        });
    };

    const addAll = () => setSelectedAnalytes(run?.analytes?.slice(0, 6) ?? []);
    const clearAll = () => setSelectedAnalytes([]);

    if (!run) return (
        <div className="empty-state" style={{ padding: '2rem' }}>
            <p>Load a file to view calibration curves</p>
        </div>
    );

    if (!run.standards?.length) return (
        <div className="empty-state" style={{ padding: '2rem' }}>
            <p>No calibration standards found in this run</p>
        </div>
    );

    const cols = activeAnalytes.length <= 1 ? 1
        : activeAnalytes.length <= 2 ? 2
            : activeAnalytes.length <= 4 ? 2
                : 3;

    return (
        <div className="cal-grid-container">
            {/* Analyte Picker Toolbar */}
            <div className="cal-grid-toolbar">
                <span className="text-muted" style={{ fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                    Select analytes (max 6):
                </span>
                <div className="analyte-tags">
                    {run.analytes.map(iso => (
                        <button
                            key={iso}
                            className={`analyte-tag ${activeAnalytes.includes(iso) ? 'active' : ''}`}
                            onClick={() => toggleAnalyte(iso)}
                        >
                            {iso}
                        </button>
                    ))}
                </div>
                <div className="flex gap-2">
                    <button className="btn btn-ghost btn-sm" onClick={addAll}>All</button>
                    <button className="btn btn-ghost btn-sm" onClick={clearAll}>Clear</button>
                </div>
            </div>

            {/* Grid of mini plots */}
            {activeAnalytes.length === 0 ? (
                <div className="empty-state" style={{ padding: '2rem' }}>
                    <p>Select one or more analytes above to show calibration curves</p>
                </div>
            ) : (
                <div
                    className="cal-mini-grid"
                    style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}
                >
                    {activeAnalytes.map(iso => (
                        <CalibrationMiniPlot
                            key={iso}
                            run={run}
                            isotope={iso}
                            onRemove={() => toggleAnalyte(iso)}
                        />
                    ))}
                </div>
            )}
        </div>
    );
}
