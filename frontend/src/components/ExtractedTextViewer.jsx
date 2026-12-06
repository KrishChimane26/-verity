
import React, {
  useState,
  useEffect,
  useRef,
  useMemo
} from 'react';

import {
  FileSearch,
  Search,
  Copy,
  X,
  LoaderCircle,
  AlertCircle,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';

import { supabase } from '../lib/supabase.js';

import './ExtractedTextViewer.css';

const PAGE_SIZE = 30;

const SOURCE_LABELS = {
  page: 'Page',
  paragraph: 'Paragraph',
  table: 'Table',
  slide: 'Slide',
  line: 'Line'
};


// ========================================
// FORMAT SOURCE REFERENCE
// ========================================

function sourceLabel(segment) {

  const label =
    SOURCE_LABELS[segment.source_type] ||
    'Segment';

  return `${label} ${segment.source_number}`;

}


// ========================================
// EXTRACTED TEXT DIALOG
// ========================================

function TextDialog({ item, onClose }) {

  const dialogRef = useRef(null);

  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [copyMessage, setCopyMessage] = useState('');
  const [page, setPage] = useState(0);


// ========================================
// OPEN AND CLOSE DIALOG
// ========================================

  useEffect(() => {

    const dialog = dialogRef.current;

    dialog.showModal();

    return () => {
      if (dialog.open) {
        dialog.close();
      }
    };

  }, []);


// ========================================
// LOAD EXTRACTED TEXT FROM SUPABASE
// ========================================

  useEffect(() => {

    let active = true;

    async function loadText() {

      setLoading(true);
      setError('');

      try {

        const { data, error } = await supabase
          .from('document_extractions')
          .select(`
            document_id,
            status,
            segments,
            character_count,
            truncated,
            extracted_at
          `)
          .eq('document_id', item.id)
          .maybeSingle();

        if (error) throw error;

        if (!data) {

          throw new Error(
            'No saved extraction was found.'
          );

        }

        if (data.status !== 'completed') {

          throw new Error(
            'This document has no completed extraction.'
          );

        }

        if (!Array.isArray(data.segments)) {

          throw new Error(
            'Invalid extracted text format.'
          );

        }

        if (active) {

          setRecord(data);

        }

      } catch (error) {

        if (active) {

          setError(
            error.message ||
            'Unable to retrieve extracted text.'
          );

        }

      } finally {

        if (active) {
          setLoading(false);
        }

      }
    }

    loadText();

    return () => {
      active = false;
    };

  }, [item.id]);


// ========================================
// SEARCH AND FILTER SEGMENTS
// ========================================

  const segments = useMemo(() => {

    if (!Array.isArray(record?.segments)) {
      return [];
    }

    return record.segments.filter(
      segment =>
        segment &&
        typeof segment.text === 'string'
    );

  }, [record]);

  const searchTerm =
    search.trim().toLowerCase();

  const filteredSegments = useMemo(() => {

    if (!searchTerm) {
      return segments;
    }

    return segments.filter(segment =>

      segment.text
        .toLowerCase()
        .includes(searchTerm) ||

      sourceLabel(segment)
        .toLowerCase()
        .includes(searchTerm)

    );

  }, [segments, searchTerm]);

  const totalPages = Math.max(
    1,
    Math.ceil(
      filteredSegments.length / PAGE_SIZE
    )
  );

  const currentPage = Math.min(
    page,
    totalPages - 1
  );

  const visibleSegments =
    filteredSegments.slice(
      currentPage * PAGE_SIZE,
      (currentPage + 1) * PAGE_SIZE
    );


// ========================================
// COPY EXTRACTED TEXT
// ========================================

  async function copyText() {

    if (!filteredSegments.length) return;

    try {

      const text = filteredSegments
        .map(segment =>

          `${sourceLabel(segment)}\n${segment.text}`

        )
        .join('\n\n');

      await navigator.clipboard.writeText(text);

      setCopyMessage(
        searchTerm
          ? 'Matching text copied.'
          : 'Extracted text copied.'
      );

    } catch {

      setCopyMessage(
        'Clipboard access unavailable. Select and copy the text manually.'
      );

    }

  }


// ========================================
// VIEWER INTERFACE
// ========================================

  return (

    <dialog
      ref={dialogRef}
      className="extracted-text-dialog"
      aria-labelledby="extracted-text-title"

      onCancel={event => {
        event.preventDefault();
        onClose();
      }}
    >

      <header className="extracted-text-header">

        <div className="extracted-text-icon">
          <FileSearch size={25} />
        </div>

        <div className="extracted-text-title">

          <h2 id="extracted-text-title">
            Extracted text
          </h2>

          <p>{item.name}</p>

        </div>

        <button
          type="button"
          className="icon-button"
          aria-label="Close extracted text viewer"
          onClick={onClose}
        >
          <X size={22} />
        </button>

      </header>


      {/* LOADING */}

      {loading && (

        <div
          className="extracted-text-loading"
          role="status"
        >

          <LoaderCircle
            size={28}
            className="extraction-spinner"
          />

          <p>Loading extracted text...</p>

        </div>

      )}


      {/* ERROR */}

      {error && (

        <div
          className="extracted-text-error"
          role="alert"
        >

          <AlertCircle size={25} />

          <p>{error}</p>

        </div>

      )}


      {/* EXTRACTION CONTENT */}

      {!loading && !error && record && (

        <>

          <section className="extracted-text-controls">

            <div className="extracted-text-stats">

              <div className="extracted-text-stat">

                <span>Characters</span>

                <strong>
                  {Number(
                    record.character_count || 0
                  ).toLocaleString()}
                </strong>

              </div>

              <div className="extracted-text-stat">

                <span>Text segments</span>

                <strong>
                  {segments.length.toLocaleString()}
                </strong>

              </div>

            </div>

            {record.truncated && (

              <p className="extracted-text-warning">

                Extraction limit reached.
                Some document text may be missing.

              </p>

            )}

            <div className="extracted-text-search">

              <Search size={19} />

              <input
                type="search"
                aria-label="Search extracted text"
                placeholder="Search text or source references..."
                value={search}

                onChange={event => {

                  setSearch(event.target.value);
                  setPage(0);
                  setCopyMessage('');

                }}
              />

              {search && (

                <button
                  type="button"
                  className="icon-button"
                  aria-label="Clear text search"

                  onClick={() => {
                    setSearch('');
                    setPage(0);
                    setCopyMessage('');
                  }}
                >
                  <X size={16} />
                </button>

              )}

            </div>

            <div className="extracted-text-toolbar">

              <span>
                {filteredSegments.length}
                {' of '}
                {segments.length}
                {' segments'}
              </span>

              <button
                type="button"
                className="document-action-button"
                disabled={!filteredSegments.length}
                onClick={copyText}
              >
                <Copy size={15} />

                {searchTerm
                  ? 'Copy matching text'
                  : 'Copy all text'}
              </button>

            </div>

            {copyMessage && (

              <p
                className="extracted-copy-message"
                role="status"
              >
                {copyMessage}
              </p>

            )}

          </section>


          {/* SOURCE SEGMENTS */}

          <section className="extracted-text-body">

            {visibleSegments.length === 0 ? (

              <div className="extracted-text-loading">

                <Search size={32} />

                <p>No matching text found.</p>

              </div>

            ) : (

              visibleSegments.map((segment, index) => (

                <article
                  className="extracted-segment"
                  key={currentPage * PAGE_SIZE + index}
                >

                  <div className="extracted-segment-reference">

                    <FileSearch size={15} />

                    {sourceLabel(segment)}

                  </div>

                  <div className="extracted-segment-content">
                    {segment.text}
                  </div>

                </article>

              ))

            )}

          </section>


          {/* PAGINATION */}

          <div className="extracted-text-pagination">

            <button
              type="button"
              className="document-action-button"
              disabled={currentPage === 0}
              onClick={() =>
                setPage(currentPage - 1)
              }
            >

              <ChevronLeft size={16} />
              Previous

            </button>

            <span>
              {currentPage + 1} / {totalPages}
            </span>

            <button
              type="button"
              className="document-action-button"
              disabled={currentPage + 1 >= totalPages}
              onClick={() =>
                setPage(currentPage + 1)
              }
            >

              Next
              <ChevronRight size={16} />

            </button>

          </div>

        </>

      )}

      <footer className="extracted-text-footer">

        <button
          type="button"
          className="secondary-button"
          onClick={onClose}
        >
          Close viewer
        </button>

      </footer>

    </dialog>

  );

}


// ========================================
// VIEWER ACTION BUTTON
// ========================================

export default function ExtractedTextViewer({
  item
}) {

  const [open, setOpen] = useState(false);

  return (

    <>

      <button
        type="button"
        className="extraction-button extracted-view-button"
        onClick={() => setOpen(true)}
      >

        <FileSearch size={16} />

        View extracted text

      </button>

      {open && (

        <TextDialog
          item={item}
          onClose={() => setOpen(false)}
        />

      )}

    </>

  );

}
