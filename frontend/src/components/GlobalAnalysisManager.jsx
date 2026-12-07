
import { useEffect, useState } from "react";
import {
    Activity, X, Pause, Play, FileText
} from "lucide-react";

import {
    listGlobalAnalysisJobs,
    pauseAnalysisJob,
    resumeAnalysisJob
} from "../lib/claimsService.js";

import "./GlobalAnalysisManager.css";

export default function GlobalAnalysisManager() {

    const [open, setOpen] = useState(false);
    const [data, setData] = useState({
        activeCount: 0,
        items: []
    });

    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [revision, setRevision] = useState(0);

    useEffect(() => {

        let disposed = false;
        let timer;

        async function refresh() {
            try {
                const result = await listGlobalAnalysisJobs(open);

                if (!disposed) {
                    setData(result);
                    setError("");
                }

            } catch {
                if (!disposed) {
                    setError("Unable to refresh analysis jobs.");
                }

            } finally {
                if (!disposed) {
                    timer = setTimeout(
                        refresh, open ? 5000 : 10000
                    );
                }
            }
        }

        refresh();

        return () => {
            disposed = true;
            clearTimeout(timer);
        };

    }, [open, revision]);

    async function control(job, pause) {

        if (busy) return;

        setBusy(true);
        setError("");

        try {

            if (pause) {
                await pauseAnalysisJob(job.run_id);
            } else {
                await resumeAnalysisJob(job.run_id);
            }

            setRevision(v => v + 1);

        } catch (err) {
            setError(err.message || "Unable to update job.");
        } finally {
            setBusy(false);
        }
    }

    const labels = {
        queued: "Waiting for processing turn",
        running: "Analysing in background",
        paused: "Paused",
        completed: "Completed",
        failed: "Needs retry"
    };

    return (
        <aside className="vam-root">

            {open && (
                <section className="vam-panel"
                         aria-label="Analysis Manager">

                    <header className="vam-header">
                        <Activity size={19} />
                        <strong>Analysis Manager</strong>
                        <button
                            onClick={() => setOpen(false)}
                            aria-label="Close analysis manager"
                        >
                            <X size={17} />
                        </button>
                    </header>

                    <p className="vam-muted">
                        {data.activeCount} active or queued analyses
                    </p>

                    {error && (
                        <p role="alert" className="vam-error">
                            {error}
                        </p>
                    )}

                    {!data.items.length && (
                        <p className="vam-muted">
                            No analysis jobs to display.
                        </p>
                    )}

                    {data.items.map(job => {

                        const run = job.run;

                        const progress = Math.min(100, Math.max(
                            0,
                            run.total_chunks
                                ? run.next_chunk_index /
                                  run.total_chunks * 100
                                : 0
                        ));

                        const active =
                            ["queued", "running"].includes(job.status);

                        const label = job.pause_requested
                            ? "Pausing after current chunk"
                            : run.status === "partial"
                                ? "Completed with limitations"
                                : labels[job.status] || job.status;

                        return (
                            <article className="vam-job" key={job.run_id}>

                                <div className="vam-job-name">
                                    <FileText size={17} />
                                    <strong>{job.name}</strong>
                                    <span>{Math.round(progress)}%</span>
                                </div>

                                <p className="vam-muted">{label}</p>

                                <progress
                                    value={progress}
                                    max={100}
                                    aria-label="Analysis progress"
                                />

                                <div className="vam-footer">

                                    <span>
                                        {run.next_chunk_index}/{run.total_chunks}
                                        {" chunks · "}
                                        {run.claim_count} claims
                                    </span>

                                    {run.status === "processing" && (
                                        <button
                                            disabled={busy || job.pause_requested}
                                            onClick={() => control(job, active)}
                                            aria-label={active ? "Pause analysis" : "Resume analysis"}
                                        >
                                            {active
                                                ? <Pause size={15} />
                                                : <Play size={15} />}
                                        </button>
                                    )}
                                </div>

                            </article>
                        );
                    })}

                    <p className="vam-muted">
                        Showing up to 20 active and 10 recent jobs.
                        Closing this panel does not stop processing.
                    </p>

                </section>
            )}

            <button
                className="vam-toggle"
                onClick={() => setOpen(v => !v)}
                aria-expanded={open}
            >
                <Activity size={18} />
                Analysis Manager
                <span>{data.activeCount}</span>
            </button>

        </aside>
    );
}
