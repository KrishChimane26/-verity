import ClaimAnalysisActions from "./ClaimAnalysisActions";

import React, {
  useState,
  useEffect,
  useRef
} from 'react';

import {
  Eye,
  Download,
  X,
  FileText,
  LoaderCircle,
  ExternalLink,
  Trash2
} from 'lucide-react';

import {
  downloadDocument
} from '../lib/documentService.js';

import './DocumentActions.css';
import OfficePreview from './OfficePreview.jsx';
import ExtractionActions from './ExtractionActions.jsx';


// ========================================
// DOCUMENT PREVIEW DIALOG
// ========================================

function PreviewDialog({ item, preview, onClose }) {

  const dialogRef = useRef(null);
  const [pdfUrl, setPdfUrl] = useState('');

  useEffect(() => {

    const dialog = dialogRef.current;

    dialog.showModal();

    return () => {
      if (dialog.open) dialog.close();
    };

  }, []);

  useEffect(() => {

    if (preview.kind !== 'pdf') return;

    const url = URL.createObjectURL(
      preview.blob
    );

    setPdfUrl(url);

    return () => {
      URL.revokeObjectURL(url);
    };

  }, [preview]);

  return (

    <dialog
      ref={dialogRef}
      className="document-preview-dialog"
      aria-labelledby="document-preview-title"
      onCancel={event => {
        event.preventDefault();
        onClose();
      }}
    >

      <div className="document-preview-header">

        <div className="document-preview-icon">
          <FileText size={25} />
        </div>

        <div className="document-preview-info">

          <h2 id="document-preview-title">
            {item.name}
          </h2>

          <p>Private document preview</p>

        </div>

        <button
          className="icon-button"
          aria-label="Close preview"
          onClick={onClose}
        >
          <X size={22} />
        </button>

      </div>

      <div className="document-preview-body">

        {preview.kind === 'pdf' ? (

          <div className="pdf-preview-message">

            <FileText size={55} />

            <h3>PDF document</h3>

            <p>
              Open this document using your
              browser's PDF viewer.
            </p>

            {pdfUrl && (

              <a
                className="primary-button pdf-open-button"
                href={pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open PDF preview
                <ExternalLink size={17} />
              </a>

            )}

          </div>

        ) : (

          <>

            {preview.truncated && (

              <p className="preview-warning">
                Showing the first 64 KB.
                Download the file to read
                its complete contents.
              </p>

            )}

            <pre className="document-text-preview">
              {preview.text}
            </pre>

          </>

        )}

      </div>

      <div className="document-preview-footer">

        <button
          className="secondary-button"
          onClick={onClose}
        >
          Close preview
        </button>

      </div>

    </dialog>

  );

}


// ========================================
// DOCUMENT ACTIONS
// ========================================

export default function DocumentActions({ item, onDelete }) {

  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);

  const extension = item.name
    .split('.')
    .pop()
    .toLowerCase();

  const canPreview = [
    'pdf',
    'txt',
    'md'
  ].includes(extension);


// ========================================
// DOWNLOAD FILE
// ========================================

  async function handleDownload() {

    if (busy) return;

    setBusy('download');
    setError('');

    try {

      const blob = await downloadDocument(item);

      const url = URL.createObjectURL(blob);

      const link = window.document.createElement('a');

      link.href = url;
      link.download = item.name;

      window.document.body.appendChild(link);

      link.click();
      link.remove();

      window.setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 60000);

    } catch (error) {

      setError(
        error.message || 'Download failed.'
      );

    } finally {

      setBusy('');

    }

  }


// ========================================
// PREVIEW FILE
// ========================================

  async function handlePreview() {

    if (busy || !canPreview) return;

    setBusy('preview');
    setError('');

    try {

      const blob = await downloadDocument(item);

      if (extension === 'pdf') {

        const header = await blob
          .slice(0, 1024)
          .text();

        if (!header.includes('%PDF-')) {

          throw new Error(
            'The file does not contain a valid PDF header.'
          );

        }

        const pdfBlob = new Blob(
          [blob],
          { type: 'application/pdf' }
        );

        setPreview({
          kind: 'pdf',
          blob: pdfBlob
        });

      } else {

        const limit = 65536;

        const text = await blob
          .slice(0, limit)
          .text();

        setPreview({
          kind: 'text',
          text,
          truncated: blob.size > limit
        });

      }

    } catch (error) {

      setError(
        error.message || 'Unable to preview document.'
      );

    } finally {

      setBusy('');

    }

  }



// ========================================
// DELETE DOCUMENT
// ========================================

  async function handleDelete() {

    if (busy || !onDelete) return;

    const confirmed = window.confirm(
      `Permanently delete "${item.name}"?\n\n` +
      'This will remove the file from your cloud storage. ' +
      'This action cannot be undone.'
    );

    if (!confirmed) return;

    setBusy('delete');
    setError('');

    try {

      await onDelete(item);

    } catch (error) {

      setError(
        error.message || 'Unable to delete document.'
      );

    } finally {

      setBusy('');

    }
  }


// ========================================
// ACTION BUTTONS
// ========================================

  return (

    <div className="document-actions-wrapper">

      <div className="document-actions">

        <OfficePreview
          item={item}
          busy={busy}
          setBusy={setBusy}
        />


        {canPreview && (

          <button
            type="button"
            className="document-action-button"
            title="Preview document"
            disabled={Boolean(busy)}
            onClick={handlePreview}
          >

            {busy === 'preview' ? (

              <LoaderCircle
                size={16}
                className="document-action-spinner"
              />

            ) : (

              <Eye size={16} />

            )}

            <span>Preview</span>

          </button>

        )}

        <button
          type="button"
          className="document-action-button"
          title="Download document"
          disabled={Boolean(busy)}
          onClick={handleDownload}
        >

          {busy === 'download' ? (

            <LoaderCircle
              size={16}
              className="document-action-spinner"
            />

          ) : (

            <Download size={16} />

          )}

          <span>Download</span>

        </button>


        {onDelete && (

          <button
            type="button"
            className="document-action-button document-delete-button"
            aria-label={`Delete ${item.name}`}
            title="Permanently delete document"
            disabled={Boolean(busy)}
            onClick={handleDelete}
          >

            {busy === 'delete' ? (

              <LoaderCircle
                size={16}
                className="document-action-spinner"
              />

            ) : (

              <Trash2 size={16} />

            )}

            <span>
              {busy === 'delete'
                ? 'Deleting...'
                : 'Delete'}
            </span>

          </button>

        )}

      </div>

      <ExtractionActions item={item} />
<ClaimAnalysisActions key={item.id} item={item} />

      {error && (

        <p
          className="document-action-error"
          role="alert"
        >
          {error}
        </p>

      )}

      {preview && (

        <PreviewDialog
          item={item}
          preview={preview}
          onClose={() => setPreview(null)}
        />

      )}

    </div>

  );

}
