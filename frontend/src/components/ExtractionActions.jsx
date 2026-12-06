
import React, {
  useState,
  useEffect,
  useRef
} from 'react';

import {
  ScanText,
  LoaderCircle,
  CheckCircle2,
  AlertCircle,
  Clock,
  RefreshCw
} from 'lucide-react';

import {
  getExtractionStatus,
  processDocument
} from '../lib/extractionService.js';

import './ExtractionActions.css';
import ExtractedTextViewer from './ExtractedTextViewer.jsx';


// ========================================
// EXTRACTION COMPONENT
// ========================================

export default function ExtractionActions({
  item
}) {

  const [record, setRecord] = useState(null);

  const [loading, setLoading] = useState(true);

  const [processing, setProcessing] =
    useState(false);

  const [error, setError] = useState('');

  const [retryCount, setRetryCount] =
    useState(0);

  const processingLock = useRef(false);


// ========================================
// LOAD SAVED EXTRACTION STATUS
// ========================================

  useEffect(() => {

    let active = true;

    async function loadStatus() {

      setLoading(true);
      setError('');

      try {

        const result = await getExtractionStatus(
          item.id
        );

        if (active) {
          setRecord(result);
        }

      } catch (error) {

        if (active) {

          setError(
            error.message ||
            'Unable to load extraction status.'
          );

        }

      } finally {

        if (active) {
          setLoading(false);
        }

      }

    }

    loadStatus();

    return () => {
      active = false;
    };

  }, [item.id, retryCount]);


// ========================================
// EXTRACT DOCUMENT TEXT
// ========================================

  async function handleExtract() {

    if (processingLock.current || loading) {
      return;
    }

    if (record?.status === 'completed') {

      const confirmed = window.confirm(

        'Extract this document again? ' +
        'The existing extraction result will be replaced.'

      );

      if (!confirmed) return;

    }

    processingLock.current = true;

    setProcessing(true);
    setError('');

    try {

      const result = await processDocument(
        item.id
      );

      setRecord(result);

    } catch (error) {

      setError(
        error.message ||
        'Document extraction failed.'
      );

    } finally {

      setProcessing(false);

      processingLock.current = false;

    }

  }


// ========================================
// FORMAT CHARACTER COUNT
// ========================================

  function formatCount(value) {

    return Number(
      value || 0
    ).toLocaleString();

  }


// ========================================
// EXTRACTION INTERFACE
// ========================================

  return (

    <div className="extraction-actions">

      <div className="extraction-toolbar">

        <button

          type="button"

          className="extraction-button"

          disabled={loading || processing}

          onClick={handleExtract}

        >

          {processing ? (

            <LoaderCircle
              size={16}
              className="extraction-spinner"
            />

          ) : record?.status === 'completed' ? (

            <RefreshCw size={16} />

          ) : (

            <ScanText size={16} />

          )}

          <span>

            {processing

              ? 'Extracting text...'

              : record?.status === 'completed'

                ? 'Extract again'

                : 'Extract Text'

            }

          </span>

        </button>

      </div>



      {!loading &&
        !processing &&
        record?.status === 'completed' && (

          <ExtractedTextViewer item={item} />

      )}

      {/* LOADING STATUS */}

      {loading && (

        <div className="extraction-status">

          <LoaderCircle
            size={14}
            className="extraction-spinner"
          />

          Loading extraction status...

        </div>

      )}


      {/* PROCESSING STATUS */}

      {processing && (

        <div
          className="extraction-status extraction-processing"
          role="status"
        >

          <LoaderCircle
            size={15}
            className="extraction-spinner"
          />

          Reading document contents...

        </div>

      )}


      {/* NOT PROCESSED */}

      {!loading &&
        !processing &&
        !record &&
        !error && (

          <div className="extraction-status">

            <Clock size={14} />

            Not processed

          </div>

      )}


      {/* COMPLETED */}

      {!loading &&
        !processing &&
        record?.status === 'completed' && (

          <div className="extraction-result extraction-completed">

            <div className="extraction-status">

              <CheckCircle2 size={15} />

              Extraction completed

            </div>

            <p>

              {formatCount(record.character_count)}
              {' characters'}

              {record.segment_count !== undefined && (

                <>
                  {' · '}
                  {formatCount(record.segment_count)}
                  {' segments'}
                </>

              )}

            </p>

            {record.truncated && (

              <p className="extraction-warning">

                Extraction limit reached.
                Some text may be missing.

              </p>

            )}

          </div>

      )}


      {/* NO EXTRACTABLE TEXT */}

      {!loading &&
        !processing &&
        record?.status === 'no_text' && (

          <div className="extraction-result extraction-no-text">

            <div className="extraction-status">

              <AlertCircle size={15} />

              No extractable text

            </div>

            <p>

              {record.error_message ||
                'This document may require OCR.'}

            </p>

          </div>

      )}


      {/* FAILED EXTRACTION */}

      {!loading &&
        !processing &&
        record?.status === 'failed' && (

          <div className="extraction-result extraction-failed">

            <div className="extraction-status">

              <AlertCircle size={15} />

              Extraction failed

            </div>

            <p>

              {record.error_message ||
                'Unable to extract document contents.'}

            </p>

          </div>

      )}


      {/* CONNECTION ERRORS */}

      {error && (

        <div
          className="extraction-result extraction-failed"
          role="alert"
        >

          <div className="extraction-status">

            <AlertCircle size={15} />

            Request failed

          </div>

          <p>{error}</p>

          <button

            type="button"

            className="extraction-retry"

            disabled={processing || loading}

            onClick={() =>
              setRetryCount(previous => previous + 1)
            }

          >

            <RefreshCw size={13} />

            Refresh status

          </button>

        </div>

      )}

    </div>

  );

}
