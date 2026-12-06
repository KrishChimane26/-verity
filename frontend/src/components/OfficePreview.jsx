
import React, {
  useState,
  useEffect,
  useRef
} from 'react';

import {
  Eye,
  X,
  LoaderCircle,
  ExternalLink,
  Download,
  FileText
} from 'lucide-react';

import { supabase } from '../lib/supabase.js';

import './OfficePreview.css';


// ========================================
// OFFICE PREVIEW DIALOG
// ========================================

function OfficePreviewDialog({
  item,
  pdf,
  onClose
}) {

  const dialogRef = useRef(null);

  const [url, setUrl] = useState('');

  useEffect(() => {

    const dialog = dialogRef.current;

    const objectUrl = URL.createObjectURL(pdf);

    setUrl(objectUrl);

    dialog.showModal();

    return () => {

      if (dialog.open) {
        dialog.close();
      }

      URL.revokeObjectURL(objectUrl);

    };

  }, [pdf]);

  return (

    <dialog
      ref={dialogRef}
      className="office-preview-dialog"
      aria-labelledby="office-preview-title"

      onCancel={event => {

        event.preventDefault();
        onClose();

      }}
    >

      <header className="office-preview-header">

        <div className="office-preview-icon">
          <FileText size={24} />
        </div>

        <div className="office-preview-title">

          <h2 id="office-preview-title">
            Document preview
          </h2>

          <p>{item.name}</p>

        </div>

        <button
          type="button"
          className="office-preview-close"
          aria-label="Close preview"
          onClick={onClose}
        >
          <X size={23} />
        </button>

      </header>

      <div className="office-preview-toolbar">

        <span>
          Converted PDF preview
        </span>

        {url && (

          <div className="office-preview-tools">

            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="office-preview-tool"
            >

              <ExternalLink size={15} />

              Open in new tab

            </a>

            <a
              href={url}
              download="preview.pdf"
              className="office-preview-tool"
            >

              <Download size={15} />

              Save as PDF

            </a>

          </div>

        )}

      </div>

      <div className="office-preview-body">

        {url ? (

          <iframe
            src={url}
            title={`Preview of ${item.name}`}
            className="office-preview-frame"
          />

        ) : (

          <div className="office-preview-loading">

            <LoaderCircle
              size={28}
              className="office-preview-spinner"
            />

            Loading preview...

          </div>

        )}

      </div>

      <footer className="office-preview-footer">

        <p>
          Some formatting may differ from the
          original Office document.
        </p>

        <button
          type="button"
          className="office-preview-tool"
          onClick={onClose}
        >
          Close preview
        </button>

      </footer>

    </dialog>

  );

}


// ========================================
// OFFICE PREVIEW ACTION
// ========================================

export default function OfficePreview({
  item,
  busy,
  setBusy
}) {

  const [pdf, setPdf] = useState(null);

  const [error, setError] = useState('');

  const requestRef = useRef(null);

  const supported = /\.(docx|pptx)$/i.test(
    item.name
  );

  const processing = busy === 'office-preview';


  // Cancel the browser request when unmounted

  useEffect(() => {

    return () => {

      requestRef.current?.abort();

    };

  }, []);


  // Only show this button for Office documents

  if (!supported) {
    return null;
  }


// ========================================
// GENERATE PDF PREVIEW
// ========================================

  async function handlePreview() {

    if (busy || requestRef.current) {
      return;
    }

    const controller = new AbortController();

    requestRef.current = controller;

    setBusy('office-preview');

    setError('');

    try {

      // Retrieve current authentication session

      const {
        data: { session },
        error: authError
      } = await supabase.auth.getSession();

      if (authError) throw authError;

      if (!session?.access_token) {

        throw new Error(
          'Your session has expired. Please sign in again.'
        );

      }


      // Request private document preview

      const response = await fetch(

        `/api/previews/${encodeURIComponent(item.id)}`,

        {

          method: 'GET',

          headers: {

            Authorization:
              `Bearer ${session.access_token}`

          },

          cache: 'no-store',

          signal: controller.signal

        }

      );


      // Handle backend errors

      if (!response.ok) {

        const result = await response.json()
          .catch(() => null);

        throw new Error(

          typeof result?.detail === 'string'

            ? result.detail

            : `Preview failed (${response.status}).`

        );

      }


      // Verify PDF response

      const contentType = response.headers.get(
        'content-type'
      ) || '';

      if (!contentType.includes('application/pdf')) {

        throw new Error(
          'The backend did not return a PDF preview.'
        );

      }

      const preview = await response.blob();

      if (!preview.size) {

        throw new Error(
          'The generated preview is empty.'
        );

      }

      if (preview.size > 30_000_000) {

        throw new Error(
          'The generated preview exceeds the size limit.'
        );

      }

      if (!controller.signal.aborted) {

        setPdf(preview);

      }

    } catch (error) {

      if (!controller.signal.aborted) {

        setError(

          error.message ||
          'Unable to generate document preview.'

        );

      }

    } finally {

      requestRef.current = null;

      if (!controller.signal.aborted) {

        setBusy(current =>

          current === 'office-preview'
            ? ''
            : current

        );

      }

    }

  }


// ========================================
// PREVIEW BUTTON
// ========================================

  return (

    <>

      <button
        type="button"
        className="document-action-button"
        disabled={Boolean(busy)}
        onClick={handlePreview}
      >

        {processing ? (

          <LoaderCircle
            size={15}
            className="office-preview-spinner"
          />

        ) : (

          <Eye size={15} />

        )}

        <span>

          {processing
            ? 'Generating preview...'
            : 'Preview'}

        </span>

      </button>

      {error && (

        <p
          className="office-preview-error"
          role="alert"
        >
          {error}
        </p>

      )}

      {pdf && (

        <OfficePreviewDialog
          item={item}
          pdf={pdf}
          onClose={() => setPdf(null)}
        />

      )}

    </>

  );

}
