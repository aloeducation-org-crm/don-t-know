import type { VoiceLang } from './VoiceAgent.ts';
import { ownerHeaders } from './ownerAuth.ts';

export interface MemoryItem {
  id: string;
  key: string;
  value: string;
  category: 'preference' | 'project' | 'note' | 'contact' | 'system';
  createdAt: string;
}

export interface TaskItem {
  id: string;
  title: string;
  status: 'todo' | 'running' | 'done';
  priority: 'high' | 'normal' | 'low';
  projectId?: string;
  createdAt: string;
}

export interface ForgedSkillItem {
  id: string;
  name: string;
  description: string;
  language: 'python' | 'bash' | 'typescript';
  code: string;
  version: number;
  safetyPassed: boolean;
  safetyFindings: string[];
  status: 'staged' | 'promoted' | 'blocked';
  createdAt: string;
}

export interface AndroidCommandItem {
  id: string;
  command: string;
  actionType: string;
  adbHint: string;
  status: string;
  createdAt: string;
}

export interface ModelStatusEntry {
  id: string;
  provider: string;
  role: string;
  status: string;
  envVar: string;
}

export interface WebInspectResult {
  ok: boolean;
  url?: string;
  status?: number;
  title?: string;
  techStack?: string[];
  scripts?: string[];
  stylesheets?: string[];
  apiHints?: string[];
  formCount?: number;
  linkCount?: number;
  securityHeaders?: Record<string, string>;
  aiSummary?: string;
  error?: string;
}

export async function inspectWebsite(url: string, summarize = true): Promise<WebInspectResult> {
  try {
    const res = await fetch('/api/web/inspect', {
      method: 'POST',
      headers: ownerHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ url, summarize }),
    });
    return (await res.json()) as WebInspectResult;
  } catch {
    return { ok: false, error: 'Website inspector backend unreachable.' };
  }
}

export async function forgeSkill(goal: string, language: 'python' | 'bash' | 'typescript' = 'python') {
  const res = await fetch('/api/skills/forge', {
    method: 'POST',
    headers: ownerHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ goal, language }),
  });
  return res.json() as Promise<{ ok: boolean; skill?: ForgedSkillItem; error?: string }>;
}

export async function fetchForgedSkills(): Promise<ForgedSkillItem[]> {
  try {
    const res = await fetch('/api/skills/forge', { headers: ownerHeaders() });
    const data = await res.json();
    return Array.isArray(data.skills) ? data.skills : [];
  } catch {
    return [];
  }
}

export async function promoteForgedSkill(id: string) {
  const res = await fetch(`/api/skills/forge/${encodeURIComponent(id)}/promote`, { method: 'POST', headers: ownerHeaders() });
  return res.json() as Promise<{ ok: boolean; error?: string }>;
}

export async function runSelfHeal(issue?: string) {
  const res = await fetch('/api/selfheal/diagnose', {
    method: 'POST',
    headers: ownerHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ issue: issue ?? '' }),
  });
  return res.json() as Promise<{
    ok: boolean;
    record?: { id: string; issue: string; diagnosis: string; fixPlan: string; status: string };
    error?: string;
  }>;
}

export async function queueAndroidCommand(command: string) {
  const res = await fetch('/api/android/command', {
    method: 'POST',
    headers: ownerHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ command }),
  });
  return res.json() as Promise<{ ok: boolean; item?: AndroidCommandItem; note?: string; error?: string }>;
}

export async function fetchAndroidEvents(): Promise<AndroidCommandItem[]> {
  try {
    const res = await fetch('/api/android/events', { headers: ownerHeaders() });
    const data = await res.json();
    return Array.isArray(data.queue) ? data.queue : [];
  } catch {
    return [];
  }
}

export async function dispatchAllProjects(instruction: string) {
  const res = await fetch('/api/mcp/batch', {
    method: 'POST',
    headers: ownerHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ instruction }),
  });
  return res.json() as Promise<{
    ok: boolean;
    dispatched?: number;
    results?: Array<{ projectId: string; mcpPort: number; tool: string; ok: boolean; status: number }>;
    note?: string;
    error?: string;
  }>;
}

export async function generateAutomationPlan(goal: string) {
  const res = await fetch('/api/automation/plan', {
    method: 'POST',
    headers: ownerHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ goal }),
  });
  return res.json() as Promise<{ ok: boolean; plan?: string; error?: string }>;
}

