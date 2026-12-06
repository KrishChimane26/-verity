
import React, { useState, useRef, useEffect } from 'react';

import BackendStatus from './components/BackendStatus.jsx';
import DocumentActions from './components/DocumentActions.jsx';
import { supabase } from './lib/supabase.js';

import {
  listDocuments,
  uploadDocument,
  deleteDocument
} from './lib/documentService.js';

import {
  ShieldCheck,
  LayoutDashboard,
  FolderOpen,
  FileText,
  GitCompare,
  Network,
  MessageSquare,
  Settings,
  Plus,
  Search,
  Upload,
  Menu,
  X,
  ChevronRight,
  ArrowUpRight,
  Trash2,
  Layers,
  AlertTriangle,
  CheckCircle2,
  CloudUpload,
  Cloud
} from 'lucide-react';


// ========================================
// NAVIGATION
// ========================================

const navigation = [
  { name: 'Overview', icon: LayoutDashboard },
  { name: 'Projects', icon: FolderOpen },
  { name: 'Documents', icon: FileText },
  { name: 'Conflicts', icon: GitCompare },
  { name: 'Evidence Graph', icon: Network },
  { name: 'AI Assistant', icon: MessageSquare },
  { name: 'Settings', icon: Settings }
];

const descriptions = {
  Conflicts:
    'Identify disagreements and inconsistencies between sources.',

  'Evidence Graph':
    'Explore relationships between documents, claims and evidence.',

  'AI Assistant':
    'Ask questions grounded in your uploaded documents.'
};


// ========================================
// MAIN APPLICATION
// ========================================

