import { supabase } from "./supabase";


// ========================================
// CLAIMS SERVICE CONFIGURATION
// ========================================

export const CLAIMS_PAGE_SIZE = 25;

const RUN_FIELDS = [
  "id",
  "document_id",
  "model",
  "status",
  "total_chunks",
  "next_chunk_index",
  "claim_count",
  "rejected_count",
  "duplicate_count",
  "limited_chunks",
  "source_truncated",
  "processing_seconds",
  "created_at",
  "completed_at"
].join(",");


// ========================================
// AUTHENTICATED API REQUESTS
// ========================================

async function getAccessToken() {

  const { data, error } =
    await supabase.auth.getSession();

  if (error || !data.session?.access_token) {

    throw new Error(
      "Please sign in to analyse documents."
    );

  }

  return data.session.access_token;

}


async function claimsRequest(
  path,
  method = "GET"
) {

  const token = await getAccessToken();

  let response;

  try {

    response = await fetch(
      `/api/claims${path}`,
      {
        method,

        headers: {
          Authorization: `Bearer ${token}`
        },

        cache: "no-store"
      }
    );

  } catch {

    throw new Error(
      "Connection lost. Refresh the saved analysis status before retrying."
    );

  }

  const data = await response.json().catch(
    () => null
  );

  if (!response.ok) {

    const error = new Error(

      typeof data?.detail === "string"

        ? data.detail

        : `Analysis request failed (${response.status}).`

    );

    error.status = response.status;

    throw error;

  }

  if (!data || typeof data !== "object") {

    throw new Error(
      "Invalid response from claims API."
    );

  }

  return data;

}


// ========================================
// START DOCUMENT ANALYSIS
// ========================================

export async function startAnalysis(documentId, reuseCached = true) {

  if (!documentId) {

    throw new Error("Document ID is required.");

  }

  return claimsRequest(

    `/start/${encodeURIComponent(documentId)}?extraction_version=4.0&reuse_cached=${reuseCached}`,

    "POST"

  );

}


// ========================================
// PROCESS NEXT DOCUMENT CHUNK
// ========================================

export async function processNextChunk(
  runId,
  expectedChunk
) {

  if (
    !runId ||
    !Number.isSafeInteger(expectedChunk) ||
    expectedChunk < 0
  ) {

    throw new Error(
      "Invalid analysis processing position."
    );

  }

  return claimsRequest(

    `/process/${encodeURIComponent(runId)}` +
    `?expected_chunk=${expectedChunk}`,

    "POST"

  );

}


// ========================================
// RETRIEVE SAVED ANALYSIS PROGRESS
// ========================================

export async function getAnalysisStatus(runId) {

  if (!runId) {

    throw new Error("Analysis run ID is required.");

  }

  return claimsRequest(

    `/status/${encodeURIComponent(runId)}`

  );

}


// ========================================
// NORMALIZE SAVED PROCESSING STATUS
// ========================================

export function normalizeRun(run) {

  const total = Number(run.total_chunks) || 0;

  const processed =
    Number(run.next_chunk_index) || 0;

  return {

    ...run,

    remaining_chunks: Math.max(
      0,
      total - processed
    ),

    progress_percent: total

      ? Math.min(
          100,
          Math.max(0, processed / total * 100)
        )

      : 0,

    can_resume:
      run.status === "processing" &&
      processed < total

  };

}


// ========================================
// PAGINATION
// ========================================

function pageRange(page) {

  if (
    !Number.isSafeInteger(page) ||
    page < 0
  ) {

    throw new Error("Invalid page number.");

  }

  const start = page * CLAIMS_PAGE_SIZE;

  const end = start + CLAIMS_PAGE_SIZE;

  if (!Number.isSafeInteger(end)) {

    throw new Error("Page limit exceeded.");

  }

  return { start, end };

}


function pageResult(data, page) {

  return {

    items: data.slice(0, CLAIMS_PAGE_SIZE),

    page,

    hasMore: data.length > CLAIMS_PAGE_SIZE

  };

}


// ========================================
// RETRIEVE DOCUMENT ANALYSIS HISTORY
// ========================================

export async function listAnalysisRuns(
  documentId,
  page = 0
) {

  if (!documentId) {

    throw new Error("Document ID is required.");

  }

  const { start, end } = pageRange(page);

  const { data, error } = await supabase

    .from("claim_extraction_runs")

    .select(RUN_FIELDS)

    .eq("document_id", documentId)

    .order("created_at", { ascending: false })

    .order("id", { ascending: false })

    .range(start, end);

  if (error) {

    throw new Error(
      "Unable to retrieve analysis history."
    );

  }

  return pageResult(
    (data || []).map(normalizeRun),
    page
  );

}


