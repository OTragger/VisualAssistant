import { useEffect, useRef, useState, type ChangeEvent, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  Camera,
  CheckCircle2,
  Info,
  Loader2,
  Paperclip,
  Send,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { ImageValidationError, processImageBlob } from '../../lib/imageUtils';
import type { CapturedImageData, SessionMessage } from '../../types';

interface SessionConversationProps {
  messages: SessionMessage[];
  ephemeralImages: Record<string, string>;
  isBusy: boolean;
  error: string | null;
  onSendMessage: (text: string, attachment: CapturedImageData | null) => Promise<void>;
}

export function SessionConversation({
  messages,
  ephemeralImages,
  isBusy,
  error,
  onSendMessage,
}: SessionConversationProps) {
  const { t, formatDate } = useI18n();
  const [text, setText] = useState('');
  const [attachment, setAttachment] = useState<CapturedImageData | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [isProcessingImg, setIsProcessingImg] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const [showScrollButton, setShowScrollButton] = useState(false);

  const scrollToLatest = () => {
    const el = listRef.current;
    if (el) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    scrollToLatest();
  }, [messages.length, isBusy]);

  const handleScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollButton(distanceFromBottom > 120);
  };

  const attachBlob = async (blob: Blob, name: string, source: 'upload' | 'clipboard') => {
    setLocalError(null);
    setIsProcessingImg(true);
    try {
      const processed = await processImageBlob(blob, name, source);
      setAttachment(processed);
    } catch (err) {
      if (err instanceof ImageValidationError) {
        setLocalError(t.capture.errors[err.code]);
      } else {
        setLocalError(t.capture.errors.decode_failed);
      }
    } finally {
      setIsProcessingImg(false);
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) {
      void attachBlob(file, file.name, 'upload');
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = event.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          event.preventDefault();
          void attachBlob(file, file.name || `paste-${Date.now()}.png`, 'clipboard');
          return;
        }
      }
    }
  };

  const sendCurrentMessage = async () => {
    if (isBusy || isProcessingImg) return;
    const trimmed = text.trim();
    if (!trimmed && !attachment) return;

    const currentAttachment = attachment;
    setText('');
    setAttachment(null);
    setLocalError(null);
    await onSendMessage(trimmed, currentAttachment);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await sendCurrentMessage();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void sendCurrentMessage();
    }
  };

  const displayError = localError || error;

  return (
    <section className="rounded-xl border border-line bg-surface flex flex-col overflow-hidden">
      <div className="border-b border-line px-5 py-4 space-y-0.5">
        <h2 className="text-base font-semibold text-ink">{t.chat.title}</h2>
        <p className="text-xs text-ink-muted">{t.chat.subtitle}</p>
      </div>

      {/* Scrollable messages timeline */}
      <div className="relative">
        <div
          ref={listRef}
          onScroll={handleScroll}
          className="max-h-[460px] min-h-[220px] overflow-y-auto px-5 py-4 space-y-4"
        >
          {messages.length === 0 ? (
            <div className="py-12 text-center space-y-1">
              <p className="text-sm font-medium text-ink">{t.chat.emptyTitle}</p>
              <p className="text-xs text-ink-muted max-w-xs mx-auto">{t.chat.emptyDesc}</p>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              const thumbUrl = msg.imageKey ? ephemeralImages[msg.imageKey] : undefined;
              const actionLabel =
                msg.action && msg.action !== 'message' ? t.chat.actions[msg.action] : null;

              const verificationTone =
                msg.verificationStatus === 'succeeded'
                  ? 'text-success'
                  : msg.verificationStatus === 'new_issue'
                  ? 'text-danger'
                  : msg.verificationStatus
                  ? 'text-warning'
                  : 'text-ink-muted';

              const VerificationIcon =
                msg.verificationStatus === 'succeeded'
                  ? CheckCircle2
                  : msg.verificationStatus === 'new_issue'
                  ? AlertTriangle
                  : Info;

              return (
                <article
                  key={msg.id}
                  className={`flex flex-col gap-1.5 ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div className="flex items-center gap-2 text-[11px] text-ink-muted">
                    <span className="font-medium text-ink-secondary">
                      {isUser ? t.chat.userLabel : t.chat.assistantLabel}
                    </span>
                    {actionLabel && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{actionLabel}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{formatDate(msg.createdAt)}</span>
                  </div>

                  <div
                    className={`max-w-[92%] rounded-xl px-4 py-3 text-sm leading-relaxed space-y-2.5 ${
                      isUser
                        ? 'bg-accent-soft text-ink border border-accent/20'
                        : 'bg-surface-subtle text-ink border border-line'
                    }`}
                  >
                    {thumbUrl && (
                      <img
                        src={thumbUrl}
                        alt={t.chat.imageAttached}
                        className="max-h-48 w-auto rounded-lg border border-line object-contain bg-canvas"
                      />
                    )}
                    {!thumbUrl && msg.hadImage && (
                      <p className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                        <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.chat.imageAttached}</span>
                      </p>
                    )}

                    {msg.verificationStatus && (
                      <p className={`inline-flex items-center gap-1.5 text-xs font-semibold ${verificationTone}`}>
                        <VerificationIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{t.chat.verificationStatuses[msg.verificationStatus]}</span>
                      </p>
                    )}

                    {msg.content && (
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    )}

                    {msg.factsObserved && msg.factsObserved.length > 0 && (
                      <div className="border-t border-line pt-2 space-y-1">
                        <p className="text-[11px] font-semibold text-ink-muted">
                          {t.chat.factsLabel}
                        </p>
                        <ul className="text-xs text-ink-secondary list-disc list-inside space-y-0.5">
                          {msg.factsObserved.map((fact, idx) => (
                            <li key={idx}>{fact}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {msg.needsScreenshot && (
                      <p className="text-xs text-accent">{t.chat.needsScreenshotHint}</p>
                    )}
                  </div>
                </article>
              );
            })
          )}

          {isBusy && (
            <div role="status" aria-live="polite" className="flex items-center gap-2 text-xs text-ink-muted py-1">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
              <span>{t.guided.working}</span>
            </div>
          )}
        </div>

        {showScrollButton && (
          <button
            type="button"
            onClick={scrollToLatest}
            className="absolute bottom-3 right-4 inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink shadow-xs hover:bg-surface-subtle transition-colors"
          >
            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.chat.scrollToLatest}</span>
          </button>
        )}
      </div>

      {/* Composer */}
      <form onSubmit={handleSubmit} className="border-t border-line bg-surface-subtle/40 p-4 space-y-3">
        {displayError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger"
          >
            <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{displayError}</span>
          </div>
        )}

        {attachment && (
          <div className="flex items-center gap-3 rounded-lg border border-line bg-surface px-3 py-2">
            <img
              src={attachment.dataUrl}
              alt={attachment.fileName}
              className="h-10 w-10 rounded object-cover border border-line shrink-0"
            />
            <span className="text-xs text-ink truncate flex-1">{attachment.fileName}</span>
            <button
              type="button"
              onClick={() => setAttachment(null)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-ink-muted hover:text-danger hover:bg-danger-soft transition-colors"
              aria-label={t.chat.removeAttachment}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={handleFileChange}
          className="sr-only"
          aria-label={t.chat.attachImage}
        />

        <div className="flex items-end gap-2">
          <button
            type="button"
            disabled={isBusy || isProcessingImg}
            onClick={() => fileInputRef.current?.click()}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary hover:text-ink hover:bg-surface-hover disabled:opacity-50 transition-colors"
            title={t.chat.attachImage}
            aria-label={t.chat.attachImage}
          >
            {isProcessingImg ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Paperclip className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          <textarea
            rows={2}
            maxLength={2000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onPaste={handlePaste}
            onKeyDown={handleKeyDown}
            placeholder={t.chat.placeholder}
            className="flex-1 resize-none rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
          />

          <button
            type="submit"
            disabled={isBusy || isProcessingImg || (!text.trim() && !attachment)}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
          >
            {isBusy ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-4 w-4" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{t.chat.send}</span>
          </button>
        </div>

        <p className="text-[11px] text-ink-muted">{t.chat.contextHint}</p>
      </form>
    </section>
  );
}
