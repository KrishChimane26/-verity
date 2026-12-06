
import React, { useState, useRef } from 'react';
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
  CheckCircle2
} from 'lucide-react';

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
    'Ask questions grounded in your uploaded documents.',
  Settings:
    'Manage your Verity workspace and preferences.'
};

export default function App() {
  const [page, setPage] = useState('Overview');
  const [projects, setProjects] = useState([]);
  const [activeProject, setActiveProject] = useState(null);
  const [query, setQuery] = useState('');
  const [modal, setModal] = useState(false);
  const [projectName, setProjectName] = useState('');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [notice, setNotice] = useState('');

  const fileInput = useRef(null);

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

  // GLOBAL SEARCH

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

  const visibleDocuments = activeProject
    ? documents.filter(
        document => document.projectId === activeProject
      )
    : documents;

  const totalResults =
    filteredProjects.length + filteredDocuments.length;

  // NAVIGATION

  function navigate(name) {
    setPage(name);
    setQuery('');
    setMobileMenu(false);
    setNotice('');
  }

  // PROJECT MANAGEMENT

  function createProject(event) {
    event.preventDefault();

    const name = projectName.trim();

    if (!name) return;

    const project = {
      id: crypto.randomUUID(),
      name,
      createdAt: new Date().toLocaleDateString(),
      documents: []
    };

    setProjects(previous => [project, ...previous]);
    setActiveProject(project.id);
    setProjectName('');
    setModal(false);

    navigate('Projects');
    setNotice('Project created successfully.');
  }

  function openProject(id) {
    setActiveProject(id);
    navigate('Documents');
  }

  function deleteProject(id) {
    const project = projects.find(item => item.id === id);

    if (!project) return;

    const confirmed = window.confirm(
      `Delete "${project.name}" and its selected documents?`
    );

    if (!confirmed) return;

    setProjects(previous =>
      previous.filter(item => item.id !== id)
    );

    if (activeProject === id) {
      setActiveProject(null);
    }

    setNotice('Project deleted.');
  }

  // DOCUMENT MANAGEMENT

  function selectFiles() {
    if (!selectedProject) {
      if (projects.length === 0) {
        setModal(true);
      } else {
        navigate('Documents');
        setNotice('Please select a project first.');
      }
      return;
    }

    fileInput.current?.click();
  }

  function addDocuments(event) {
    const files = Array.from(event.target.files || []);

    if (!activeProject || files.length === 0) {
      event.target.value = '';
      return;
    }

    const allowedExtensions = [
      'pdf',
      'docx',
      'pptx',
      'txt',
      'md'
    ];

    const acceptedFiles = files.filter(file =>
      allowedExtensions.includes(
        file.name.split('.').pop().toLowerCase()
      )
    );

    if (acceptedFiles.length === 0) {
      setNotice('No supported documents were selected.');
      event.target.value = '';
      return;
    }

    const newDocuments = acceptedFiles.map(file => ({
      id: crypto.randomUUID(),
      name: file.name,
      size: file.size,
      type: file.name.split('.').pop().toUpperCase(),
      file
    }));

    setProjects(previous =>
      previous.map(project =>
        project.id === activeProject
          ? {
              ...project,
              documents: [
                ...project.documents,
                ...newDocuments
              ]
            }
          : project
      )
    );

    navigate('Documents');

    setNotice(
      `${newDocuments.length} document(s) selected locally. ` +
      (files.length !== acceptedFiles.length
        ? 'Unsupported files were skipped.'
        : 'Server upload is not connected yet.')
    );

    event.target.value = '';
  }

  function removeDocument(projectId, documentId) {
    setProjects(previous =>
      previous.map(project =>
        project.id === projectId
          ? {
              ...project,
              documents: project.documents.filter(
                document => document.id !== documentId
              )
            }
          : project
      )
    );

    setNotice('Document removed.');
  }

  function formatSize(bytes) {
    if (bytes < 1024) {
      return `${bytes} B`;
    }

    if (bytes < 1048576) {
      return `${(bytes / 1024).toFixed(1)} KB`;
    }

    return `${(bytes / 1048576).toFixed(1)} MB`;
  }

  // DASHBOARD STATISTICS

  const stats = [
    {
      label: 'Total projects',
      value: projects.length,
      icon: Layers,
      color: 'purple'
    },
    {
      label: 'Documents',
      value: documents.length,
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

  // PROJECTS PANEL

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
            onClick={() => setModal(true)}
          >
            <Plus size={16} />
            New project
          </button>
        </div>

        {projects.length === 0 ? (
          <div className="empty-state">
            <FolderOpen size={42} />

            <h3>No projects yet</h3>

            <p>
              Create your first document analysis workspace.
            </p>

            <button
              className="primary-button"
              onClick={() => setModal(true)}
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
                      {project.documents.length} documents
                      {' · '}
                      {project.createdAt}
                    </span>
                  </div>

                  <ChevronRight size={18} />
                </button>

                <button
                  className="icon-button danger"
                  aria-label={`Delete ${project.name}`}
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

  // DOCUMENTS PANEL

  function renderDocuments() {
    return (
      <section className="panel">
        <div className="section-heading">
          <div>
            <h2>Document library</h2>
            <p>Manage your source documents.</p>
          </div>

          <button
            className="primary-button"
            onClick={selectFiles}
          >
            <Upload size={17} />
            Add files
          </button>
        </div>

        <select
          className="project-select"
          aria-label="Select project"
          value={activeProject || ''}
          onChange={event =>
            setActiveProject(event.target.value || null)
          }
        >
          <option value="">All projects</option>

          {projects.map(project => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>

        {visibleDocuments.length === 0 ? (
          <div className="empty-state">
            <FileText size={42} />

            <h3>No documents yet</h3>

            <p>
              Add PDF, DOCX, PPTX, TXT or Markdown files
              to your workspace.
            </p>

            <button
              className="secondary-button"
              onClick={selectFiles}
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
                  </span>
                </div>

                <span className="file-status">
                  Selected
                </span>

                <button
                  className="icon-button danger"
                  aria-label={`Remove ${document.name}`}
                  onClick={() =>
                    removeDocument(
                      document.projectId,
                      document.id
                    )
                  }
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

  // GLOBAL SEARCH RESULTS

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
                {totalResults !== 1 ? 's' : ''} found
              </h2>

              <p>Showing results for "{query.trim()}"</p>
            </div>

            <button
              className="secondary-button"
              onClick={() => setQuery('')}
            >
              <X size={16} />
              Clear search
            </button>
          </div>

          {totalResults === 0 && (
            <div className="empty-state">
              <Search size={46} />

              <h3>No results found</h3>

              <p>
                Try searching for a different project
                name, filename or document type.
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
                      {' · '}
                      {project.createdAt}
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
                  onClick={() =>
                    openProject(document.projectId)
                  }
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

  // MAIN APPLICATION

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
            <h2>
              Verity<span>.</span>
            </h2>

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
          onClick={() => {
            setMobileMenu(false);
            setModal(true);
          }}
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
                className={
                  `nav-item ${
                    page === item.name && !isSearching
                      ? 'active'
                      : ''
                  }`
                }
                onClick={() => navigate(item.name)}
              >
                <Icon size={19} />
                <span>{item.name}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="workspace-info">
            <span className="online-dot" />
            Development workspace
          </div>

          <p>VERITY · v0.2.0</p>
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

          {/* GLOBAL SEARCH BAR */}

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

          <div className="avatar">V</div>
        </header>

        <div className="content">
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

          {/* SEARCH PAGE */}

          {isSearching && renderSearch()}

          {/* OVERVIEW PAGE */}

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
                    and discover the evidence behind
                    information.
                  </p>

                  <button
                    className="primary-button"
                    onClick={() => setModal(true)}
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
                      <div
                        className={`stat-icon ${stat.color}`}
                      >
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

                      <p>
                        Add sources to your workspace.
                      </p>
                    </div>
                  </div>

                  <button
                    className="upload-zone"
                    onClick={selectFiles}
                  >
                    <Upload size={34} />

                    <strong>
                      Select your documents
                    </strong>

                    <span>
                      PDF, DOCX, PPTX, TXT, MD
                    </span>
                  </button>

                  <p className="small-note">
                    Active project:{' '}
                    {selectedProject?.name ||
                      'None selected'}
                  </p>
                </section>
              </div>
            </>
          )}

          {/* PROJECTS PAGE */}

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

          {/* DOCUMENTS PAGE */}

          {!isSearching && page === 'Documents' && (
            <>
              <div className="page-heading">
                <span className="eyebrow">
                  SOURCE MANAGEMENT
                </span>

                <h1>Documents</h1>

                <p>
                  Manage and organize your source material.
                </p>
              </div>

              {renderDocuments()}
            </>
          )}

          {/* UPCOMING FEATURES */}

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
                  This module will be connected during
                  the upcoming implementation stages.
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

      {/* HIDDEN FILE SELECTOR */}

      <input
        type="file"
        ref={fileInput}
        multiple
        accept=".pdf,.docx,.pptx,.txt,.md"
        onChange={addDocuments}
        hidden
      />

      {/* CREATE PROJECT MODAL */}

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
                setModal(false);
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
                onClick={() => setModal(false)}
              >
                <X size={22} />
              </button>
            </div>

            <p>
              Create a dedicated workspace for your
              document analysis.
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
              placeholder="e.g. Research comparison"
              onChange={event =>
                setProjectName(event.target.value)
              }
            />

            <div className="modal-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => setModal(false)}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="primary-button"
              >
                Create project
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