export default function App({ session }) {

  const [page, setPage] = useState('Overview');

  const [projects, setProjects] = useState([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [projectsError, setProjectsError] = useState('');

  const [savingProject, setSavingProject] = useState(false);
  const [deletingProject, setDeletingProject] = useState(false);

  const [activeProject, setActiveProject] = useState(null);
  const [query, setQuery] = useState('');

  const [modal, setModal] = useState(false);
  const [projectName, setProjectName] = useState('');
  const [modalError, setModalError] = useState('');

  const [mobileMenu, setMobileMenu] = useState(false);
  const [notice, setNotice] = useState('');
  const [signingOut, setSigningOut] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(null);
  const [uploadErrors, setUploadErrors] = useState([]);

  const fileInput = useRef(null);
  const uploadProjectRef = useRef(null);
  const uploadLock = useRef(false);

  const deletingDocumentsRef = useRef(new Set());

  const [deletingDocuments, setDeletingDocuments] =
    useState(0);

  const user = session?.user;
  const userId = user?.id;
  const userEmail = user?.email || 'Unknown user';
  const userInitial = userEmail.charAt(0).toUpperCase();

  const databaseBusy =
    projectsLoading || Boolean(projectsError);


// ========================================
// LOAD PROJECTS AND DOCUMENTS
// ========================================

  useEffect(() => {

    let active = true;

    async function loadWorkspace() {

      setProjectsLoading(true);
      setProjectsError('');

      try {

        if (!userId) {
          throw new Error('Authentication required.');
        }

        const [
          projectResponse,
          savedDocuments
        ] = await Promise.all([

          supabase
            .from('projects')
            .select('id, name, created_at')
            .eq('user_id', userId)
            .order('created_at', {
              ascending: false
            }),

          listDocuments(userId)

        ]);

        if (projectResponse.error) {
          throw projectResponse.error;
        }

        if (!active) return;

        const documentsByProject = new Map();

        for (const document of savedDocuments) {

          const current =
            documentsByProject.get(document.projectId) || [];

          current.push(document);

          documentsByProject.set(
            document.projectId,
            current
          );
        }

        const savedProjects =
          (projectResponse.data || []).map(project => ({

            id: project.id,

            name: project.name,

            createdAt: new Date(
              project.created_at
            ).toLocaleDateString(),

            documents:
              documentsByProject.get(project.id) || []

          }));

        setProjects(savedProjects);

      } catch (error) {

        if (active) {
          setProjectsError(
            error.message || 'Unable to load workspace.'
          );
        }

      } finally {

        if (active) {
          setProjectsLoading(false);
        }

      }
    }

    loadWorkspace();

    return () => {
      active = false;
    };

  }, [userId]);


// ========================================
// PROJECT AND DOCUMENT DATA
// ========================================

  const selectedProject = projects.find(
    project => project.id === activeProject
  );

  const documents = projects.flatMap(project =>
    project.documents.map(document => ({
      ...document,
      projectId: project.id,
      projectName: project.name
    }))
  );

  const visibleDocuments = activeProject
    ? documents.filter(
        document => document.projectId === activeProject
      )
    : documents;


// ========================================
// GLOBAL SEARCH
// ========================================

  const searchTerm = query.trim().toLowerCase();
  const isSearching = searchTerm.length > 0;

  const filteredProjects = projects.filter(project =>
    project.name.toLowerCase().includes(searchTerm)
  );

  const filteredDocuments = documents.filter(document =>

    document.name.toLowerCase().includes(searchTerm) ||

    document.projectName.toLowerCase().includes(searchTerm) ||

    document.type.toLowerCase().includes(searchTerm)

  );

  const totalResults =
    filteredProjects.length + filteredDocuments.length;


// ========================================
// NAVIGATION
// ========================================

  function navigate(name) {

    setPage(name);
    setQuery('');
    setMobileMenu(false);
    setNotice('');

  }


// ========================================
// LOGOUT
// ========================================

  async function handleLogout() {

    if (signingOut || uploading || savingProject || deletingProject || deletingDocumentsRef.current.size > 0) {
      return;
    }

    setSigningOut(true);

    try {

      const { error } = await supabase.auth.signOut({
        scope: 'local'
      });

      if (error) throw error;

    } catch (error) {

      setNotice(
        error.message || 'Unable to sign out.'
      );

    } finally {

      setSigningOut(false);

    }
  }


// ========================================
// PROJECT MODAL
// ========================================

  function openProjectModal() {

    setModalError('');
    setProjectName('');
    setMobileMenu(false);
    setModal(true);

  }

  function closeProjectModal() {

    if (savingProject) return;

    setModal(false);
    setModalError('');
    setProjectName('');

  }


// ========================================
// CREATE PROJECT
// ========================================

  async function createProject(event) {

    event.preventDefault();

    const name = projectName.trim();

    if (
      !name ||
      !userId ||
      savingProject ||
      databaseBusy
    ) return;

    setSavingProject(true);
    setModalError('');
    setNotice('');

    try {

      const { data, error } = await supabase
        .from('projects')
        .insert({
          name,
          user_id: userId
        })
        .select('id, name, created_at')
        .single();

      if (error) throw error;

      const project = {

        id: data.id,
        name: data.name,

        createdAt: new Date(
          data.created_at
        ).toLocaleDateString(),

        documents: []

      };

      setProjects(previous => [
        project,
        ...previous
      ]);

      setActiveProject(project.id);
      setProjectName('');
      setModal(false);

      navigate('Projects');

      setNotice(
        'Project created and saved to database.'
      );

    } catch (error) {

      setModalError(
        error.message || 'Failed to create project.'
      );

    } finally {

      setSavingProject(false);

    }
  }


// ========================================
// OPEN PROJECT
// ========================================

  function openProject(id) {

    setActiveProject(id);
    navigate('Documents');

  }


// ========================================
// DELETE EMPTY PROJECT
// ========================================

  async function deleteProject(id) {

    if (
      deletingProject ||
      uploading ||
      !userId ||
      databaseBusy
    ) return;

    const project = projects.find(
      item => item.id === id
    );

    if (!project) return;

    if (project.documents.length > 0) {

      setNotice(
        'This project contains saved documents. ' +
        'Remove its documents before deleting the project.'
      );

      return;
    }

    if (!window.confirm(
      `Permanently delete "${project.name}"?`
    )) return;

    setDeletingProject(true);
    setNotice('');

    try {

      const { data, error } = await supabase
        .from('projects')
        .delete()
        .eq('id', id)
        .eq('user_id', userId)
        .select('id');

      if (error) throw error;

      if (!data?.length) {
        throw new Error('Project could not be deleted.');
      }

      setProjects(previous =>
        previous.filter(item => item.id !== id)
      );

      setActiveProject(previous =>
        previous === id ? null : previous
      );

      setNotice('Project permanently deleted.');

    } catch (error) {

      setNotice(
        error.message || 'Failed to delete project.'
      );

    } finally {

      setDeletingProject(false);

    }
  }


// ========================================
// SELECT FILES
// ========================================

  function selectFiles() {

    if (
      uploading ||
      deletingProject ||
      databaseBusy
    ) return;

    if (!selectedProject) {

      if (projects.length === 0) {

        openProjectModal();

      } else {

        navigate('Documents');

        setNotice(
          'Please select a project before uploading.'
        );

      }

      return;
    }

    uploadProjectRef.current = selectedProject.id;

    fileInput.current?.click();

  }


// ========================================
// PERMANENT DOCUMENT UPLOAD
// ========================================

  async function addDocuments(event) {

    const files = Array.from(
      event.target.files || []
    );

    const projectId = uploadProjectRef.current;

    event.target.value = '';

    if (
      !files.length ||
      !projectId ||
      !userId ||
      uploadLock.current ||
      deletingProject ||
      databaseBusy
    ) return;

    const targetProject = projects.find(
      project => project.id === projectId
    );

    if (!targetProject) {
      setNotice('The selected project is unavailable.');
      return;
    }

    uploadLock.current = true;

    setUploading(true);
    setUploadErrors([]);
    setActiveProject(projectId);

    navigate('Documents');

    let successful = 0;
    const failures = [];

    try {

      for (let index = 0; index < files.length; index++) {

        const file = files[index];

        setUploadProgress({
          current: index + 1,
          total: files.length,
          completed: index,
          filename: file.name,
          projectName: targetProject.name
        });

        try {

          const savedDocument = await uploadDocument(
            userId,
            projectId,
            file
          );

          setProjects(previous =>
            previous.map(project =>

              project.id === projectId

                ? {
                    ...project,
                    documents: [
                      savedDocument,
                      ...project.documents
                    ]
                  }

                : project

            )
          );

          successful++;

        } catch (error) {

          failures.push(
            `${file.name}: ${error.message || 'Upload failed.'}`
          );

          setUploadErrors([...failures]);

        }

        setUploadProgress(previous => ({
          ...previous,
          completed: index + 1
        }));

      }

      setNotice(
        `${successful} of ${files.length} document(s) uploaded successfully.` +
        (failures.length
          ? ` ${failures.length} failed.`
          : '')
      );

    } finally {

      setUploading(false);
      setUploadProgress(null);

      uploadLock.current = false;
      uploadProjectRef.current = null;

    }
  }



// ========================================
// PERMANENT DOCUMENT DELETION
// ========================================

  async function handleDeleteDocument(item) {

    if (!userId || databaseBusy || signingOut) {
      throw new Error(
        'Document deletion is currently unavailable.'
      );
    }

    if (deletingDocumentsRef.current.has(item.id)) {
      throw new Error(
        'This document is already being deleted.'
      );
    }

    deletingDocumentsRef.current.add(item.id);

    setDeletingDocuments(
      deletingDocumentsRef.current.size
    );

    setNotice('');

    try {

      await deleteDocument(userId, item.id);

      setProjects(previous =>
        previous.map(project => ({

          ...project,

          documents: project.documents.filter(
            document => document.id !== item.id
          )

        }))
      );

      setNotice(
        `${item.name} permanently deleted.`
      );

    } finally {

      deletingDocumentsRef.current.delete(item.id);

      setDeletingDocuments(
        deletingDocumentsRef.current.size
      );

    }
  }


// ========================================
// FORMAT DOCUMENT SIZE
// ========================================

  function formatSize(bytes) {

    if (bytes < 1024) {
      return `${bytes} B`;
    }

    if (bytes < 1048576) {
      return `${(bytes / 1024).toFixed(1)} KB`;
    }

    return `${(bytes / 1048576).toFixed(1)} MB`;

  }


// ========================================
// FORMAT DATE
// ========================================

  function formatDate(date) {

    return new Date(date).toLocaleDateString();

  }


// ========================================
// DASHBOARD STATISTICS
// ========================================

  const stats = [

    {
      label: 'Total projects',
      value: databaseBusy ? '—' : projects.length,
      icon: Layers,
      color: 'purple'
    },

    {
      label: 'Documents',
      value: databaseBusy ? '—' : documents.length,
      icon: FileText,
      color: 'blue'
    },

    {
      label: 'Conflicts',
      value: '—',
      icon: AlertTriangle,
      color: 'orange'
    },

    {
      label: 'Agreements',
      value: '—',
      icon: CheckCircle2,
      color: 'green'
    }

  ];


// ========================================
// PROJECTS PANEL
// ========================================

  function renderProjects() {

    return (

      <section className="panel">

        <div className="section-heading">

          <div>
            <h2>Your projects</h2>
            <p>Organize your analysis workspaces.</p>
          </div>

          <button
            className="secondary-button"
            onClick={openProjectModal}
            disabled={databaseBusy}
          >
            <Plus size={16} />
            New project
          </button>

        </div>

        {projectsLoading ? (

          <div className="empty-state">
            <span className="database-spinner" />
            <p>Loading your projects...</p>
          </div>

        ) : projectsError ? (

          <div className="empty-state">
            <AlertTriangle size={38} />
            <h3>Projects unavailable</h3>
            <p>Check your database connection.</p>
          </div>

        ) : projects.length === 0 ? (

          <div className="empty-state">

            <FolderOpen size={42} />

            <h3>No projects yet</h3>

            <p>
              Create your first document analysis workspace.
            </p>

            <button
              className="primary-button"
              onClick={openProjectModal}
            >
              <Plus size={17} />
              Create project
            </button>

          </div>

        ) : (

          <div className="project-list">

            {projects.map(project => (

              <div
                className="project-row"
                key={project.id}
              >

                <button
                  className="row-content"
                  onClick={() => openProject(project.id)}
                >

                  <div className="project-icon">
                    <FolderOpen size={22} />
                  </div>

                  <div className="project-info">

                    <strong>{project.name}</strong>

                    <span>
                      {project.documents.length}
                      {' documents · '}
                      {project.createdAt}
                    </span>

                  </div>

                  <ChevronRight size={18} />

                </button>

                <button
                  className="icon-button danger"
                  aria-label={`Delete ${project.name}`}
                  disabled={deletingProject || uploading}
                  onClick={() => deleteProject(project.id)}
                >
                  <Trash2 size={17} />
                </button>

              </div>

            ))}

          </div>

        )}

      </section>

    );

  }


// ========================================
// DOCUMENTS PANEL
// ========================================

  function renderDocuments() {

    return (

      <section className="panel">

        <div className="section-heading">

          <div>
            <h2>Document library</h2>
            <p>Manage your securely stored source documents.</p>
          </div>

          <button
            className="primary-button"
            onClick={selectFiles}
            disabled={
              uploading ||
              deletingProject ||
              databaseBusy
            }
          >
            <Upload size={17} />
            {uploading ? 'Uploading...' : 'Add files'}
          </button>

        </div>

        <select
          className="project-select"
          aria-label="Select project"
          value={activeProject || ''}
          disabled={uploading}
          onChange={event =>
            setActiveProject(event.target.value || null)
          }
        >

          <option value="">All projects</option>

          {projects.map(project => (

            <option
              key={project.id}
              value={project.id}
            >
              {project.name}
            </option>

          ))}

        </select>

        {projectsLoading ? (

          <div className="empty-state">

            <span className="database-spinner" />

            <p>Loading saved documents...</p>

          </div>

        ) : projectsError ? (

          <div className="empty-state">

            <AlertTriangle size={38} />

            <h3>Documents unavailable</h3>

          </div>

        ) : visibleDocuments.length === 0 ? (

          <div className="empty-state">

            <FileText size={42} />

            <h3>No documents yet</h3>

            <p>
              Upload PDF, DOCX, PPTX, TXT or Markdown files.
            </p>

            <button
              className="secondary-button"
              onClick={selectFiles}
              disabled={uploading || deletingProject}
            >
              <Upload size={17} />
              Select documents
            </button>

          </div>

        ) : (

          <div className="document-list">

            {visibleDocuments.map(document => (

              <div
                className="document-row"
                key={document.id}
              >

                <div className="project-icon">
                  <FileText size={22} />
                </div>

                <div className="project-info">

                  <strong>{document.name}</strong>

                  <span>
                    {document.projectName}
                    {' · '}
                    {document.type}
                    {' · '}
                    {formatSize(document.size)}
                    {' · '}
                    {formatDate(document.createdAt)}
                  </span>

                </div>

                <span className="cloud-status">
                  <Cloud size={14} />
                  Stored
                </span>

                <DocumentActions
                  item={document}
                  onDelete={handleDeleteDocument}
                />

              </div>

            ))}

          </div>

        )}

        <p className="small-note">
          Private cloud storage · Maximum 10 MB per document
        </p>

      </section>

    );

  }


// ========================================
// UPLOAD PROGRESS
// ========================================

  function renderUploadProgress() {

    if (!uploading || !uploadProgress) {
      return null;
    }

    const percentage = Math.round(
      uploadProgress.completed /
      uploadProgress.total * 100
    );

    return (

      <section
        className="panel upload-progress-panel"
        role="status"
        aria-live="polite"
      >

        <div className="upload-progress-heading">

          <div className="upload-progress-icon">
            <CloudUpload size={25} />
          </div>

          <div>

            <h3>Uploading documents</h3>

            <p>
              Project: {uploadProgress.projectName}
            </p>

          </div>

          <strong>{percentage}%</strong>

        </div>

        <div className="upload-progress-track">

          <div
            className="upload-progress-fill"
            style={{
              width: `${percentage}%`
            }}
          />

        </div>

        <div className="upload-progress-details">

          <span>
            Processing file {uploadProgress.current}
            {' of '}
            {uploadProgress.total}
          </span>

          <span>
            {uploadProgress.filename}
          </span>

        </div>

        <p className="small-note">
          Keep this page open until uploading is complete.
        </p>

      </section>

    );

  }


// ========================================
// GLOBAL SEARCH
// ========================================

  function renderSearch() {

    return (

      <>

        <div className="page-heading">

          <span className="eyebrow">
            WORKSPACE SEARCH
          </span>

          <h1>Search results</h1>

          <p>
            Find projects and documents across Verity.
          </p>

        </div>

        <section className="panel search-results">

          <div className="section-heading">

            <div>

              <h2>
                {totalResults} result
                {totalResults !== 1 ? 's' : ''}
                {' found'}
              </h2>

              <p>
                Showing results for "{query.trim()}"
              </p>

            </div>

            <button
              className="secondary-button"
              onClick={() => setQuery('')}
            >
              <X size={16} />
              Clear search
            </button>

          </div>

          {!databaseBusy && totalResults === 0 && (

            <div className="empty-state">

              <Search size={46} />

              <h3>No results found</h3>

              <p>
                Try another project name, filename or document type.
              </p>

            </div>

          )}

          {filteredProjects.length > 0 && (

            <div className="search-group">

              <h3>
                Projects ({filteredProjects.length})
              </h3>

              {filteredProjects.map(project => (

                <button
                  className="search-result-row"
                  key={project.id}
                  onClick={() => openProject(project.id)}
                >

                  <div className="project-icon">
                    <FolderOpen size={22} />
                  </div>

                  <div className="project-info">

                    <strong>{project.name}</strong>

                    <span>
                      {project.documents.length} documents
                    </span>

                  </div>

                  <ChevronRight size={18} />

                </button>

              ))}

            </div>

          )}

          {filteredDocuments.length > 0 && (

            <div className="search-group">

              <h3>
                Documents ({filteredDocuments.length})
              </h3>

              {filteredDocuments.map(document => (

                <button
                  className="search-result-row"
                  key={document.id}
                  onClick={() => openProject(document.projectId)}
                >

                  <div className="project-icon">
                    <FileText size={22} />
                  </div>

                  <div className="project-info">

                    <strong>{document.name}</strong>

                    <span>
                      {document.projectName}
                      {' · '}
                      {document.type}
                      {' · '}
                      {formatSize(document.size)}
                    </span>

                  </div>

                  <ChevronRight size={18} />

                </button>

              ))}

            </div>

          )}

        </section>

      </>

    );

  }


// ========================================
// ACCOUNT SETTINGS
// ========================================

  function renderSettings() {

    return (

      <>

        <div className="page-heading">

          <span className="eyebrow">
            ACCOUNT MANAGEMENT
          </span>

          <h1>Settings</h1>

          <p>
            Manage your Verity account and workspace.
          </p>

        </div>

        <section className="panel account-panel">

          <div className="section-heading">

            <div>
              <h2>Your account</h2>
              <p>View your account information.</p>
            </div>

          </div>

          <div className="account-profile">

            <div className="account-avatar">
              {userInitial}
            </div>

            <div className="account-details">

              <h3>{userEmail.split('@')[0]}</h3>

              <p>{userEmail}</p>

              <span className="account-status">

                <CheckCircle2 size={14} />

                Authenticated account

              </span>

            </div>

          </div>

          <div className="account-fields">

            <div className="account-field">
              <span>Email address</span>
              <strong>{userEmail}</strong>
            </div>

            <div className="account-field">
              <span>Account ID</span>
              <strong>{userId}</strong>
            </div>

            <div className="account-field">

              <span>Authentication provider</span>

              <strong>
                {user?.app_metadata?.provider || 'Email'}
              </strong>

            </div>

            <div className="account-field">

              <span>Email confirmation</span>

              <strong>
                {user?.email_confirmed_at
                  ? 'Verified'
                  : 'Not verified'}
              </strong>

            </div>

          </div>

        </section>

        <section className="panel account-panel">

          <div className="section-heading">

            <div>
              <h2>Cloud storage</h2>
              <p>Your saved documents and storage usage.</p>
            </div>

          </div>

          <div className="account-fields">

            <div className="account-field">
              <span>Saved documents</span>
              <strong>
                {databaseBusy ? '—' : documents.length}
              </strong>
            </div>

            <div className="account-field">

              <span>Total document size</span>

              <strong>

                {databaseBusy
                  ? '—'
                  : formatSize(
                      documents.reduce(
                        (total, document) =>
                          total + document.size,
                        0
                      )
                    )
                }

              </strong>

            </div>

            <div className="account-field">
              <span>Maximum individual file size</span>
              <strong>10 MB</strong>
            </div>

            <div className="account-field">
              <span>Storage visibility</span>
              <strong>Private</strong>
            </div>

          </div>

        </section>

        <section className="panel logout-panel">

          <div className="section-heading">

            <div>
              <h2>Sign out</h2>
              <p>End your current Verity session.</p>
            </div>

            <button
              className="logout-button"
              onClick={handleLogout}
              disabled={
                signingOut ||
                uploading ||
                savingProject ||
                deletingProject ||
                deletingDocuments > 0
              }
            >
              {signingOut ? 'Signing out...' : 'Sign out'}
            </button>

          </div>

        </section>

      </>

    );

  }


// ========================================
// APPLICATION INTERFACE
// ========================================

  return (

    <div className="app">

      {mobileMenu && (

        <div
          className="mobile-overlay"
          onClick={() => setMobileMenu(false)}
        />

      )}


      {/* SIDEBAR */}

      <aside
        className={`sidebar ${mobileMenu ? 'open' : ''}`}
      >

        <div className="brand">

          <div className="brand-icon">
            <ShieldCheck size={26} />
          </div>

          <div>
            <h2>Verity<span>.</span></h2>
            <p>Document intelligence</p>
          </div>

          <button
            className="icon-button mobile-close"
            aria-label="Close navigation"
            onClick={() => setMobileMenu(false)}
          >
            <X size={20} />
          </button>

        </div>

        <button
          className="primary-button sidebar-create"
          onClick={openProjectModal}
          disabled={databaseBusy}
        >
          <Plus size={19} />
          New project
        </button>

        <span className="nav-label">
          WORKSPACE
        </span>

        <nav>

          {navigation.map(item => {

            const Icon = item.icon;

            return (

              <button
                key={item.name}
                className={`nav-item ${
                  page === item.name && !isSearching
                    ? 'active'
                    : ''
                }`}
                onClick={() => navigate(item.name)}
              >

                <Icon size={19} />

                <span>{item.name}</span>

              </button>

            );

          })}

        </nav>

        <div className="sidebar-bottom">

          <BackendStatus />

          <p>VERITY · v0.5.0-dev</p>

        </div>

      </aside>


      {/* MAIN WORKSPACE */}

      <main className="main">

        <header className="topbar">

          <div className="breadcrumb">

            <button
              className="icon-button menu-toggle"
              aria-label="Open navigation"
              onClick={() => setMobileMenu(true)}
            >
              <Menu size={23} />
            </button>

            <span>Workspace</span>

            <ChevronRight size={15} />

            <strong>
              {isSearching ? 'Search' : page}
            </strong>

          </div>

          <div className="search-box">

            <Search size={18} />

            <input
              type="text"
              placeholder="Search workspace..."
              aria-label="Search workspace"
              value={query}
              onChange={event =>
                setQuery(event.target.value)
              }
              onKeyDown={event => {
                if (event.key === 'Escape') {
                  setQuery('');
                }
              }}
            />

            {query && (

              <button
                className="search-clear"
                aria-label="Clear search"
                onClick={() => setQuery('')}
              >
                <X size={16} />
              </button>

            )}

          </div>

          <button
            className="avatar"
            title={userEmail}
            aria-label="Open account settings"
            onClick={() => navigate('Settings')}
          >
            {userInitial}
          </button>

        </header>


        {/* MAIN CONTENT */}

        <div className="content">

          {projectsLoading && (

            <div className="database-message" role="status">

              <span className="database-spinner" />

              Loading your cloud workspace...

            </div>

          )}

          {projectsError && (

            <div className="database-error" role="alert">

              <strong>Database connection error</strong>

              <p>{projectsError}</p>

              <button
                className="secondary-button"
                onClick={() => window.location.reload()}
              >
                Retry connection
              </button>

            </div>

          )}

          {notice && (

            <div className="notice" role="status">

              <span>{notice}</span>

              <button
                className="icon-button"
                aria-label="Dismiss notification"
                onClick={() => setNotice('')}
              >
                <X size={17} />
              </button>

            </div>

          )}

          {renderUploadProgress()}

          {uploadErrors.length > 0 && (

            <div className="database-error" role="alert">

              <div className="section-heading">

                <strong>
                  Some documents could not be uploaded
                </strong>

                <button
                  className="icon-button"
                  aria-label="Dismiss upload errors"
                  onClick={() => setUploadErrors([])}
                >
                  <X size={17} />
                </button>

              </div>

              {uploadErrors.map((error, index) => (

                <p key={index}>{error}</p>

              ))}

            </div>

          )}


          {/* SEARCH RESULTS */}

          {isSearching && renderSearch()}


          {/* OVERVIEW */}

          {!isSearching && page === 'Overview' && (

            <>

              <div className="page-heading">

                <span className="eyebrow">
                  YOUR INTELLIGENCE WORKSPACE
                </span>

                <h1>Overview</h1>

                <p>
                  Understand your documents beyond the surface.
                </p>

              </div>

              <section className="hero">

                <div className="hero-decoration">

                  <ShieldCheck
                    size={170}
                    strokeWidth={0.7}
                  />

                </div>

                <div className="hero-content">

                  <div className="hero-label">
                    EVIDENCE-FIRST INTELLIGENCE
                  </div>

                  <h2>
                    Every claim.
                    <br />
                    <span>Every perspective.</span>
                  </h2>

                  <p>
                    Compare sources, explore inconsistencies
                    and discover the evidence behind information.
                  </p>

                  <button
                    className="primary-button"
                    onClick={openProjectModal}
                    disabled={databaseBusy}
                  >
                    Start a project
                    <ArrowUpRight size={18} />
                  </button>

                </div>

              </section>

              <div className="stats-grid">

                {stats.map(stat => {

                  const Icon = stat.icon;

                  return (

                    <div
                      className="stat-card"
                      key={stat.label}
                    >

                      <div className={`stat-icon ${stat.color}`}>
                        <Icon size={22} />
                      </div>

                      <span>{stat.label}</span>

                      <strong>{stat.value}</strong>

                    </div>

                  );

                })}

              </div>

              <div className="dashboard-grid">

                {renderProjects()}

                <section className="panel">

                  <div className="section-heading">

                    <div>
                      <h2>Quick upload</h2>
                      <p>Add sources to your workspace.</p>
                    </div>

                  </div>

                  <button
                    className="upload-zone"
                    onClick={selectFiles}
                    disabled={
                      uploading ||
                      deletingProject ||
                      databaseBusy
                    }
                  >

                    <CloudUpload size={34} />

                    <strong>
                      {uploading
                        ? 'Uploading documents...'
                        : 'Upload your documents'}
                    </strong>

                    <span>
                      PDF, DOCX, PPTX, TXT, MD
                    </span>

                    <span>Maximum 10 MB per file</span>

                  </button>

                  <p className="small-note">

                    Active project:{' '}

                    {selectedProject?.name || 'None selected'}

                  </p>

                </section>

              </div>

            </>

          )}


          {/* PROJECTS */}

          {!isSearching && page === 'Projects' && (

            <>

              <div className="page-heading">

                <span className="eyebrow">
                  WORKSPACE MANAGEMENT
                </span>

                <h1>Projects</h1>

                <p>
                  Manage your document analysis workspaces.
                </p>

              </div>

              {renderProjects()}

            </>

          )}


          {/* DOCUMENTS */}

          {!isSearching && page === 'Documents' && (

            <>

              <div className="page-heading">

                <span className="eyebrow">
                  SOURCE MANAGEMENT
                </span>

                <h1>Documents</h1>

                <p>
                  Upload and organize your source material.
                </p>

              </div>

              {renderDocuments()}

            </>

          )}


          {/* SETTINGS */}

          {!isSearching &&
            page === 'Settings' &&
            renderSettings()
          }


          {/* FUTURE AI MODULES */}

          {!isSearching && descriptions[page] && (

            <>

              <div className="page-heading">

                <span className="eyebrow">
                  VERITY INTELLIGENCE
                </span>

                <h1>{page}</h1>

                <p>{descriptions[page]}</p>

              </div>

              <section className="panel empty-state">

                <ShieldCheck size={46} />

                <h3>Under development</h3>

                <p>
                  This module will be connected during the
                  upcoming implementation stages.
                </p>

                <button
                  className="secondary-button"
                  onClick={() => navigate('Overview')}
                >
                  Back to overview
                </button>

              </section>

            </>

          )}

          <footer>
            Verity — Evidence before conclusions.
          </footer>

        </div>

      </main>


      {/* FILE INPUT */}

      <input
        type="file"
        ref={fileInput}
        multiple
        accept=".pdf,.docx,.pptx,.txt,.md"
        onChange={addDocuments}
        hidden
      />


      {/* PROJECT MODAL */}

      {modal && (

        <div className="modal-backdrop">

          <form
            className="modal"
            onSubmit={createProject}
            role="dialog"
            aria-modal="true"
            aria-labelledby="project-modal-title"
            onKeyDown={event => {
              if (event.key === 'Escape') {
                closeProjectModal();
              }
            }}
          >

            <div className="section-heading">

              <h2 id="project-modal-title">
                Create new project
              </h2>

              <button
                type="button"
                className="icon-button"
                aria-label="Close dialog"
                disabled={savingProject}
                onClick={closeProjectModal}
              >
                <X size={22} />
              </button>

            </div>

            <p>
              Create a dedicated workspace for your document analysis.
            </p>

            <label htmlFor="project-name">
              Project name
            </label>

            <input
              id="project-name"
              autoFocus
              required
              maxLength={100}
              value={projectName}
              disabled={savingProject}
              placeholder="e.g. Research comparison"
              onChange={event =>
                setProjectName(event.target.value)
              }
            />

            {modalError && (

              <div
                className="auth-error"
                role="alert"
                style={{ marginTop: '15px' }}
              >
                {modalError}
              </div>

            )}

            <div className="modal-actions">

              <button
                type="button"
                className="secondary-button"
                disabled={savingProject}
                onClick={closeProjectModal}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="primary-button"
                disabled={
                  savingProject ||
                  databaseBusy ||
                  !projectName.trim()
                }
              >
                {savingProject
                  ? 'Saving project...'
                  : 'Create project'}
              </button>

            </div>

          </form>

        </div>

      )}

    </div>

  );

}
