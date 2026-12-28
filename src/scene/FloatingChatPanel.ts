import * as xb from 'xrblocks';
import type { VoiceStatus } from '../services/VoiceAgent.ts';

export interface FloatingChatCallbacks {
  onToggleMic: () => void;
  onPulseCore: () => void;
  onNextPad: () => void;
  onToggleSpeak: () => void;
  onMenuClick: () => void;
}

interface ChatEntry {
  role: 'user' | 'alo';
  text: string;
}

/**
 * Floating real-time AI assistant chat dialogue overlay inside the Three.js 3D hangar scene.
 * Built with XR Blocks native spatial UICard + retained UIText nodes for crisp 60 FPS streaming.
 */
export class FloatingChatPanel {
  public readonly card: xb.UICard;

  private readonly statusText: xb.UIText;
  private readonly lineEls: xb.UIText[] = [];
  private readonly micButton: xb.UIButton;
  private readonly voiceButton: xb.UIButton;

  private readonly maxLines = 4;
  private entries: ChatEntry[] = [];
  private streamTarget = '';
  private streamShown = 0;
  private streamTimer = 0;
  private status: VoiceStatus = 'idle';

  constructor(callbacks: FloatingChatCallbacks) {
    this.statusText = new xb.UIText({
      text: 'ONLINE · READY',
      style: { fontSize: 11, fontWeight: 'bold', color: '#22d3ee' },
    });

    for (let i = 0; i < this.maxLines; i++) {
      this.lineEls.push(
        new xb.UIText({
          text: '',
          style: { fontSize: 13, color: '#e2e8f0', lineHeight: 1.28 },
        }),
      );
    }

    this.micButton = new xb.UIButton({
      label: 'Talk (Mic)',
      style: { flexGrow: 1, height: 34, fontSize: 12 },
      onClick: () => {
        callbacks.onMenuClick();
        callbacks.onToggleMic();
      },
    });

    this.voiceButton = new xb.UIButton({
      label: 'Voice: On',
      style: { flexGrow: 1, height: 34, fontSize: 12 },
      onClick: () => {
        callbacks.onMenuClick();
        callbacks.onToggleSpeak();
      },
    });

    this.card = new xb.UICard({
      size: { width: 0.72, height: 'auto' },
      manipulation: true,
      edge: true,
      style: {
        flexDirection: 'column',
        gap: 8,
        padding: 16,
        backgroundColor: 'rgba(6, 13, 24, 0.94)',
        borderRadius: 18,
      },
      children: [
        new xb.UIPanel({
          style: {
            width: '100%',
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
          },
          children: [
            new xb.UIText({
              text: 'ALO AI · LIVE VOICE AGENT',
              style: { fontSize: 12, fontWeight: 'bold', color: '#f8fafc' },
            }),
            this.statusText,
          ],
        }),
        new xb.UIPanel({
          style: {
            width: '100%',
            flexDirection: 'column',
            gap: 6,
            padding: 10,
            backgroundColor: 'rgba(2, 6, 14, 0.75)',
            borderRadius: 12,
          },
          children: this.lineEls,
        }),
        new xb.UIPanel({
          style: { width: '100%', flexDirection: 'row', gap: 6 },
          children: [
            this.micButton,
            this.voiceButton,
            new xb.UIButton({
              label: 'Pulse',
              style: { width: 78, height: 34, fontSize: 12 },
              onClick: () => callbacks.onPulseCore(),
            }),
            new xb.UIButton({
              label: 'Next Pad',
              style: { width: 88, height: 34, fontSize: 12 },
              onClick: () => {
                callbacks.onMenuClick();
                callbacks.onNextPad();
              },
            }),
          ],
        }),
      ],
    });

    this.card.name = 'AloFloatingChatPanel';
    // Positioned gracefully above the central focal line so it never obscures the ALO Core or flank consoles
    this.card.position.set(0, 1.94, -1.62);
    this.card.rotation.x = 0.14;

    this.streamMessage(
      'ALO AI online. Tap Talk (Mic) or press V and say "go to skills vault", "find music repos", or "pulse the core".',
    );
  }

  public setVoiceStatus(status: VoiceStatus): void {
    this.status = status;
    switch (status) {
      case 'listening':
        this.statusText.text = 'LISTENING...';
        this.statusText.style.color = '#34d399';
        this.micButton.label = 'Stop Mic';
        break;
      case 'executing':
        this.statusText.text = 'EXECUTING...';
        this.statusText.style.color = '#f59e0b';
        break;
      case 'speaking':
        this.statusText.text = 'SPEAKING';
        this.statusText.style.color = '#a78bfa';
        break;
      case 'unsupported':
        this.statusText.text = 'TEXT MODE';
        this.statusText.style.color = '#94a3b8';
        this.micButton.label = 'Mic N/A';
        break;
      default:
        this.statusText.text =
          this.streamShown < this.streamTarget.length ? 'STREAMING...' : 'ONLINE · READY';
        this.statusText.style.color = '#22d3ee';
        this.micButton.label = 'Talk (Mic)';
        break;
    }
  }

  public setSpeakLabel(enabled: boolean): void {
    this.voiceButton.label = enabled ? 'Voice: On' : 'Voice: Off';
  }

  public pushUserMessage(text: string): void {
    this.entries.push({ role: 'user', text: `YOU: ${text}` });
    if (this.entries.length > this.maxLines) {
      this.entries.shift();
    }
    this.syncLines();
  }

  /** Appends an ALO AI reply and smoothly live-streams its characters into the 3D scene. */
  public streamMessage(text: string): void {
    const formatted = `ALO: ${text}`;
    this.entries.push({ role: 'alo', text: 'ALO: ' });
    if (this.entries.length > this.maxLines) {
      this.entries.shift();
    }
    this.streamTarget = formatted;
    this.streamShown = 5;
    this.streamTimer = 0;
    if (this.status === 'idle') {
      this.statusText.text = 'STREAMING...';
      this.statusText.style.color = '#22d3ee';
    }
    this.syncLines();
  }

  /** Advances character-by-character live streaming without per-frame allocations. */
  public update(dt: number): void {
    if (this.entries.length === 0) return;
    if (this.streamShown >= this.streamTarget.length) return;

    this.streamTimer += dt;
    // Fast crisp streaming (~95 chars/sec) so station telemetry feels live and immediate
    const charsToAdd = Math.floor(this.streamTimer * 95);
    if (charsToAdd <= 0) return;
    this.streamTimer -= charsToAdd / 95;

    this.streamShown = Math.min(this.streamTarget.length, this.streamShown + charsToAdd);
    const last = this.entries[this.entries.length - 1];
    if (last && last.role === 'alo') {
      last.text = this.streamTarget.slice(0, this.streamShown);
      this.syncLines();
    }

    if (this.streamShown >= this.streamTarget.length && this.status === 'idle') {
      this.statusText.text = 'ONLINE · READY';
    }
  }

  private syncLines(): void {
    const offset = Math.max(0, this.maxLines - this.entries.length);
    for (let i = 0; i < this.maxLines; i++) {
      const entryIdx = i - offset;
      const el = this.lineEls[i];
      if (entryIdx < 0) {
        el.text = '';
      } else {
        const entry = this.entries[entryIdx];
        el.text = entry.text;
        el.style.color = entry.role === 'user' ? '#7dd3fc' : '#e2e8f0';
      }
    }
  }

  public dispose(): void {
    this.card.dispose();
  }
}
