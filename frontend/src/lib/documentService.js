
import { supabase } from './supabase.js';


// ========================================
// STORAGE CONFIGURATION
// ========================================

export const BUCKET_NAME = 'verity-documents';

export const MAX_FILE_SIZE = 10000000;

export const ALLOWED_EXTENSIONS = {
  pdf: 'application/pdf',

  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',

  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',

  txt: 'text/plain',

  md: 'text/markdown'
};

const DOCUMENT_COLUMNS =
  'id, project_id, user_id, name, storage_path, size_bytes, mime_type, created_at';


// ========================================
// FILE VALIDATION
// ========================================

export function validateDocument(file) {

  if (!(file instanceof File)) {
    throw new Error('No valid file selected.');
  }

  const extension = file.name
    .split('.')
    .pop()
    .toLowerCase();

  if (
    !Object.hasOwn(ALLOWED_EXTENSIONS, extension)
  ) {
    throw new Error(
      `${file.name}: Unsupported file format.`
    );
  }

  if (file.size === 0) {
    throw new Error(
      `${file.name}: Empty files are not allowed.`
    );
  }

  if (file.size > MAX_FILE_SIZE) {
    throw new Error(
      `${file.name}: File exceeds the 10 MB limit.`
    );
  }

  if (
    !file.name.trim() ||
    file.name.length > 255
  ) {
    throw new Error('Invalid filename.');
  }

  return {
    extension,
    mimeType: ALLOWED_EXTENSIONS[extension]
  };
}


// ========================================
// FORMAT DATABASE DOCUMENT
// ========================================

export function normalizeDocument(document) {

  return {
    id: document.id,

    projectId: document.project_id,

    userId: document.user_id,

    name: document.name,

    storagePath: document.storage_path,

    size: Number(document.size_bytes),

    mimeType: document.mime_type,

    type: document.name
      .split('.')
      .pop()
      .toUpperCase(),

    createdAt: document.created_at
  };
}


// ========================================
// LIST SAVED DOCUMENTS
// ========================================

export async function listDocuments(
  userId,
  projectId = null
) {

  if (!userId) {
    throw new Error('Authentication required.');
  }

  const documents = [];
  const pageSize = 100;

  let offset = 0;

  while (true) {

    let query = supabase
      .from('documents')
      .select(DOCUMENT_COLUMNS)
      .eq('user_id', userId)
      .order('created_at', {
        ascending: false
      })
      .order('id', {
        ascending: false
      })
      .range(
        offset,
        offset + pageSize - 1
      );

    if (projectId) {
      query = query.eq(
        'project_id',
        projectId
      );
    }

    const { data, error } = await query;

    if (error) throw error;

    const rows = data || [];

    documents.push(
      ...rows.map(normalizeDocument)
    );

    if (rows.length < pageSize) {
      break;
    }

    offset += pageSize;
  }

  return documents;
}


// ========================================
// UPLOAD DOCUMENT
// ========================================

export async function uploadDocument(
  userId,
  projectId,
  file
) {

  if (!userId || !projectId) {
    throw new Error(
      'An authenticated user and project are required.'
    );
  }

  const { mimeType } =
    validateDocument(file);

  const documentId =
    crypto.randomUUID();

  const storagePath =
    `${userId}/${projectId}/${documentId}`;

  // Create metadata first to prevent normal
  // project deletion during the upload.

  const { data: document, error: databaseError } =
    await supabase
      .from('documents')
      .insert({
        id: documentId,
        project_id: projectId,
        user_id: userId,
        name: file.name,
        storage_path: storagePath,
        size_bytes: file.size,
        mime_type: mimeType
      })
      .select(DOCUMENT_COLUMNS)
      .single();

  if (databaseError) {
    throw databaseError;
  }

  try {

    const { error: uploadError } =
      await supabase.storage
        .from(BUCKET_NAME)
        .upload(
          storagePath,
          file,
          {
            upsert: false,
            cacheControl: '0',
            contentType: 'application/octet-stream'
          }
        );

    if (uploadError) {
      throw uploadError;
    }

    return normalizeDocument(document);

  } catch (uploadError) {

    // Attempt to clean up the file and metadata
    // when an upload fails.

    try {

      const { error: storageCleanupError } =
        await supabase.storage
          .from(BUCKET_NAME)
          .remove([storagePath]);

      if (storageCleanupError) {
        throw storageCleanupError;
      }

      const { error: databaseCleanupError } =
        await supabase
          .from('documents')
          .delete()
          .eq('id', documentId)
          .eq('user_id', userId);

      if (databaseCleanupError) {
        throw databaseCleanupError;
      }

    } catch (cleanupError) {

      throw new Error(
        `Upload failed: ${uploadError.message}. ` +
        `Automatic cleanup failed: ${cleanupError.message}. ` +
        'Refresh the document library and retry cleanup.'
      );
    }

    throw uploadError;
  }
}


// ========================================
// DOWNLOAD PRIVATE DOCUMENT
// ========================================

export async function downloadDocument(document) {

  if (!document?.storagePath) {
    throw new Error(
      'Document storage path is missing.'
    );
  }

  const { data, error } =
    await supabase.storage
      .from(BUCKET_NAME)
      .download(document.storagePath);

  if (error) throw error;

  return data;
}


// ========================================
// DELETE DOCUMENT PERMANENTLY
// ========================================

export async function deleteDocument(
  userId,
  documentId
) {

  if (!userId || !documentId) {
    throw new Error(
      'User ID and document ID are required.'
    );
  }

  // Retrieve the actual document record.

  const { data: document, error: lookupError } =
    await supabase
      .from('documents')
      .select(DOCUMENT_COLUMNS)
      .eq('id', documentId)
      .eq('user_id', userId)
      .single();

  if (lookupError) {
    throw lookupError;
  }

  // Delete the physical file first.

  const { error: storageError } =
    await supabase.storage
      .from(BUCKET_NAME)
      .remove([document.storage_path]);

  if (storageError) {
    throw storageError;
  }

  // Delete the database record.

  const { data, error: databaseError } =
    await supabase
      .from('documents')
      .delete()
      .eq('id', documentId)
      .eq('user_id', userId)
      .select('id');

  if (databaseError) {
    throw databaseError;
  }

  if (!data || data.length === 0) {
    throw new Error(
      'Document metadata could not be deleted.'
    );
  }

  return true;
}
