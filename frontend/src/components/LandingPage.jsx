
import React, { useState } from "react";

import {
  ArrowUpRight, ArrowRight, Menu, X, Search,
  ShieldCheck, FileText, Layers, Activity,
  Database, Network, Sparkles, ChevronLeft,
  ChevronRight
} from "lucide-react";

import "./LandingPage.css";

const sections = [
  ["Products", "#products"],
  ["How it works", "#how"],
  ["Verity Lab", "#lab"],
  ["Pricing", "#pricing"],
  ["Trust Center", "#trust"],
  ["About", "#about"],
  ["FAQ", "#faq"]
];

const slides = [
  {
    eyebrow: "EVIDENCE-FIRST INTELLIGENCE",
    title: "Beyond information.",
    subtitle: "Towards truth.",
    description:
      "Explore claims, examine their sources and bring clarity to complex documents."
  },
  {
    eyebrow: "DOCUMENT INTELLIGENCE",
    title: "Less searching.",
    subtitle: "More understanding.",
    description:
      "Organize PDFs, presentations and documents inside one intelligent workspace."
  },
  {
    eyebrow: "BUILT AROUND EVIDENCE",
    title: "Every claim.",
    subtitle: "A source.",
    description:
      "Trace extracted statements back to their original document locations."
  }
];

const features = [
  {
    icon: FileText,
    number: "01",
    title: "Document Intelligence",
    description:
      "Explore PDFs, presentations, Word documents and text files.",
    status: "Available"
  },
  {
    icon: ShieldCheck,
    number: "02",
    title: "Evidence Explorer",
    description:
      "Inspect extracted claims and their exact supporting quotations.",
    status: "Available"
  },
  {
    icon: Activity,
    number: "03",
    title: "Background Analysis",
    description:
      "Queue multiple documents and monitor saved processing progress.",
    status: "Available"
  },
  {
    icon: Database,
    number: "04",
    title: "Intelligent Caching",
    description:
      "Reuse compatible saved results instead of repeating AI inference.",
    status: "Available"
  },
  {
    icon: Network,
    number: "05",
    title: "Conflict Intelligence",
    description:
      "Compare statements and investigate contradictions across documents.",
    status: "In development"
  },
  {
    icon: Sparkles,
    number: "06",
    title: "Factual Verification",
    description:
      "Investigate incorrect information and explore evidence-based corrections.",
    status: "In development"
  }
];

const questions = [
  [
    "What is Verity?",
    "Verity is an evidence-first document intelligence workspace. It extracts claims and connects them to their original sources."
  ],
  [
    "Which documents can I upload?",
    "The current workspace supports PDF, DOCX, PPTX, TXT and Markdown files, subject to upload limits."
  ],
  [
    "Does Verity guarantee that information is correct?",
    "No. Matching a quotation confirms that the text appears in its source, not that the statement is factually correct. Factual verification is still in development."
  ],
  [
    "Can I analyse multiple documents?",
    "Yes. Documents can be submitted to the analysis queue. Processing continues independently of sidebar navigation while the backend worker is running."
  ],
  [
    "Are paid subscriptions available?",
    "Subscription plans are being developed. Payments and commercial subscriptions are not currently enabled."
  ]
];

