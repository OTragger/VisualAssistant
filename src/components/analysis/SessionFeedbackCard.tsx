import { useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Star } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useI18n } from '../../i18n';
import { submitFeedbackDoc } from '../../lib/firestoreRepo';

interface SessionFeedbackCardProps {
  sessionId: string;
}

export function SessionFeedbackCard({ sessionId }: SessionFeedbackCardProps) {
  const { user } = useAuth();
  const { t } = useI18n();
  const [rating, setRating] = useState<number>(0);
  const [hovered, setHovered] = useState<number>(0);
  const [comment, setComment] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!user) return null;

  if (submitted) {
    return (
      <div
        role="status"
        className="flex items-center gap-2 rounded-lg border border-line bg-surface-subtle px-4 py-3 text-xs text-ink"
      >
        <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
        <span>{t.feedback.thankYou}</span>
      </div>
    );
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (rating < 1 || rating > 5 || isSubmitting) return;
    setError(null);
    setIsSubmitting(true);
    try {
      await submitFeedbackDoc(user.uid, {
        sessionId,
        rating,
        comment: comment.trim(),
      });
      setSubmitted(true);
    } catch {
      setError(t.feedback.error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const activeScore = hovered || rating;

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-lg border border-line bg-canvas p-4 space-y-3"
    >
      <div className="space-y-0.5">
        <p className="text-xs font-semibold text-ink">{t.feedback.title}</p>
        <p className="text-xs text-ink-muted">{t.feedback.subtitle}</p>
      </div>

      <div
        className="flex items-center gap-1"
        role="radiogroup"
        aria-label={t.feedback.ratingLabel}
        onMouseLeave={() => setHovered(0)}
      >
        {[1, 2, 3, 4, 5].map((value) => {
          const filled = value <= activeScore;
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={rating === value}
              aria-label={`${value} / 5`}
              onMouseEnter={() => setHovered(value)}
              onClick={() => setRating(value)}
              className="rounded p-1 text-ink-muted hover:text-warning focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent transition-colors"
            >
              <Star
                className={`h-4 w-4 ${filled ? 'fill-warning text-warning' : ''}`}
                aria-hidden="true"
              />
            </button>
          );
        })}
      </div>

      <textarea
        rows={2}
        maxLength={1000}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder={t.feedback.commentPlaceholder}
        className="w-full resize-none rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
      />

      {error && (
        <div role="alert" className="flex items-center gap-1.5 text-xs text-danger">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={rating < 1 || isSubmitting}
          className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
          <span>{t.feedback.submit}</span>
        </button>
      </div>
    </form>
  );
}
