import ClaimsViewer from "./ClaimsViewer";
import { useState, useRef, useEffect } from "react";

import {
  Brain,
  Play,
  Pause,
  ChevronDown,
  RefreshCw,
  ShieldCheck
} from "lucide-react";

import {
  startAnalysis,
  listAnalysisRuns,
  getAnalysisJob,
  enqueueAnalysis,
  pauseAnalysisJob,
  resumeAnalysisJob
} from "../lib/claimsService.js";

import "./ClaimAnalysisActions.css";


export default function ClaimAnalysisActions({ item }) {

  const [open, setOpen] = useState(false);

  const [viewerOpen, setViewerOpen] = useState(false);

  const [run, setRun] = useState(null);

  const [loaded, setLoaded] = useState(false);

  const [busy, setBusy] = useState(false);

  const [error, setError] = useState("");
  const [cacheNotice, setCacheNotice] = useState("");



  const [job, setJob] = useState(null);

  const lock = useRef(false);
  const mounted = useRef(true);
  const revision = useRef(0);

  const running =
    run?.status === "processing" &&
    ["queued", "running"].includes(job?.status);

  const pausing =
    running && Boolean(job?.pause_requested);

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  function applyState(state) {
    if (!mounted.current) return;

    setRun(state.run);
    setJob(state.job);
    setLoaded(true);
  }

  async function perform(action) {
    if (lock.current) return;

    lock.current = true;
    revision.current += 1;

    setBusy(true);
    setError("");

    try {
      await action();
    } catch (err) {
      if (mounted.current) {
        setError(
          (err.message || "Analysis request failed.") +
          " Refresh status before retrying."
        );
      }
    } finally {
      lock.current = false;

      if (mounted.current) {
        setBusy(false);
      }
    }
  }

  async function refresh() {
    await perform(async () => {
      const history = await listAnalysisRuns(item.id);
      const latest = history.items[0];

      if (!latest) {
        if (mounted.current) {
          setRun(null);
          setJob(null);
          setLoaded(true);
        }
        return;
      }

      const state = await getAnalysisJob(latest.id);
      applyState(state);
    });
  }

  function togglePanel() {
    const next = !open;
    setOpen(next);

    if (next) refresh();
  }

  async function handleStart(reuseCached = true) {
    if (!loaded) return;

    await perform(async () => {
      const history = await listAnalysisRuns(item.id);
      const latest = history.items[0];

      if (latest?.status === "processing") {
        const state = await getAnalysisJob(latest.id);

        if (state.job) {
          applyState(state);
          return;
        }

        applyState(await enqueueAnalysis(latest.id));
        return;
      }

      setCacheNotice("");

      const created = await startAnalysis(
        item.id,
        reuseCached
      );

      if (created.status === "completed") {

        applyState({
          run: created,
          job: null
        });

        if (mounted.current) {
          setCacheNotice(
            created.cache_hit
              ? "Compatible saved analysis reused. No AI inference required."
              : "Analysis already completed."
          );
        }

        return;
      }

      if (mounted.current) {
        setRun(created);
        setJob(null);
      }

      // Submit even if the user navigates elsewhere
      // while the document is being prepared.
      const state = await enqueueAnalysis(created.id);
      applyState(state);
    });
  }

  async function handlePause() {
    if (!run?.id) return;

    await perform(async () => {
      applyState(await pauseAnalysisJob(run.id));
    });
  }

  async function handleResume() {
    if (!run?.id) return;

    await perform(async () => {
      applyState(await resumeAnalysisJob(run.id));
    });
  }

  // Polling only retrieves progress.
  // It never performs AI inference.
  useEffect(() => {
    if (!open || !run?.id ||
        run.status !== "processing") {
      return;
    }

    let cancelled = false;
    let timer;

    const controller = new AbortController();

    async function poll() {
      const version = revision.current;

      try {
        if (!lock.current) {
          const state = await getAnalysisJob(
            run.id,
            controller.signal
          );

          if (
            !cancelled &&
            !lock.current &&
            version === revision.current
          ) {
            applyState(state);

            setError(previous =>
              previous.startsWith("Status refresh failed:")
                ? ""
                : previous
            );
          }
        }
      } catch (err) {
        if (
          !cancelled &&
          !lock.current &&
          version === revision.current
        ) {
          setError(
            "Status refresh failed: " +
            (err.message || "Connection unavailable.")
          );
        }
      } finally {
        if (!cancelled) {
          timer = setTimeout(poll, 5000);
        }
      }
    }

    timer = setTimeout(poll, 5000);

    return () => {
      cancelled = true;
      controller.abort();
      clearTimeout(timer);
    };

  }, [open, run?.id, run?.status]);

  const labels = {

    processing: "Ready to continue",

    completed: "Completed",

    partial: "Completed with limitations",

    failed: "Failed"

  };


  const jobLabels = {
    queued: "Waiting for processing turn",
    running: "Analysing in background",
    paused: "Paused",
    failed: "Worker stopped - resume to retry"
  };

  const statusLabel = pausing
    ? "Pausing after current chunk"
    : run?.status === "processing" && job
      ? jobLabels[job.status] || job.status
      : labels[run?.status] || run?.status;

  const progress = Math.min(

    100,

    Math.max(0, Number(run?.progress_percent) || 0)

  );


  return (

    <div className="verity-claim-control">

      <button
        type="button"
        className="verity-claim-toggle"
        onClick={togglePanel}
        aria-expanded={open}
      >

        <Brain size={16} />

        <span>AI Analysis</span>

        <ChevronDown
          size={15}
          className={open ? "verity-chevron-open" : ""}
        />

      </button>


      {open && (

        <section className="verity-claim-panel">

          <div className="verity-claim-heading">

            <Brain size={18} />

            <strong>Document Intelligence</strong>

            <button
              type="button"
              className="verity-claim-refresh"
              onClick={refresh}
              disabled={busy}
              aria-label="Refresh analysis status"
              title="Refresh analysis status"
            >
              <RefreshCw
                size={15}
                className={busy ? "verity-spin" : ""}
              />
            </button>

          </div>


          {busy && (

            <p role="status" className="verity-claim-muted">

              {"Updating analysis status..."}

            </p>

          )}


          {error && (

            <p role="alert" className="verity-claim-error">

              {error}

            </p>

          )}


          {run && (

            <>

              <div className="verity-claim-status">

                <span>
      {statusLabel}
    </span>

                <strong>{progress.toFixed(0)}%</strong>

              </div>


              <progress
                className="verity-claim-progress"
                value={progress}
                max={100}
                aria-label="Analysis progress"
              />


              <div className="verity-claim-stats">

                <div>

                  <strong>{run.claim_count}</strong>

                  <span>Claims</span>

                </div>

                <div>

                  <strong>
                    {run.next_chunk_index}/{run.total_chunks}
                  </strong>

                  <span>Chunks</span>

                </div>

                <div>

                  <strong>{run.rejected_count}</strong>

                  <span>Rejected</span>

                </div>

              </div>


              {(run.source_truncated ||
                run.limited_chunks?.length > 0 ||
                run.rejected_count > 0) && (

                <p className="verity-claim-warning">

                  Analysis has source or coverage limitations.

                </p>

              )}


              <p className="verity-claim-muted">

                <ShieldCheck size={14} />

                Saved progress · {run.model} · Engine {run.extraction_version || "—"}

              </p>

            </>

          )}


          {loaded && !run && !busy && (

            <p className="verity-claim-muted">

              No AI analysis has been created yet.

            </p>

          )}


          {loaded && run?.status !== "processing" && (

            <button
              type="button"
              className="verity-claim-start"
              disabled={busy}
              onClick={() => handleStart(true)}
            >

              <Brain size={16} />

              {run ? "Analyse / Reuse Saved Analysis" : "Analyse Document"}

            </button>

          )}




          {cacheNotice && (
            <p role="status" className="verity-claim-muted">
              <ShieldCheck size={14} />
              {cacheNotice}
            </p>
          )}

          {loaded && run &&
            run.status !== "processing" && (

            <button
              type="button"
              className="verity-claim-start"
              disabled={busy}
              onClick={() => handleStart(false)}
            >
              <RefreshCw size={16} />
              Run Fresh Analysis
            </button>

          )}

          {run && run.claim_count > 0 && (

            <button
              type="button"
              className="verity-view-claims"
              onClick={() => setViewerOpen(true)}
            >
              View Extracted Claims ({run.claim_count})
            </button>

          )}

          {viewerOpen && run && (

            <ClaimsViewer
              key={run.id}
              run={run}
              onClose={() => setViewerOpen(false)}
            />

          )}

          {running && (

            <button
              type="button"
              className="verity-claim-pause"
              onClick={handlePause}
              disabled={busy || pausing}
            >

              <Pause size={16} />

              {pausing
                ? "Finishing current chunk..."
                : "Pause Analysis"}

            </button>

          )}


          {loaded && !running && run?.can_resume && (

            <button
              type="button"
              className="verity-claim-start"
              onClick={handleResume}
              disabled={busy}
            >

              <Play size={16} />

              Resume Analysis

            </button>

          )}


          {run?.status === "processing" && (

            <p className="verity-claim-muted">

              {job?.status === "running"
                ? `Processing chunk ${run.next_chunk_index + 1} of ${run.total_chunks}`
                : job?.status === "queued"
                  ? "Queued for the next available turn."
                  : "Saved progress is ready to resume."}

              {running && " You can leave this page."}

            </p>

          )}

        </section>

      )}

    </div>

  );

}
