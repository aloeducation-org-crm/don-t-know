import * as xb from 'xrblocks';
import type { VoiceLang, VoiceStatus } from '../services/VoiceAgent.ts';

export interface FloatingChatCallbacks {
  onToggleMic: () => void;
  onToggleLang: () => void;
  onMenuClick: () => void;
}

interface ChatEntry {
  role: 'user' | 'alo';
  text: string;
}

/**
 * Clean, minimal floating AI live voice dialogue card inside the 3D hangar.
 * Free of extra clutter buttons — focused strictly on hands-free Bangla/English conversation.
 */
export class FloatingChatPanel {
  public readonly card: xb.UICard;

  private readonly statusText: xb.UIText;
  private readonly lineEls: xb.UIText[] = [];
  private readonly micButton: xb.UIButton;
  private readonly langButton: xb.UIButton;

  private readonly maxLines = 3;
  private entries: ChatEntry[] = [];
  private streamTarget = '';
  private streamShown = 0;
  private streamTimer = 0;
  private status: VoiceStatus = 'idle';
  private lang: VoiceLang = 'bn-BD';

  constructor(callbacks: FloatingChatCallbacks) {
    this.statusText = new xb.UIText({
      text: 'READY · TAP MIC',
      style: { fontSize: 11, fontWeight: 'bold', color: '#22d3ee' },
    });

    for (let i = 0; i < this.maxLines; i++) {
      this.lineEls.push(
        new xb.UIText({
          text: '',
          style: { fontSize: 13.5, color: '#e2e8f0', lineHeight: 1.32 },
        }),
      );
    }

    this.micButton = new xb.UIButton({
      label: 'Speak',
      style: { flexGrow: 1, height: 34, fontSize: 12 },
      onClick: () => {
        callbacks.onMenuClick();
        callbacks.onToggleMic();
      },
    });

    this.langButton = new xb.UIButton({
      label: 'BN / EN',
      style: { width: 92, height: 34, fontSize: 12 },
      onClick: () => {
        callbacks.onMenuClick();
        callbacks.onToggleLang();
      },
    });

    this.card = new xb.UICard({
      size: { width: 0.68, height: 'auto' },
      manipulation: true,
      edge: true,
      style: {
        flexDirection: 'column',
        gap: 8,
        padding: 15,
        backgroundColor: 'rgba(6, 13, 24, 0.9)',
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
              text: 'ZARA · ALO AI',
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
            backgroundColor: 'rgba(2, 6, 14, 0.72)',
            borderRadius: 12,
          },
          children: this.lineEls,
        }),
        new xb.UIPanel({
          style: { width: '100%', flexDirection: 'row', gap: 6 },
          children: [this.micButton, this.langButton],
        }),
      ],
    });

    this.card.name = 'AloFloatingChatPanel';
    this.card.position.set(0, 1.88, -1.65);
    this.card.rotation.x = 0.12;

    this.streamMessage('Tap once anywhere & speak normally in Bangla or English — I will execute automatically.');
  }

  public setLang(lang: VoiceLang): void {
    this.lang = lang;
    this.langButton.label = lang === 'bn-BD' ? 'বাংলা' : 'EN';
  }

  public setVoiceStatus(status: VoiceStatus): void {
    this.status = status;
    switch (status) {
      case 'listening':
        this.statusText.text = this.lang === 'bn-BD' ? 'LISTENING · BN' : 'LISTENING · EN';
        this.statusText.style.color = '#34d399';
        this.micButton.label = 'Listening...';
        break;
      case 'executing':
        this.statusText.text = 'WORKING...';
        this.statusText.style.color = '#f59e0b';
        this.micButton.label = 'Running...';
        break;
      case 'speaking':
        this.statusText.text = 'SPEAKING';
        this.statusText.style.color = '#a78bfa';
        this.micButton.label = 'Speaking';
        break;
      case 'unsupported':
        this.statusText.text = 'TYPE MODE';
        this.statusText.style.color = '#94a3b8';
        this.micButton.label = 'Mic N/A';
        break;
      default:
        this.statusText.text =
          this.streamShown < this.streamTarget.length ? 'STREAMING...' : 'LIVE · READY';
        this.statusText.style.color = '#22d3ee';
        this.micButton.label = 'Speak';
        break;
    }
  }

  public setSpeakLabel(_enabled: boolean): void {
    // Minimal card always uses live automatic spoken replies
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

  public update(dt: number): void {
    if (this.entries.length === 0) return;
    if (this.streamShown >= this.streamTarget.length) return;

    this.streamTimer += dt;
    const charsToAdd = Math.floor(this.streamTimer * 105);
    if (charsToAdd <= 0) return;
    this.streamTimer -= charsToAdd / 105;

    this.streamShown = Math.min(this.streamTarget.length, this.streamShown + charsToAdd);
    const last = this.entries[this.entries.length - 1];
    if (last && last.role === 'alo') {
      last.text = this.streamTarget.slice(0, this.streamShown);
      this.syncLines();
    }

    if (this.streamShown >= this.streamTarget.length && this.status === 'idle') {
      this.statusText.text = 'LIVE · READY';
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
