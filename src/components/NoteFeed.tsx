import { relativeTime } from '../lib/format';
import { deleteNote } from '../services/userData';
import type { Note } from '../types';

/** Your private notes & links for one ticker. The composer lives in the sheet footer. */
export function NoteFeed({ notes }: { notes: Note[] }) {
  if (!notes.length) {
    return (
      <p className="rounded-2xl border border-dashed border-ink-600 p-3 text-[13px] leading-snug text-paper-400">
        No notes yet. Drop a link to an article, a thought, or “waiting for $X” below — only you can see them.
      </p>
    );
  }
  return (
    <ul className="space-y-2">
      {notes.map((n) => {
        const host = n.url ? safeHost(n.url) : null;
        return (
          <li key={n.id} className="rounded-2xl bg-ink-800 px-3.5 py-2.5">
            <p className="whitespace-pre-wrap break-words text-[14px] leading-snug text-paper-100">{n.body}</p>
            {n.url && host && (
              <a href={n.url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-[12.5px] font-semibold text-frost-200">
                ↗ {host}
              </a>
            )}
            <div className="mt-1 flex items-center gap-3 text-[11.5px] text-paper-500">
              {relativeTime(Date.parse(n.createdAt))}
              <button
                type="button"
                onClick={() => {
                  if (window.confirm('Delete this note?')) deleteNote(n.id);
                }}
                className="min-h-[32px] text-paper-500 underline"
              >
                delete
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function safeHost(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.hostname.replace(/^www\./, '') : null;
  } catch {
    return null;
  }
}