export async function fetchMemories(): Promise<MemoryItem[]> {
  try {
    const res = await fetch('/api/memory', { headers: ownerHeaders() });
    const data = await res.json();
    return Array.isArray(data.memories) ? data.memories : [];
  } catch {
    return [];
  }
}

export async function saveMemory(value: string, category: MemoryItem['category'] = 'note', key?: string) {
  const res = await fetch('/api/memory', {
    method: 'POST',
    headers: ownerHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ value, category, key }),
  });
  return res.json() as Promise<{ ok: boolean; item?: MemoryItem; error?: string }>;
}

export async function deleteMemory(id: string): Promise<void> {
  await fetch(`/api/memory/${encodeURIComponent(id)}`, { method: 'DELETE', headers: ownerHeaders() });
}

export async function fetchTasks(): Promise<TaskItem[]> {
  try {
    const res = await fetch('/api/tasks', { headers: ownerHeaders() });
    const data = await res.json();
    return Array.isArray(data.tasks) ? data.tasks : [];
  } catch {
    return [];
  }
}

export async function addTask(title: string, priority: TaskItem['priority'] = 'normal', projectId?: string) {
  const res = await fetch('/api/tasks', {
    method: 'POST',
    headers: ownerHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ title, priority, projectId }),
  });
  return res.json() as Promise<{ ok: boolean; task?: TaskItem; error?: string }>;
}

export async function updateTaskStatus(id: string, status: TaskItem['status']) {
  const res = await fetch(`/api/tasks/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: ownerHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ status }),
  });
  return res.json();
}

export async function deleteTask(id: string): Promise<void> {
  await fetch(`/api/tasks/${encodeURIComponent(id)}`, { method: 'DELETE', headers: ownerHeaders() });
}

export async function buildHardwareWorkflow(board: string, sensor: string, goal: string) {
  const res = await fetch('/api/hardware/workflow', {
    method: 'POST',
    headers: ownerHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ board, sensor, goal }),
  });
  return res.json() as Promise<{
    ok: boolean;
    board?: { name: string; voltage: string; sampleWiring: string; notes: string };
    sensor?: { name: string; voltage: string; pins: string[]; notes: string } | null;
    firmware?: string;
    error?: string;
  }>;
}

export async function fetchModels(): Promise<{ activeModel: string; models: ModelStatusEntry[] }> {
  try {
    const res = await fetch('/api/models', { headers: ownerHeaders() });
    const data = await res.json();
    return { activeModel: data.activeModel || 'gemini-helium', models: Array.isArray(data.models) ? data.models : [] };
  } catch {
    return { activeModel: 'gemini-helium', models: [] };
  }
}

export async function selectActiveModel(model: string) {
  await fetch('/api/models/select', {
    method: 'POST',
    headers: ownerHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ model }),
  });
}

export async function analyzeMediaOrFile(params: {
  prompt: string;
  lang: VoiceLang;
  imageBase64?: string;
  mimeType?: string;
  textContent?: string;
  fileName?: string;
}) {
  const res = await fetch('/api/vision/analyze', {
    method: 'POST',
    headers: ownerHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  return res.json() as Promise<{ ok: boolean; answer?: string; spokenSummary?: string; fileName?: string; error?: string }>;
}

/** Captures a single screenshot frame via the browser's Screen Share API (user consents once). */
export async function captureScreenFrame(): Promise<{ base64: string; mimeType: string } | null> {
  if (!navigator.mediaDevices?.getDisplayMedia) return null;
  let stream: MediaStream | null = null;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    await video.play();
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1280 / (video.videoWidth || 1280));
    canvas.width = Math.max(1, Math.round((video.videoWidth || 1280) * scale));
    canvas.height = Math.max(1, Math.round((video.videoHeight || 720) * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    return { base64: dataUrl, mimeType: 'image/jpeg' };
  } catch {
    return null;
  } finally {
    stream?.getTracks().forEach((t) => t.stop());
  }
}

/** Reads an uploaded file (image as base64 or text/code as UTF-8 text). */
export async function readUploadedFile(file: File): Promise<{
  fileName: string;
  mimeType: string;
  imageBase64?: string;
  textContent?: string;
}> {
  if (file.type.startsWith('image/')) {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    return { fileName: file.name, mimeType: file.type, imageBase64: dataUrl };
  }
  const textContent = (await file.text()).slice(0, 24000);
  return { fileName: file.name, mimeType: file.type || 'text/plain', textContent };
}
