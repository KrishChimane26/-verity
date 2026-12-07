import { useEffect, useRef, useState } from "react";

import {
  Brain,
  ShieldCheck,
  AlertCircle,
  Clock,
  FileSearch,
  X
} from "lucide-react";

import {
  listClaims,
  listClaimEvidence
} from "../lib/claimsService.js";

import "./ClaimsViewer.css";


function Evidence({ claimId }) {

  const [page, setPage] = useState(0);

  const [result, setResult] = useState(null);

  const [error, setError] = useState("");

  useEffect(() => {

    let active = true;

    setResult(null);
    setError("");

    listClaimEvidence(claimId, page)

      .then(data => {
        if (active) setResult(data);
      })

      .catch(err => {
        if (active) setError(err.message);
      });

    return () => { active = false; };

  }, [claimId, page]);


  return (

    <div className="vc-evidence">

      <strong>Supporting evidence</strong>

      {error && <p role="alert">{error}</p>}

      {!result && !error && <p>Loading evidence...</p>}

      {result?.items.length === 0 && (
        <p>No saved evidence found.</p>
      )}

      {result?.items.map(item => (

        <div key={item.id} className="vc-quotation">

          <small>
            {item.source_type} {item.source_number}
          </small>

          <blockquote>{item.quotation}</blockquote>

          <small>
            {item.quotation_matched
              ? "Exact quotation matched"
              : "Quotation not matched"}
          </small>

        </div>

      ))}

      {result && (

        <div className="vc-pagination">

          <button
            disabled={page === 0}
            onClick={() => setPage(p => p - 1)}
          >
            Previous
          </button>

          <button
            disabled={!result.hasMore}
            onClick={() => setPage(p => p + 1)}
          >
            Next
          </button>

        </div>

      )}

    </div>

  );

}


export default function ClaimsViewer({ run, onClose }) {

  const dialog = useRef(null);

  const [page, setPage] = useState(0);

  const [result, setResult] = useState(null);

  const [error, setError] = useState("");

  const [selected, setSelected] = useState(null);


  useEffect(() => {

    if (dialog.current && !dialog.current.open) {
      dialog.current.showModal();
    }

  }, []);


  useEffect(() => {

    let active = true;

    setResult(null);
    setError("");
    setSelected(null);

    listClaims(run.id, page)

      .then(data => {
        if (active) setResult(data);
      })

      .catch(err => {
        if (active) setError(err.message);
      });

    return () => { active = false; };

  }, [run.id, run.claim_count, page]);


  return (

    <dialog
      ref={dialog}
      className="vc-dialog"
      onClose={onClose}
      aria-labelledby="vc-title"
    >

      <header className="vc-header">

        <Brain size={26} />

        <div>
          <h2 id="vc-title">Document Intelligence</h2>
          <small>{run.model} - Analysis results</small>
        </div>

        <button
          onClick={() => dialog.current.close()}
          aria-label="Close claims viewer"
        >
          <X size={20} />
        </button>

      </header>


      <div className="vc-stats">

        <div>
          <strong>{run.claim_count}</strong>
          <small>Saved claims</small>
        </div>

        <div>
          <strong>{run.rejected_count}</strong>
          <small>Rejected candidates</small>
        </div>

        <div>
          <strong>
            {Math.round(run.progress_percent || 0)}%
          </strong>
          <small>Progress</small>
        </div>

      </div>


      <div className="vc-notice">

        <AlertCircle size={19} />

        <span>
          Source matching is not factual verification.
          Incorrect, outdated and partially accurate
          claims will be identified by the fact-checking engine.
        </span>

      </div>


      <h3>Extracted claims ({run.claim_count})</h3>

      {error && <p role="alert">{error}</p>}

      {!result && !error && <p>Loading claims...</p>}

      {result?.items.length === 0 && (
        <p>No claims on this page.</p>
      )}

      {result?.items.map((claim, index) => (

        <article key={claim.id} className="vc-claim">

          <div className="vc-claim-top">

            <small>
              CLAIM {page * 25 + index + 1}
            </small>

            {claim.validation_status === "source_matched" ? (

              <span className="vc-matched">
                <ShieldCheck size={15} />
                Source matched
              </span>

            ) : (

              <span className="vc-warning">
                <AlertCircle size={15} />
                {claim.validation_status === "requires_review"
                  ? "Context requires review"
                  : claim.validation_status}
              </span>

            )}

          </div>

          <p className="vc-claim-text">
            {claim.claim_text}
          </p>

          <div className="vc-tags">

            <span>{claim.category}</span>

            <span>{claim.polarity}</span>

            <span>Fact-check pending</span>

          </div>

          {claim.time_sensitive && (

            <p className="vc-warning">

              <Clock size={15} />

              Potentially time-sensitive information

            </p>

          )}

          <button
            className="vc-evidence-button"
            aria-expanded={selected === claim.id}
            onClick={() => setSelected(
              selected === claim.id ? null : claim.id
            )}
          >

            <FileSearch size={16} />

            {selected === claim.id
              ? "Hide supporting evidence"
              : "View supporting evidence"}

          </button>

          {selected === claim.id && (
            <Evidence key={claim.id} claimId={claim.id} />
          )}

        </article>

      ))}


      <footer className="vc-pagination">

        <button
          disabled={page === 0 || !result}
          onClick={() => setPage(p => p - 1)}
        >
          Previous
        </button>

        <span>Page {page + 1}</span>

        <button
          disabled={!result?.hasMore}
          onClick={() => setPage(p => p + 1)}
        >
          Next
        </button>

      </footer>

    </dialog>

  );

}
