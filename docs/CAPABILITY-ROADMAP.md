# ALO BRAHMA Capability Roadmap

Working title: **One Server Brain, Multiple AI Capabilities, One Control Dashboard.**

This document maps the owner's requested capability list against the repository as it is now. It is a planning record, not a release claim. It does not change any code.

## How to read the status

| Status | Meaning |
|---|---|
| IMPLEMENTED | Code exists in the repo. Not re-verified in this review. |
| PARTIAL | Some of the capability exists, with a named gap. |
| PLANNED | Appears only in the catalog, docs or data files. No working code. |
| NOT STARTED | No code or plan found in the repo. |
| OWNER DECISION | Needs a policy, consent or account decision before work starts. |

Evidence paths are relative to the repo root. "Catalog" means `server/brahma/catalog.ts`.

The owner's list is the source for sections 1–12. Section 13 adds capabilities that were not in the list. Section 14 lists the decisions the owner needs to make.

---

## 1. Advanced AI Intelligence

| Item | Status | Evidence / gap |
|---|---|---|
| Multi-model intelligence and automatic model selection | PARTIAL | `server/brahma/providers.ts` `routeTask` picks Ollama, then the local gateway, then Gemini if egress is allowed. It ignores task content. Cloud egress is off (D4). |
| Complex reasoning and multi-step problem solving | PARTIAL | `server/brahma/evolution.ts` has a tool-trace loop and dependency-grouped plan waves. Reasoning quality is unmeasured. |
| Deep research and source verification | PARTIAL | `server/brahma/knowledge.ts` grounded search with citations (catalog #23). No independent source-verification step. |
| Planning, decision support, task decomposition | PARTIAL | Plan waves in `evolution.ts`; step tracking in `server/brahma/taskState.ts` (Pass 4). |
| Context-aware conversation | PARTIAL | Pass 4: conversation history and owner memory in `chatCore.ts` and `conversation.ts`. Tested against a stub model only. |
| Long-term personal and project memory | PARTIAL | Pass 4 memory categories in `memoryEngine.ts`. Retention is not enforced. |
| Memory search, summarisation and retrieval | PARTIAL | Retrieval routes exist. Summary is a count and term list, not a model summary. |
| Bangla, English and other languages | PARTIAL | Bangla and English reply rules in `conversation.ts`. Other languages not verified. |
| Document understanding | PARTIAL | DOCX, XLSX and PDF text in `server/brahma/documents.ts`. |
| Image understanding | PARTIAL | OCR only, via `server/brahma/ocr.ts` (tesseract, eng and ben). No general vision model. |
| Audio understanding | PARTIAL | Transcription route `/voice/transcribe` via `server/brahma/voiceServices.ts`. Needs a configured service. |
| Video understanding | NOT STARTED | No video analysis code. |
| Structured data extraction | NOT STARTED | Spreadsheet read exists; extraction into a schema does not. |
| AI-generated reports and presentations | PARTIAL | PPTX, DOCX, XLSX and PDF generation in `documents.ts` (pptxgenjs, docx, pdf-lib). Output quality not re-checked here. |

## 2. Full Computer and Browser Automation

| Item | Status | Evidence / gap |
|---|---|---|
| Server-hosted Chrome and Chromium control | NOT STARTED | `server/zaraCapabilities.ts` only writes Playwright plan text. Nothing launches a browser. |
| Multiple browser sessions | NOT STARTED | — |
| Virtual desktop and remote GUI control | NOT STARTED | — |
| Mouse, keyboard and screen interaction | NOT STARTED | — |
| Website login and session management | NOT STARTED | Needs the vault (section 11) and an owner decision on stored credentials. |
| Form filling and file upload | NOT STARTED | — |
| Website testing and bug detection | NOT STARTED | — |
| Web scraping and data collection | PARTIAL | SSRF-safe fetch-level inspector (catalog #14). No rendered-page scraping. |
| Browser-based research | PARTIAL | Same as above. |
| Screenshot and screen recording analysis | NOT STARTED | OCR works on uploaded images only. |
| Website monitoring and automated alerts | PARTIAL | `dns.verify` and `tls.verify` operations in `server/brahma/hostExecutor.ts`. No scheduled monitor or alert delivery. |
| Coordinated workflow across several websites | NOT STARTED | — |

## 3. Advanced AI Coding Factory

| Item | Status | Evidence / gap |
|---|---|---|
| Full repository understanding | PARTIAL | `server/brahma/codingWorkspace.ts`: clone, files, diff, lint check. No index or semantic map. |
| AI software architect | NOT STARTED | No architect agent in the catalog. |
| AI frontend and backend developer | PARTIAL | Developer agent writes code in a sandbox only (catalog). |
| Database architect and query optimiser | NOT STARTED | Data agent `query-authorized-db` is named in the catalog, not implemented. |
| Automatic debugging and error fixing | PARTIAL | Auto-heal proposes patches (`propose-patch`); the owner approves. |
| Refactoring and performance optimisation | NOT STARTED | — |
| Automated test generation | NOT STARTED | — |
| Security code review | PARTIAL | Security agent is read-only policy audit (catalog). No code-review pass. |
| Dependency vulnerability analysis | NOT STARTED | No `npm audit` or `pip-audit` step in the repo. |
| Git branch and pull request management | IMPLEMENTED | Branch, commit, push and PR go through approvals (`codingWorkspace.ts`, `github.ts`, approval tests). |
| Multi-agent parallel coding | PARTIAL | Dependency waves in `evolution.ts`. Parallel execution not verified. |
| Automatic documentation generation | NOT STARTED | — |
| API development and integration | NOT STARTED | Integration exists (section 10). API generation does not. |
| Website and mobile app development | NOT STARTED | — |
| Controlled self-improvement | PARTIAL | Skill sandbox (`skillCrucible.ts`) and evolution loop. Gated. Deploy approval is D1. |
| Code rollback and recovery | PARTIAL | Restic backups (`server/brahma/backup.ts`). No code-level rollback verified. |

## 4. AI Agent Creation System

| Item | Status | Evidence / gap |
|---|---|---|
| Create agents to fit a need | NOT STARTED | Fixed list of 9 agents in the catalog. |
| Per-agent tools and skills | PARTIAL | Tool list per agent in the catalog. Skill registry in `skillCrucible.ts`. |
| Agent-to-agent communication | NOT STARTED | Mentioned in `evolution.ts`. No protocol. |
| Agent marketplace and skill library | NOT STARTED | Local skill factory only. |
| Agent scheduling | PLANNED | Catalog #20 "AI Scheduler" is planned. `schedule-task` tool named only. |
| Parallel agent execution | NOT STARTED | — |
| Agent performance evaluation | NOT STARTED | — |
| Agent failure detection and recovery | PARTIAL | Auto-heal covers services. Pass 4 `TaskState` records blocked and failed steps. Not wired to agents. |
| Agent permission management | PARTIAL | Approvals, capability tokens, and roles. No per-agent permission policy. |
| Reusable workflow templates | NOT STARTED | — |
| Agent version control | NOT STARTED | — |

## 5. Voice and Multimodal AI

| Item | Status | Evidence / gap |
|---|---|---|
| Natural voice conversation | PARTIAL | Browser Web Speech API in `src/services/VoiceAgent.ts`. Local voice services depend on configuration (`docs/VOICE-SETUP.md`). |
| Continuous voice interaction | PARTIAL | Same as above. |
| Voice activity detection | NOT STARTED | No VAD code. |
| Wake-word support | NOT STARTED | Stated as not claimed in `integrations2.ts`. Needs a native service. |
| Speech-to-text | PARTIAL | `voiceServices.ts` transcription route. |
| Text-to-speech | PARTIAL | Browser speech in `VoiceAgent.ts`. Local TTS is configuration-dependent. |
| Voice command execution | PARTIAL | Voice text goes to the chat pipeline. Gateway rules apply. |
| Speaker identification with consent | OWNER DECISION | Biometric data needs a consent policy first. Not started. |
| Real-time audio processing | NOT STARTED | Browser only. |
| Image understanding | PARTIAL | OCR only (section 1). |
| Video summarisation | NOT STARTED | — |
| OCR and handwriting recognition | PARTIAL | Printed text via tesseract (eng, ben). Handwriting not tested. |
| PDF and scanned document understanding | PARTIAL | PDF text layer in `documents.ts`. Scanned PDFs go through OCR. OCRmyPDF is planned. |
| Meeting transcription and action-item extraction | NOT STARTED | Short-clip transcription only. No action-item extraction. |

## 6. Business and Office Automation

| Item | Status | Evidence / gap |
|---|---|---|
| Email reading, drafting and sending | NOT STARTED | `google-workspace` integration is opt-in OAuth, planned (catalog). Sending must be approval-gated. |
| Calendar and meeting management | PLANNED | Same integration as above. |
| Task and project management | PARTIAL | Agent tasks (`agentTasks.ts`) and `TaskState`. No human project board. |
| CRM automation | OWNER DECISION | No CRM module in this repo. Owner must say where the existing CRM lives (see section 7). |
| Customer support automation | PARTIAL | Public `customerChat.ts`, isolated from owner memory and retrieval namespace `customer`. |
| Lead collection and follow-up | NOT STARTED | — |
| Document generation | PARTIAL | `documents.ts` (DOCX, XLSX, PPTX, PDF). |
| Invoice and quotation generation | NOT STARTED | No invoice template or numbering. |
| Spreadsheet analysis | PARTIAL | XLSX read in `documents.ts`. No analysis step. |
| Business report generation | PARTIAL | Document generation (above). |
| WhatsApp integration through authorised APIs | OWNER DECISION | Only an Android launch hint in `zaraCapabilities.ts`. Needs an official API account and a messaging policy. |
| Social media scheduling | NOT STARTED | — |
| Marketing campaign analysis | NOT STARTED | — |
| Automated workflow approvals | PARTIAL | `approvals.ts` with server-derived action levels. Not yet a workflow engine. |

## 7. Education Consultancy Intelligence

No student, university, course, application or visa code was found in this repo (searched for "student" and "university": no matches). Every item below is NOT STARTED in this repo.

| Item | Status | Evidence / gap |
|---|---|---|
| Student profile management | NOT STARTED | Owner must confirm where the existing education CRM lives. |
| University and course matching | NOT STARTED | — |
| Country and institution comparison | NOT STARTED | — |
| Admission requirement analysis | NOT STARTED | Requirements change. Every answer needs a source and a "last checked" date. |
| Document checklist generation | NOT STARTED | — |
| Application progress tracking | NOT STARTED | — |
| Offer letter tracking | NOT STARTED | — |
| Scholarship matching | NOT STARTED | — |
| Student communication automation | NOT STARTED | Blocked on the messaging policy (section 6). |
| Visa document organisation | NOT STARTED | Personal data. Needs retention rules (section 13). |
| Application deadline monitoring | NOT STARTED | — |
| Agent and university relationship management | NOT STARTED | — |
| Student performance and conversion analytics | NOT STARTED | — |

## 8. Server and DevOps Intelligence

| Item | Status | Evidence / gap |
|---|---|---|
| Server health monitoring | IMPLEMENTED | `server/brahma/health.ts` (CPU, RAM, disk). |
| CPU, RAM, disk and network monitoring | PARTIAL | CPU, RAM and disk in `health.ts`. No network metrics found. |
| Application performance monitoring | NOT STARTED | — |
| Log analysis | NOT STARTED | — |
| Service failure detection | IMPLEMENTED | Auto-heal incidents, and the read-only `service.status` operation in `hostExecutor.ts`. |
| Automated recovery with approval policies | PARTIAL | Auto-heal proposes fixes. Approval-gated. |
| Deployment automation | OWNER DECISION | Deploy approval is D1. |
| Backup and restore management | IMPLEMENTED | `ubuntu/` restic scripts, `server/brahma/backup.ts`, `backup.verify` operation and `verify-restore` route. |
| Database health monitoring | NOT STARTED | — |
| SSL and domain monitoring | PARTIAL | `tls.verify` and `dns.verify` operations. No scheduled checks or alerts. |
| DNS management | NOT STARTED | Verification only. No record changes. |
| Security event detection | IMPLEMENTED | Security events list and flagged counts (`/security/events`). |
| Infrastructure capacity planning | NOT STARTED | — |
| Workload distribution between Server A and B | PARTIAL | Catalog #19 "partial". Server B is standby. |
| Verified disaster recovery | PARTIAL | `docs/DISASTER-RECOVERY.md` and restore verification. Full DR drill not recorded. |
| Deployment rollback | NOT STARTED | — |
| Container management | PARTIAL | Read-only `docker ps` in `serverAgent.ts`. No start or stop. |
| Multi-server orchestration | NOT STARTED | — |

## 9. Personal AI Workspace

| Item | Status | Evidence / gap |
|---|---|---|
| Personal AI knowledge base | PARTIAL | RAG in `rag.ts` and `knowledge.ts`. |
| File and folder search | NOT STARTED | No search over the owner's file system. |
| Project-specific memory | PARTIAL | `project` memory category (Pass 4). |
| Personal task assistant | PARTIAL | `TaskState` and agent tasks. Owner-only. |
| Notes and document management | PARTIAL | Documents can be generated and read. No notes app. |
| Research workspace | PARTIAL | Knowledge research (catalog #23). |
| AI-powered search across authorised files | PARTIAL | RAG over ingested documents. Authorisation scope not separately tested. |
| Conversation history search | NOT STARTED | Conversations can be listed and read. No search. |
| Cross-project context retrieval | NOT STARTED | Projects use separate namespaces, so retrieval does not cross them. |
| Custom AI personalities and response preferences | PARTIAL | `setPersonality` and `getPersonality` (Pass 4), plus the preference memory category. |
| User-defined workflows | PARTIAL | Workflow composer, catalog #24 "partial". |
| Personal productivity analytics | NOT STARTED | — |

## 10. Advanced Automation and Integration

| Item | Status | Evidence / gap |
|---|---|---|
| MCP server discovery and controlled connection | PARTIAL | Namespace gateway with an allowlist in `server.ts`. Discovery is deliberately absent. Arbitrary servers are not connected automatically. |
| External API integration | PARTIAL | Provider layer in `providers.ts`. |
| Webhook management | NOT STARTED | Named only in a data file. |
| Third-party application integration | PARTIAL | GitHub, Spotify OAuth, Home Assistant. |
| Scheduled automation | PARTIAL | `schedule-task` tool name in the automation agent. Scheduler planned. |
| Event-triggered workflows | NOT STARTED | — |
| Conditional automation | NOT STARTED | — |
| Workflow builder | PARTIAL | Workflow composer, catalog #24 "partial". |
| Cross-platform data synchronisation | NOT STARTED | — |
| Database connectors | PLANNED | `query-authorized-db` tool in the catalog. No connector. |
| GitHub integration | IMPLEMENTED | Branches, commits, pulls, issues (`github.ts`). Push and PR are approval-gated. |
| Email and calendar integrations | PLANNED | Google Workspace, opt-in OAuth (catalog). |
| Cloud storage integrations | NOT STARTED | — |
| Messaging platform integrations | NOT STARTED | — |

## 11. Security and Governance

| Item | Status | Evidence / gap |
|---|---|---|
| Owner-controlled permission system | IMPLEMENTED | Owner token, roles, and approvals (`securityGateway.ts`, `approvals.ts`). |
| Separate customer and owner environments | PARTIAL | `customerChat.ts` is isolated. Pass 4 isolation tests (15, 16). |
| Role-based and attribute-based access control | PARTIAL | RBAC (guest, operator, owner). No ABAC. |
| Secure secret vault | PARTIAL | Environment and systemd credentials, with redaction. No vault service. |
| Encrypted memory and storage | NOT STARTED | No encryption at rest found (`createCipheriv` and similar: no matches). Memory and conversation stores are plain JSON. |
| Action-specific approval | IMPLEMENTED | `approvals.ts`. Action level derived on the server by `classifyPreview` in `orchestrator.ts`. |
| Immutable audit trail | IMPLEMENTED | Hash-chain audit (catalog layer 15). Tamper-evident, not write-once storage. |
| Prompt injection protection | PARTIAL | `scanPromptInjection` in the chat pipeline. Pass 4 excludes unsafe memory. |
| Data leakage prevention | PARTIAL | `redactSecrets`, owner-only memory, export excludes credentials. |
| Network and API access policies | PARTIAL | Egress allowlist. Cloud egress off (D4). |
| Agent sandboxing | PARTIAL | `sandboxRunner.ts`, `hostExecutor.ts` allowlist, Crucible sandbox. |
| Session isolation | PARTIAL | Per-session conversations. Not tested across concurrent users. |
| Security incident alerts | PARTIAL | Incidents and security events exist. Alert delivery not verified. |
| Backup integrity verification | PARTIAL | `verify-restore` route and sha256 in backup records. |
| Emergency system shutdown | NOT STARTED | No kill switch in code (searched: no matches). See section 13. |
| Recovery and rollback controls | PARTIAL | Restic and restore verification. |

## 12. Advanced Platform Capabilities

| Item | Status | Evidence / gap |
|---|---|---|
| AI application builder | NOT STARTED | — |
| AI website builder | NOT STARTED | — |
| AI mobile app builder | NOT STARTED | — |
| AI workflow builder | PARTIAL | Workflow composer (catalog #24). |
| AI database builder | NOT STARTED | — |
| AI API builder | NOT STARTED | — |
| AI chatbot builder | NOT STARTED | A customer chatbot exists (`customerChat.ts`). No builder for others. |
| AI image generation | NOT STARTED | — |
| AI video generation | NOT STARTED | — |
| AI presentation generation | PARTIAL | PPTX generation (section 1). |
| AI document and PDF generation | IMPLEMENTED | `documents.ts`. |
| Data visualisation and analytics | NOT STARTED | Dashboard tiles only. |
| Custom model deployment | NOT STARTED | — |
| Local model management | PARTIAL | Ollama setup (`docs/OLLAMA-SETUP.md`) and model listing. |
| Model benchmarking | NOT STARTED | — |
| Intelligent workload routing | PARTIAL | Simple provider order (section 1). |
| Cost and token usage management | NOT STARTED | No token or cost accounting. |
| Automatic capacity planning | NOT STARTED | — |
| Multi-user workspace management | NOT STARTED | Only owner and customer roles exist. |

---

## 13. Additional capabilities (proposed, not in the owner's list)

These come from general knowledge of how personal AI systems are built and run. They are proposals. None is scheduled.

### Safety and governance (recommended first)

1. **Kill switch.** One owner action stops all agents, queues and outbound calls. Restarting needs approval. Currently NOT STARTED, and it is listed in section 11.
2. **Encryption at rest** for memory, conversations and audit payloads. The key comes from systemd credentials or the environment, never from the repo. Currently NOT STARTED.
3. **Consent and retention registry.** Records each data class (personal, student, voice, visa document), its lawful basis, its retention period and its deletion path. Needed before sections 5, 6 and 7 start.
4. **Outbound-message policy.** Draft, owner approves, then send. Rate limits, opt-out handling and an audit line for each message. Applies to email, WhatsApp and social posting.
5. **Prompt-injection test corpus.** Covers indirect injection from web pages, documents, emails and memory. Extends the Pass 4 injection check.
6. **Cost and token budget.** Daily and monthly limits per provider, with an alert before the limit. Currently NOT STARTED.
7. **Policy as data.** Approval rules in a versioned file with tests, so a policy change shows in review.

### Quality and evaluation

8. **Model evaluation harness.** A fixed set of prompts in Bangla, English and mixed, scored for echo rate, tool-call correctness and citation presence. Reruns on every model change. Pass 4 has a stub-based version only.
9. **Agent run replay.** Records each step's input and output so a failed run can be replayed and explained.
10. **Source freshness for facts.** Any stored fact that can change (fees, requirements, deadlines) carries a source URL and a "checked on" date. Answers state the date.

### Operations

11. **Daily owner digest.** One message with health, incidents, failed tasks and pending approvals. Uses the owner's chosen channel.
12. **Alert delivery channel** that the owner controls (email or a messaging API), tested end to end.
13. **Log analysis** over the existing structured request log, with pattern alerts. Catalog-free, uses data the repo already writes.
14. **Restore drills on a schedule**, with the result written to the audit trail.

### Capabilities

15. **Local vision model** through Ollama for image and screenshot understanding, so images stay on the server.
16. **Meeting pipeline:** transcription, then action items, then tasks in `TaskState`. Speaker labels only with consent (section 5).
17. **Connector idempotency** for CRM and lead imports, so re-running an import does not duplicate records.
18. **Sandboxed browser runner** (Playwright) with a per-site allowlist, screenshot evidence, and no stored passwords. Required before section 2 starts.
19. **Conditional and event-triggered workflows** built on the existing `schedule-task` tool, with a trigger log.
20. **Per-person data export and deletion** for education records, to support the consent registry.

---

## 14. Owner decisions needed

| Decision | Affects | Notes |
|---|---|---|
| Where the existing education CRM lives (this repo or another) | Section 7, part of 6 | No CRM code here. |
| Whether cloud model egress is allowed (D4) | Section 1 multi-model | Currently off. |
| Deploy approval (D1) | Sections 3, 8 | Open. |
| Messaging policy: WhatsApp or other platforms, through which official API | Sections 6, 7 | Needs an account and a consent policy. |
| Stored credentials for website login | Section 2 | Vault required first. |
| Speaker identification and biometric consent | Section 5 | Needs a policy first. |
| Retention periods for student and visa data | Section 7 | Needs the consent registry. |
| Priority order of sections | All | Recommended order: safety (section 13, items 1–7), then evaluation, then the sections the owner uses most. |

## 15. Sequencing

Aligned to the six phases already in `server/brahma/catalog.ts`.

1. **Safety baseline:** kill switch, encryption at rest, consent registry, outbound-message policy. Blocks everything that touches personal data.
2. **Conversation and memory:** finish Pass 4 (dashboard memory controls, MCP scopes, progress on agents), then the evaluation harness.
3. **Documents and voice:** structured extraction, meeting pipeline, local vision.
4. **Integrations:** email and calendar (approval-gated), webhooks, event triggers.
5. **Browser automation:** only after the sandboxed runner, the vault and the credential decision.
6. **Business and education modules:** only after the owner names the CRM location and approves the retention rules.

Nothing in this roadmap is merged or deployed. Work on any item needs an owner decision where section 14 says so, and each deploy needs owner approval (D1).