export default function LandingPage({
  onSignIn,
  onSignUp
}) {
  const [slide, setSlide] = useState(0);
  const [menu, setMenu] = useState(false);
  const [query, setQuery] = useState("");
  const [evidence, setEvidence] = useState(false);

  const current = slides[slide];

  const navigate = direction => {
    setSlide(value =>
      (value + direction + slides.length) % slides.length
    );
  };

  return (
    <div className="vl-page">

      <header className="vl-header">
        <a className="vl-brand" href="#home">
          <span className="vl-logo">V</span>
          VERITY<span>.</span>
        </a>

        <div className="vl-auth">
          <button className="vl-link" onClick={onSignIn}>
            Sign in
          </button>
          <button className="vl-white" onClick={onSignUp}>
            Sign up <ArrowUpRight size={15} />
          </button>
        </div>

        <div className="vl-header-right">
          <button
            className="vl-icon"
            aria-label="Search website"
            onClick={() => setMenu(true)}
          >
            <Search size={21} />
          </button>

          <button
            className="vl-icon"
            aria-label={menu ? "Close menu" : "Open menu"}
            aria-expanded={menu}
            aria-controls="vl-menu"
            onClick={() => setMenu(value => !value)}
          >
            {menu ? <X size={25} /> : <Menu size={25} />}
          </button>
        </div>
      </header>

      {menu && (
        <nav id="vl-menu" className="vl-menu">
          <div className="vl-search">
            <Search size={20} />
            <input
              aria-label="Search website sections"
              placeholder="Search Verity"
              value={query}
              onChange={event => setQuery(event.target.value)}
            />
          </div>

          {sections
            .filter(([name]) =>
              name.toLowerCase().includes(query.toLowerCase())
            )
            .map(([name, href]) => (
              <a
                key={href}
                href={href}
                onClick={() => setMenu(false)}
              >
                {name} <ArrowUpRight size={20} />
              </a>
            ))}

          {!sections.some(([name]) =>
            name.toLowerCase().includes(query.toLowerCase())
          ) && <p>No matching sections.</p>}
        </nav>
      )}

      <main>

        <section id="home" className="vl-hero">
          <div className="vl-orbit" aria-hidden="true">
            <svg viewBox="0 0 600 380">
              <defs>
                <radialGradient id="vl-halo">
                  <stop offset="0%" stopColor="#303030" />
                  <stop offset="100%" stopColor="#000000" />
                </radialGradient>
              </defs>

              <rect width="600" height="380" fill="url(#vl-halo)" />

              <g className="vl-rings">
                {Array.from({length: 26}, (_, i) => (
                  <ellipse
                    key={i}
                    cx="300"
                    cy="190"
                    rx={142 + i * 2}
                    ry={24 + i * 2.6}
                    transform={`rotate(${i * 7} 300 190)`}
                    fill="none"
                    stroke="#c4c4c4"
                    strokeWidth=".8"
                    opacity={.16 + i * .02}
                  />
                ))}
              </g>

              <path
                d="M232 120 H260 L300 202 L340 120 H368 L300 264 Z"
                fill="#f5f5f5"
              />
            </svg>
          </div>

          <div className="vl-hero-copy" key={slide}>
            <p className="vl-eyebrow">{current.eyebrow}</p>

            <h1>
              {current.title}
              <span>{current.subtitle}</span>
            </h1>

            <p className="vl-lead">{current.description}</p>

            <div className="vl-buttons">
              <button className="vl-white" onClick={onSignUp}>
                Get started <ArrowUpRight size={19} />
              </button>

              <a className="vl-outline" href="#lab">
                Explore demo <ArrowRight size={18} />
              </a>
            </div>
          </div>

          <div className="vl-carousel">
            <button
              className="vl-icon"
              aria-label="Previous slide"
              onClick={() => navigate(-1)}
            >
              <ChevronLeft />
            </button>

            {slides.map((_, index) => (
              <button
                key={index}
                className={slide === index ? "selected" : ""}
                aria-label={`Show slide ${index + 1}`}
                aria-pressed={slide === index}
                onClick={() => setSlide(index)}
              >
                0{index + 1}
              </button>
            ))}

            <button
              className="vl-icon"
              aria-label="Next slide"
              onClick={() => navigate(1)}
            >
              <ChevronRight />
            </button>
          </div>
        </section>

        <section className="vl-section" id="products">
          <p className="vl-eyebrow">OUR TECHNOLOGY</p>
          <h2>Intelligence, reimagined.</h2>
          <p className="vl-lead">
            A connected workspace for document understanding.
          </p>

          <div className="vl-grid">
            {features.map(feature => {
              const Icon = feature.icon;

              return (
                <article className="vl-feature" key={feature.title}>
                  <div className="vl-feature-top">
                    <span>{feature.number}</span>
                    <span>{feature.status}</span>
                  </div>
                  <Icon size={43} strokeWidth={1.2} />
                  <h3>{feature.title}</h3>
                  <p>{feature.description}</p>
                </article>
              );
            })}
          </div>
        </section>

        <section className="vl-section" id="how">
          <p className="vl-eyebrow">THE PROCESS</p>
          <h2>From documents to evidence.</h2>

          <div className="vl-grid vl-three">
            {[
              ["01", "Upload", "Add supported documents to your workspace."],
              ["02", "Analyse", "Submit documents for AI-assisted claim extraction."],
              ["03", "Explore", "Review claims and their original supporting evidence."]
            ].map(([number, title, text]) => (
              <article className="vl-feature" key={number}>
                <span className="vl-step">{number}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="vl-section" id="lab">
          <p className="vl-eyebrow">VERITY LAB</p>
          <h2>Experience the evidence.</h2>

          <div className="vl-demo">
            <div>
              <Layers size={42} strokeWidth={1.2} />
              <h3>Explore a sample analysis</h3>
              <p>
                See how Verity connects an extracted claim
                to its original document.
              </p>
              <small>Illustrative demo — no live AI inference.</small>
            </div>

            <article className="vl-sample">
              <span className="vl-eyebrow">EXAMPLE CLAIM</span>
              <h3>The report contains three sections.</h3>
              <p>Source: Sample report · Page 1</p>

              <button
                className="vl-outline"
                aria-expanded={evidence}
                onClick={() => setEvidence(value => !value)}
              >
                {evidence ? "Hide evidence" : "View evidence"}
                <ArrowUpRight size={16} />
              </button>

              {evidence && (
                <div className="vl-evidence">
                  <p>"The report contains three sections."</p>
                  <strong>Exact quotation matched</strong>
                  <p>
                    This establishes source matching,
                    not factual verification.
                  </p>
                </div>
              )}
            </article>
          </div>
        </section>

        <section className="vl-section" id="pricing">
          <p className="vl-eyebrow">PLANS</p>
          <h2>Intelligence for everyone.</h2>
          <p className="vl-lead">
            Proposed subscription plans. Final pricing and
            usage limits will be announced before launch.
          </p>

          <div className="vl-grid vl-three">
            {[
              ["Free", "Explore", "Core document and evidence tools."],
              ["Pro", "Planned", "Advanced verification and larger usage allowances."],
              ["Business", "Planned", "Team workspaces and professional reporting."]
            ].map(([name, status, text]) => (
              <article className="vl-feature" key={name}>
                <span className="vl-eyebrow">{status}</span>
                <h3>{name}</h3>
                <p>{text}</p>
                {name === "Free" && (
                  <button className="vl-white" onClick={onSignUp}>
                    Create account
                  </button>
                )}
              </article>
            ))}
          </div>
        </section>

        <section className="vl-section" id="trust">
          <p className="vl-eyebrow">TRUST CENTER</p>
          <h2>Evidence before conclusions.</h2>

          <div className="vl-grid vl-three">
            {[
              ["Account isolation", "Access to saved documents and analyses is restricted by account-level database policies."],
              ["Source transparency", "Extracted claims retain links to their original source quotations."],
              ["AI limitations", "AI-generated classifications can contain errors. Review warnings and coverage limitations remain visible."]
            ].map(([title, text]) => (
              <article className="vl-feature" key={title}>
                <ShieldCheck size={28} strokeWidth={1.4} />
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="vl-section" id="about">
          <p className="vl-eyebrow">ABOUT VERITY</p>
          <h2>Information deserves scrutiny.</h2>

          <p className="vl-lead">
            Verity is being developed to help people move
            beyond simply reading information towards
            examining its evidence, context and reliability.
          </p>

          <button className="vl-white" onClick={onSignUp}>
            Explore the workspace <ArrowUpRight size={18} />
          </button>
        </section>

        <section className="vl-section" id="faq">
          <p className="vl-eyebrow">QUESTIONS</p>
          <h2>Frequently asked.</h2>

          {questions.map(([question, answer]) => (
            <details key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </section>

        <section className="vl-cta">
          <h2>Discover what lies behind the information.</h2>
          <button className="vl-white" onClick={onSignUp}>
            Get started with Verity <ArrowUpRight size={19} />
          </button>
        </section>
      </main>

      <footer className="vl-footer">
        <a className="vl-brand" href="#home">VERITY.</a>

        <div className="vl-footer-grid">
          {[
            ["Products", [
              ["Document Intelligence", "#products"],
              ["Evidence Explorer", "#products"],
              ["Background Analysis", "#products"]
            ]],
            ["Explore", [
              ["How it works", "#how"],
              ["Verity Lab", "#lab"],
              ["Pricing", "#pricing"]
            ]],
            ["Company", [
              ["About Verity", "#about"],
              ["Our mission", "#about"]
            ]],
            ["Trust & Support", [
              ["Trust Center", "#trust"],
              ["Frequently asked questions", "#faq"]
            ]]
          ].map(([title, links]) => (
            <div className="vl-footer-group" key={title}>
              <h4>{title}</h4>
              {links.map(([name, href]) => (
                <a key={name} href={href}>{name}</a>
              ))}
            </div>
          ))}
        </div>

        <div className="vl-footer-bottom">
          <span>English</span>
          <a href="#home">Back to top ↑</a>
        </div>

        <p>© {new Date().getFullYear()} Verity.</p>
        <p>Evidence-first document intelligence · Development preview</p>
      </footer>
    </div>
  );
}