// ========================================
// RETRIEVE SAVED CLAIMS
// ========================================

export async function listClaims(
  runId,
  page = 0
) {

  if (!runId) {

    throw new Error("Analysis run ID is required.");

  }

  const { start, end } = pageRange(page);

  const { data, error } = await supabase

    .from("claims")

    .select(
      "id,run_id,document_id," +
      "claim_text,category,polarity," +
      "time_sensitive,temporal_context," +
      "validation_status,validation_reason," +
      "created_at"
    )

    .eq("run_id", runId)

    .order("created_at", { ascending: true })

    .order("id", { ascending: true })

    .range(start, end);

  if (error) {

    throw new Error(
      "Unable to retrieve saved claims."
    );

  }

  return pageResult(data || [], page);

}


// ========================================
// RETRIEVE SUPPORTING EVIDENCE
// ========================================

export async function listClaimEvidence(
  claimId,
  page = 0
) {

  if (!claimId) {

    throw new Error("Claim ID is required.");

  }

  const { start, end } = pageRange(page);

  const { data, error } = await supabase

    .from("claim_evidence")

    .select(
      "id,claim_id,document_id," +
      "segment_index,source_type,source_number," +
      "quotation,quotation_matched," +
      "start_offset,end_offset"
    )

    .eq("claim_id", claimId)

    .order("segment_index", { ascending: true })

    .order("start_offset", { ascending: true })

    .order("id", { ascending: true })

    .range(start, end);

  if (error) {

    throw new Error(
      "Unable to retrieve supporting evidence."
    );

  }

  return pageResult(data || [], page);

}


/* Persistent analysis queue */

async function queueRequest(runId, action = null, signal) {

    const token = await getAccessToken();

    const base =
        `/api/claims/jobs/${encodeURIComponent(runId)}`;

    const url = action
        ? `${base}/${action}`
        : base;

    const response = await fetch(url, {

        method: action ? "POST" : "GET",

        headers: {
            Authorization: `Bearer ${token}`
        },

        cache: "no-store",

        signal

    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {

        const error = new Error(
            typeof data?.detail === "string"
                ? data.detail
                : "Analysis queue request failed."
        );

        error.status = response.status;

        throw error;
    }

    if (!data?.run) {
        throw new Error("Invalid analysis queue response.");
    }

    return data;
}


export async function getAnalysisJob(runId, signal) {

    return queueRequest(runId, null, signal);
}


export async function enqueueAnalysis(runId) {

    return queueRequest(runId, "enqueue");
}


export async function pauseAnalysisJob(runId) {

    return queueRequest(runId, "pause");
}


export async function resumeAnalysisJob(runId) {

    return queueRequest(runId, "resume");
}


export async function listGlobalAnalysisJobs(details = false) {

    const active = supabase
        .from("claim_analysis_jobs")
        .select(
            "run_id,document_id,status,pause_requested,updated_at",
            { count: "exact", head: !details }
        )
        .in("status", ["queued", "running"])
        .order("updated_at", { ascending: false })
        .limit(20);

    const a = await active;

    if (a.error) throw a.error;

    if (!details) {
        return { activeCount: a.count || 0, items: [] };
    }

    const recent = await supabase
        .from("claim_analysis_jobs")
        .select("run_id,document_id,status,pause_requested,updated_at")
        .in("status", ["paused", "completed", "failed"])
        .order("updated_at", { ascending: false })
        .limit(10);

    if (recent.error) throw recent.error;

    const jobs = [...(a.data || []), ...(recent.data || [])];

    if (!jobs.length) {
        return { activeCount: a.count || 0, items: [] };
    }

    const [runs, documents] = await Promise.all([
        supabase
            .from("claim_extraction_runs")
            .select("id,status,claim_count,total_chunks,next_chunk_index,extraction_version")
            .in("id", jobs.map(j => j.run_id)),

        supabase
            .from("documents")
            .select("id,name")
            .in("id", [...new Set(jobs.map(j => j.document_id))])
    ]);

    if (runs.error) throw runs.error;
    if (documents.error) throw documents.error;

    const runMap = new Map(
        runs.data.map(r => [r.id, r])
    );

    const documentMap = new Map(
        documents.data.map(d => [d.id, d.name])
    );

    return {
        activeCount: a.count || 0,
        items: jobs
            .filter(j => runMap.has(j.run_id))
            .map(j => ({
                ...j,
                run: runMap.get(j.run_id),
                name: documentMap.get(j.document_id) || "Document"
            }))
    };
}
