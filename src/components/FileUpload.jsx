import { useState, useCallback } from 'react';
import '../styles/FileUpload.css';
import { parseFile } from '../parsers/icpParser';

export default function FileUpload({ onRunsLoaded }) {
    const [dragging, setDragging] = useState(false);
    const [parsing, setParsing] = useState(false);
    const [errors, setErrors] = useState([]);

    const handleFiles = useCallback(async (files) => {
        const supported = Array.from(files).filter(f =>
            /\.(xml|xlsx|xls|csv)$/i.test(f.name)
        );
        if (!supported.length) {
            setErrors(['No supported files found. Please upload .xml, .xlsx, .xls, or .csv files.']);
            return;
        }

        setParsing(true);
        setErrors([]);
        const runs = [];
        const errs = [];

        for (const file of supported) {
            try {
                const run = await parseFile(file);
                runs.push(run);
            } catch (e) {
                errs.push(`${file.name}: ${e.message}`);
            }
        }

        setParsing(false);
        if (errs.length) setErrors(errs);
        if (runs.length) onRunsLoaded(runs);
    }, [onRunsLoaded]);

    const onDrop = useCallback((e) => {
        e.preventDefault();
        setDragging(false);
        handleFiles(e.dataTransfer.files);
    }, [handleFiles]);

    const onDragOver = (e) => { e.preventDefault(); setDragging(true); };
    const onDragLeave = () => setDragging(false);

    const onInputChange = (e) => handleFiles(e.target.files);

    return (
        <div
            className={`upload-zone ${dragging ? 'dragging' : ''} ${parsing ? 'parsing' : ''}`}
            onDrop={onDrop}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
        >
            <div className="upload-icon">
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
                    <polyline points="17 8 12 3 7 8" />
                    <line x1="12" y1="3" x2="12" y2="15" />
                </svg>
            </div>

            {parsing ? (
                <div className="upload-parsing">
                    <div className="spinner" />
                    <p>Parsing files…</p>
                </div>
            ) : (
                <>
                    <h3>Drop Qtegra export files here</h3>
                    <p className="text-secondary">or click to browse</p>
                    <div className="upload-formats">
                        {['.xml', '.xlsx', '.xls', '.csv'].map(ext => (
                            <span key={ext} className="badge badge-gray">{ext}</span>
                        ))}
                    </div>
                    <label className="btn btn-primary btn-lg upload-btn">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M14.5 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V7.5L14.5 2z" />
                            <polyline points="14 2 14 8 20 8" />
                        </svg>
                        Choose Files
                        <input
                            type="file"
                            accept=".xml,.xlsx,.xls,.csv"
                            multiple
                            onChange={onInputChange}
                            style={{ display: 'none' }}
                        />
                    </label>
                </>
            )}

            {errors.length > 0 && (
                <div className="upload-errors">
                    {errors.map((e, i) => (
                        <div key={i} className="upload-error">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
                            </svg>
                            {e}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
