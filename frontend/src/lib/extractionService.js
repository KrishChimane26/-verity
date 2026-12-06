
import { supabase } from './supabase.js';


// ========================================
// GET SAVED EXTRACTION STATUS
// ========================================

export async function getExtractionStatus(documentId) {

  const { data, error } = await supabase
    .from('document_extractions')
    .select(`
      document_id,
      status,
      character_count,
      truncated,
      error_message,
      extracted_at
    `)
    .eq('document_id', documentId)
    .maybeSingle();

  if (error) throw error;

  return data;
}


// ========================================
// PROCESS DOCUMENT USING FASTAPI
// ========================================

export async function processDocument(documentId) {

  if (!documentId) {
    throw new Error('Document ID is required.');
  }

  const {
    data: { session },
    error
  } = await supabase.auth.getSession();

  if (error) throw error;

  if (!session?.access_token) {

    throw new Error(
      'Your session has expired. Please sign in again.'
    );

  }

  let response;

  try {

    response = await fetch(
      `/api/extractions/${encodeURIComponent(documentId)}`,
      {
        method: 'POST',

        headers: {
          Authorization: `Bearer ${session.access_token}`
        },

        cache: 'no-store'
      }
    );

  } catch {

    throw new Error(
      'Unable to connect to the extraction backend.'
    );

  }

  let result;

  try {

    result = await response.json();

  } catch {

    throw new Error(
      `Unexpected backend response (${response.status}).`
    );

  }

  if (!response.ok) {

    throw new Error(

      typeof result.detail === 'string'

        ? result.detail

        : `Extraction request failed (${response.status}).`

    );

  }

  return result;

}
