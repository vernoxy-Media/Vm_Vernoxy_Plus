import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownUp,
  Bot,
  CornerDownRight,
  Paperclip,
  Pencil,
  SmilePlus,
  Trash2,
} from 'lucide-react';
import {
  AttachmentList,
  ATTACH_ACCEPT,
  FILES_ONLY_TEXT,
  MAX_FILES,
  PendingFiles,
  fileProblem,
} from '@/features/projects/components/DiscussionFiles';
import { JiraAvatar } from '@/shared/ui/JiraAvatar';
import type {
  TaskComment,
  TaskCommentAttachment,
  TaskMentionableEmployee,
} from '../api/task-comments.api';
import { tokenizeCommentMentions } from '../utils/task-activity';
import { Spinner } from '@/shared/ui/Loader';

const QUICK_EMOJIS = ['👍', '🎉', '👀', '❤️', '🚀', '👏'] as const;

const ago = (iso: string) => {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.round(diff / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.round(hr / 24);
  if (day === 1) return 'yesterday';
  if (day < 7) return `${day}d ago`;
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

export interface TaskCommentsProps {
  comments: TaskComment[];
  mentionable: TaskMentionableEmployee[];
  currentEmpId?: number;
  currentUserName?: string;
  currentUserAvatar?: string | null;
  isAdmin?: boolean;
  loading?: boolean;
  onCreateComment: (payload: {
    body: string;
    parent_comment_id?: number | null;
    mentioned_emp_ids: number[];
    attachment_ids: number[];
  }) => Promise<void>;
  onUpdateComment: (
    commentId: number,
    payload: { body: string; mentioned_emp_ids: number[]; attachment_ids?: number[] },
  ) => Promise<void>;
  onDeleteComment: (commentId: number) => Promise<void>;
  onToggleReaction: (commentId: number, emoji: string) => Promise<void>;
  onUploadFile: (file: File) => Promise<TaskCommentAttachment>;
}

interface CommentComposerProps {
  mentionable: TaskMentionableEmployee[];
  placeholder?: string;
  initialText?: string;
  existingAttachments?: TaskCommentAttachment[];
  autoFocus?: boolean;
  submitLabel?: string;
  onSubmit: (payload: {
    body: string;
    mentioned_emp_ids: number[];
    attachment_ids: number[];
  }) => Promise<void>;
  onCancel?: () => void;
  onUploadFile: (file: File) => Promise<TaskCommentAttachment>;
}

const CommentComposer: React.FC<CommentComposerProps> = ({
  mentionable,
  placeholder = 'Add a comment… Type @ to mention someone, or drop files',
  initialText = '',
  existingAttachments = [],
  autoFocus = false,
  submitLabel = 'Save',
  onSubmit,
  onCancel,
  onUploadFile,
}) => {
  const [text, setText] = useState(initialText);
  const [caret, setCaret] = useState(initialText.length);
  const [pick, setPick] = useState(0);
  const [pickedMentionIds, setPickedMentionIds] = useState<number[]>([]);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [keptAttachments, setKeptAttachments] =
    useState<TaskCommentAttachment[]>(existingAttachments);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const pickFileRef = useRef<HTMLInputElement>(null);

  const people = useMemo(
    () => Array.from(new Map(mentionable.map((m) => [m.emp_id, m])).values()),
    [mentionable],
  );

  const mentionMatch = useMemo(
    () => /(^|\s)@([\w.-]*(?:[ ][\w.-]*)?)$/.exec(text.slice(0, caret)),
    [text, caret],
  );
  const mentionQuery = mentionMatch ? mentionMatch[2] : null;
  const suggestions = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    return people.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 6);
  }, [mentionQuery, people]);

  const choose = (emp: TaskMentionableEmployee) => {
    if (!mentionMatch) return;
    const start = mentionMatch.index + mentionMatch[1].length;
    const insert = `@${emp.name} `;
    const next = text.slice(0, start) + insert + text.slice(caret);
    const pos = start + insert.length;
    setText(next);
    setCaret(pos);
    setPick(0);
    setPickedMentionIds((prev) => (prev.includes(emp.emp_id) ? prev : [...prev, emp.emp_id]));
    const box = boxRef.current;
    box?.focus();
    window.setTimeout(() => box?.setSelectionRange(pos, pos), 0);
  };

  const addFiles = (picked: File[]) => {
    if (!picked.length) return;
    const problems: string[] = [];
    const good: File[] = [];
    for (const f of picked) {
      const why = fileProblem(f);
      if (why) problems.push(why);
      else good.push(f);
    }
    setPendingFiles((cur) => {
      const room = MAX_FILES - keptAttachments.length - cur.length;
      if (good.length > room) problems.push(`A comment can carry at most ${MAX_FILES} files.`);
      return [...cur, ...good.slice(0, Math.max(room, 0))];
    });
    setError(problems.length ? problems.join(' ') : null);
  };

  const handleSubmit = async () => {
    const trimmed = text.trim();
    if ((!trimmed && pendingFiles.length === 0 && keptAttachments.length === 0) || busy) return;
    const mentionedSet = new Set<number>();
    const lowerText = trimmed.toLowerCase();
    for (const empId of pickedMentionIds) {
      const emp = people.find((p) => p.emp_id === empId);
      if (emp && lowerText.includes(`@${emp.name.toLowerCase()}`)) {
        mentionedSet.add(empId);
      }
    }
    for (const emp of people) {
      if (lowerText.includes(`@${emp.name.toLowerCase()}`)) {
        mentionedSet.add(emp.emp_id);
      }
    }

    setBusy(true);
    setError(null);
    try {
      const uploaded = await Promise.all(pendingFiles.map((f) => onUploadFile(f)));
      const attachmentIds = [
        ...keptAttachments.map((a) => a.attachment_id),
        ...uploaded.map((u) => u.attachment_id),
      ];
      await onSubmit({
        body: trimmed || FILES_ONLY_TEXT,
        mentioned_emp_ids: Array.from(mentionedSet),
        attachment_ids: attachmentIds,
      });
      setText('');
      setPendingFiles([]);
      setPickedMentionIds([]);
      onCancel?.();
    } catch (err) {
      const e = err as { detail?: string; message?: string } | null;
      setError(e?.detail || e?.message || 'Could not save comment. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (suggestions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setPick((i) => (i + 1) % suggestions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setPick((i) => (i - 1 + suggestions.length) % suggestions.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        choose(suggestions[pick] ?? suggestions[0]);
        return;
      }
    }
    if (e.key === 'Escape' && onCancel) {
      e.preventDefault();
      onCancel();
      return;
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        addFiles(Array.from(e.dataTransfer.files));
      }}
      className={`rounded-[3px] border bg-white p-3 transition ${
        drag ? 'border-[#0052CC] bg-[#DEEBFF]/30' : 'border-[#DFE1E6]'
      }`}
    >
      <div className="relative">
        <textarea
          ref={boxRef}
          data-task-comment-input="true"
          rows={3}
          autoFocus={autoFocus}
          value={text}
          placeholder={placeholder}
          onChange={(e) => {
            setText(e.target.value);
            setCaret(e.target.selectionStart ?? e.target.value.length);
            setPick(0);
          }}
          onClick={(e) =>
            setCaret((e.target as HTMLTextAreaElement).selectionStart ?? text.length)
          }
          onKeyUp={(e) =>
            setCaret((e.target as HTMLTextAreaElement).selectionStart ?? text.length)
          }
          onKeyDown={onKeyDown}
          onPaste={(e) => {
            const pasted = Array.from(e.clipboardData.files);
            if (pasted.length) {
              e.preventDefault();
              addFiles(pasted);
            }
          }}
          disabled={busy}
          className="w-full resize-y rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] px-3 py-2 text-[14px] text-[#172B4D] placeholder-[#7A869A] focus:border-[#4C9AFF] focus:bg-white focus:outline-none"
        />

        {suggestions.length > 0 && (
          <div
            role="listbox"
            aria-label="Mention teammate"
            className="absolute left-0 right-0 z-30 mt-1 max-h-56 overflow-y-auto rounded-[3px] border border-[#DFE1E6] bg-white py-1 shadow-lg"
          >
            {suggestions.map((m, idx) => (
              <button
                key={m.emp_id}
                type="button"
                role="option"
                aria-selected={idx === pick}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(m);
                }}
                className={`flex w-full cursor-pointer items-center gap-2.5 px-3 py-1.5 text-left text-[13px] ${
                  idx === pick ? 'bg-[#DEEBFF] text-[#0747A6]' : 'text-[#172B4D] hover:bg-[#F4F5F7]'
                }`}
              >
                <JiraAvatar name={m.name} id={m.emp_id} src={m.profile_picture} size={22} />
                <span className="min-w-0 flex-1 truncate font-medium">{m.name}</span>
                {m.role_name && (
                  <span className="shrink-0 text-[11px] text-[#5E6C84]">{m.role_name}</span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {keptAttachments.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {keptAttachments.map((att) => (
            <li
              key={att.attachment_id}
              className="inline-flex items-center gap-1.5 rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] px-2 py-1 text-[12px] text-[#172B4D]"
            >
              <span className="max-w-[160px] truncate">{att.name}</span>
              <button
                type="button"
                onClick={() =>
                  setKeptAttachments((cur) =>
                    cur.filter((item) => item.attachment_id !== att.attachment_id),
                  )
                }
                aria-label={`Remove ${att.name}`}
                className="cursor-pointer text-[#5E6C84] hover:text-[#DE350B]"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}

      <PendingFiles
        files={pendingFiles}
        onRemove={(i) => setPendingFiles((cur) => cur.filter((_, idx) => idx !== i))}
        disabled={busy}
      />

      {error && (
        <p role="alert" className="mt-2 text-[12px] text-[#BF2600]">
          {error}
        </p>
      )}

      <div className="mt-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <input
            ref={pickFileRef}
            type="file"
            multiple
            accept={ATTACH_ACCEPT}
            onChange={(e) => {
              addFiles(Array.from(e.target.files ?? []));
              e.target.value = '';
            }}
            className="hidden"
          />
          <button
            type="button"
            disabled={busy || pendingFiles.length + keptAttachments.length >= MAX_FILES}
            onClick={() => pickFileRef.current?.click()}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[3px] px-2 text-[12px] font-medium text-[#42526E] hover:bg-[rgba(9,30,66,0.06)] disabled:opacity-40"
          >
            <Paperclip className="h-3.5 w-3.5" /> Attach
          </button>
          <span className="hidden text-[11px] text-[#7A869A] sm:inline">
            Ctrl+Enter to send · @ to mention
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {onCancel && (
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              className="inline-flex h-7 cursor-pointer items-center rounded-[3px] px-2.5 text-[13px] font-medium text-[#42526E] hover:bg-[rgba(9,30,66,0.06)]"
            >
              Cancel
            </button>
          )}
          <button
            type="button"
            disabled={
              busy ||
              (!text.trim() && pendingFiles.length === 0 && keptAttachments.length === 0)
            }
            onClick={handleSubmit}
            className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[3px] bg-[color:var(--ac-main,#0052CC)] px-3 text-[13px] font-medium text-white hover:bg-[color:var(--ac-hover,#0065FF)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy && <Spinner className="h-3.5 w-3.5" />}
            {submitLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

interface SingleCommentRowProps {
  comment: TaskComment;
  isReply?: boolean;
  mentionable: TaskMentionableEmployee[];
  currentEmpId?: number;
  isAdmin?: boolean;
  onReplyClick?: (commentId: number) => void;
  onUpdateComment: TaskCommentsProps['onUpdateComment'];
  onDeleteComment: TaskCommentsProps['onDeleteComment'];
  onToggleReaction: TaskCommentsProps['onToggleReaction'];
  onUploadFile: TaskCommentsProps['onUploadFile'];
}

export const SingleCommentItem: React.FC<SingleCommentRowProps> = ({
  comment,
  isReply = false,
  mentionable,
  currentEmpId,
  isAdmin = false,
  onReplyClick,
  onUpdateComment,
  onDeleteComment,
  onToggleReaction,
  onUploadFile,
}) => {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [emojiMenuOpen, setEmojiMenuOpen] = useState(false);

  const isAutomation = comment.author_type === 'automation';
  const canEdit = !isAutomation && currentEmpId != null && comment.author_emp_id === currentEmpId;
  const canDelete =
    currentEmpId != null && (isAdmin || (!isAutomation && comment.author_emp_id === currentEmpId));

  const segments = useMemo(
    () => tokenizeCommentMentions(comment.body, comment.mentioned_employees ?? []),
    [comment.body, comment.mentioned_employees],
  );

  const showBodyText = !(
    comment.body === FILES_ONLY_TEXT && comment.attachments.length > 0
  );

  if (comment.is_deleted) {
    return (
      <div className="flex gap-3">
        <div
          aria-hidden="true"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F4F5F7] text-[12px] font-semibold text-[#7A869A]"
        >
          —
        </div>
        <div className="min-w-0 flex-1 py-1">
          <p className="text-[13px] italic text-[#7A869A]">This comment was deleted</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex gap-3">
      {isAutomation ? (
        <div
          title={comment.automation_rule_name ? `Rule: ${comment.automation_rule_name}` : 'Automation'}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#DEEBFF] text-[#0052CC]"
        >
          <Bot className="h-4 w-4" />
        </div>
      ) : (
        <JiraAvatar
          name={comment.author_name}
          id={comment.author_emp_id}
          src={comment.author_avatar}
          size={isReply ? 26 : 32}
        />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-2">
          <span
            className="text-[13px] font-semibold text-[#172B4D]"
            title={isAutomation && comment.automation_rule_name ? `Rule: ${comment.automation_rule_name}` : undefined}
          >
            {comment.author_name}
          </span>
          {isAutomation && (
            <span
              title={comment.automation_rule_name ? `Rule: ${comment.automation_rule_name}` : undefined}
              className="rounded-[3px] bg-[#DEEBFF] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#0052CC]"
            >
              BOT
            </span>
          )}
          <span
            className="text-[12px] text-[#5E6C84]"
            title={new Date(comment.created_at).toLocaleString()}
          >
            {ago(comment.created_at)}
          </span>
          {comment.is_edited && (
            <span className="text-[11px] italic text-[#7A869A]">(edited)</span>
          )}
        </div>

        {editing ? (
          <div className="mt-2">
            <CommentComposer
              mentionable={mentionable}
              initialText={comment.body === FILES_ONLY_TEXT ? '' : comment.body}
              existingAttachments={comment.attachments}
              autoFocus
              submitLabel="Save"
              onUploadFile={onUploadFile}
              onCancel={() => setEditing(false)}
              onSubmit={async (payload) => {
                await onUpdateComment(comment.comment_id, payload);
                setEditing(false);
              }}
            />
          </div>
        ) : (
          <>
            {showBodyText && (
              <p className="mt-1 whitespace-pre-wrap break-words text-[14px] leading-5 text-[#172B4D]">
                {segments.map((seg, idx) =>
                  seg.emp_id != null ? (
                    <span
                      key={idx}
                      className="rounded-[3px] bg-[color:var(--ac-50,#DEEBFF)] px-1 font-medium text-[color:var(--ac-dark,#0747A6)]"
                    >
                      {seg.text}
                    </span>
                  ) : (
                    <React.Fragment key={idx}>{seg.text}</React.Fragment>
                  ),
                )}
              </p>
            )}

            <AttachmentList files={comment.attachments} />

            {/* Reactions + Actions */}
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {comment.reactions.map((r) => (
                <button
                  key={r.emoji}
                  type="button"
                  onClick={() => onToggleReaction(comment.comment_id, r.emoji)}
                  aria-pressed={r.reacted_by_me}
                  className={`inline-flex h-6 cursor-pointer items-center gap-1 rounded-full border px-2 text-[12px] transition ${
                    r.reacted_by_me
                      ? 'border-[#4C9AFF] bg-[#DEEBFF] text-[#0747A6] font-medium'
                      : 'border-[#DFE1E6] bg-[#FAFBFC] text-[#42526E] hover:bg-[#F4F5F7]'
                  }`}
                >
                  <span>{r.emoji}</span>
                  <span className="tabular-nums">{r.count}</span>
                </button>
              ))}

              <div className="relative">
                <button
                  type="button"
                  aria-label="Add reaction"
                  onClick={() => setEmojiMenuOpen((o) => !o)}
                  className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[#5E6C84] hover:bg-[rgba(9,30,66,0.06)] hover:text-[#172B4D]"
                >
                  <SmilePlus className="h-3.5 w-3.5" />
                </button>
                {emojiMenuOpen && (
                  <div className="absolute left-0 top-7 z-20 flex items-center gap-1 rounded-[3px] border border-[#DFE1E6] bg-white p-1 shadow-md">
                    {QUICK_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => {
                          setEmojiMenuOpen(false);
                          onToggleReaction(comment.comment_id, em);
                        }}
                        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[3px] text-[14px] hover:bg-[#F4F5F7]"
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {!isReply && onReplyClick && (
                <button
                  type="button"
                  onClick={() => onReplyClick(comment.comment_id)}
                  className="ml-1 inline-flex h-6 cursor-pointer items-center gap-1 rounded-[3px] px-1.5 text-[12px] font-medium text-[#5E6C84] hover:bg-[rgba(9,30,66,0.06)] hover:text-[#172B4D]"
                >
                  <CornerDownRight className="h-3 w-3" /> Reply
                </button>
              )}

              {canEdit && (
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-[3px] px-1.5 text-[12px] font-medium text-[#5E6C84] hover:bg-[rgba(9,30,66,0.06)] hover:text-[#172B4D]"
                >
                  <Pencil className="h-3 w-3" /> Edit
                </button>
              )}

              {canDelete && !confirmDelete && (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-[3px] px-1.5 text-[12px] font-medium text-[#5E6C84] hover:bg-[#FFEBE6] hover:text-[#BF2600]"
                >
                  <Trash2 className="h-3 w-3" /> Delete
                </button>
              )}

              {confirmDelete && (
                <span className="inline-flex items-center gap-1.5 rounded-[3px] bg-[#FFEBE6] px-2 py-0.5 text-[12px] text-[#BF2600]">
                  <span>Delete comment?</span>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={async () => {
                      setDeleting(true);
                      try {
                        await onDeleteComment(comment.comment_id);
                      } finally {
                        setDeleting(false);
                        setConfirmDelete(false);
                      }
                    }}
                    className="cursor-pointer font-semibold underline disabled:opacity-50"
                  >
                    {deleting ? 'Deleting…' : 'Delete'}
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => setConfirmDelete(false)}
                    className="cursor-pointer text-[#42526E] hover:underline"
                  >
                    Cancel
                  </button>
                </span>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export const TaskComments: React.FC<TaskCommentsProps> = ({
  comments,
  mentionable,
  currentEmpId,
  currentUserName,
  currentUserAvatar,
  isAdmin = false,
  loading = false,
  onCreateComment,
  onUpdateComment,
  onDeleteComment,
  onToggleReaction,
  onUploadFile,
}) => {
  const [composerOpen, setComposerOpen] = useState(false);
  const [replyingTo, setReplyingTo] = useState<number | null>(null);
  const [newestFirst, setNewestFirst] = useState(false);

  // Jira's M shortcut opens the comment editor (the issue view switches to this tab first)
  useEffect(() => {
    const open = () => setComposerOpen(true);
    window.addEventListener('vernoxy:open-comment-composer', open);
    return () => window.removeEventListener('vernoxy:open-comment-composer', open);
  }, []);

  const ordered = useMemo(() => {
    const list = [...comments];
    return newestFirst ? list.reverse() : list;
  }, [comments, newestFirst]);

  return (
    <div className="space-y-4">
      {/* Main composer */}
      <div className="flex gap-3">
        <JiraAvatar
          name={currentUserName ?? 'Me'}
          id={currentEmpId ?? 0}
          src={currentUserAvatar}
          size={32}
        />
        <div className="min-w-0 flex-1">
          {composerOpen ? (
            <CommentComposer
              mentionable={mentionable}
              autoFocus
              submitLabel="Save"
              onUploadFile={onUploadFile}
              onCancel={() => setComposerOpen(false)}
              onSubmit={async (payload) => {
                await onCreateComment({ ...payload, parent_comment_id: null });
                setComposerOpen(false);
              }}
            />
          ) : (
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="flex h-9 w-full cursor-text items-center rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] px-3 text-left text-[14px] text-[#7A869A] transition hover:border-[#C1C7D0] hover:bg-white"
            >
              Add a comment…
            </button>
          )}
          {!composerOpen && (
            <p className="mt-1.5 text-[12px] text-[#6B778C]">
              <span className="font-semibold">Pro tip:</span> press{' '}
              <kbd className="rounded-[3px] border border-[#DFE1E6] bg-[#F4F5F7] px-1 font-sans text-[11px] font-semibold text-[#42526E]">M</kbd> to comment
            </p>
          )}
        </div>
      </div>

      {comments.length > 1 && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setNewestFirst((v) => !v)}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[3px] px-2 text-[12px] font-medium text-[#5E6C84] hover:bg-[rgba(9,30,66,0.06)] hover:text-[#172B4D]"
          >
            <ArrowDownUp className="h-3.5 w-3.5" />
            {newestFirst ? 'Newest first' : 'Oldest first'}
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-6 text-[13px] text-[#5E6C84]">
          <Spinner className="mr-2 h-4 w-4" /> Loading comments…
        </div>
      ) : ordered.length === 0 ? (
        <p className="rounded-[3px] bg-[#F4F5F7] px-3 py-6 text-center text-[13px] text-[#5E6C84]">
          No comments yet. Start the discussion or tag a teammate with @.
        </p>
      ) : (
        <ul className="space-y-4">
          {ordered.map((comment) => (
            <li key={comment.comment_id} className="space-y-3">
              <SingleCommentItem
                comment={comment}
                mentionable={mentionable}
                currentEmpId={currentEmpId}
                isAdmin={isAdmin}
                onReplyClick={(id) => setReplyingTo((cur) => (cur === id ? null : id))}
                onUpdateComment={onUpdateComment}
                onDeleteComment={onDeleteComment}
                onToggleReaction={onToggleReaction}
                onUploadFile={onUploadFile}
              />

              {(comment.replies.length > 0 || replyingTo === comment.comment_id) && (
                <div className="ml-10 space-y-3 border-l-2 border-[#DFE1E6] pl-4">
                  {comment.replies.map((reply) => (
                    <SingleCommentItem
                      key={reply.comment_id}
                      comment={reply}
                      isReply
                      mentionable={mentionable}
                      currentEmpId={currentEmpId}
                      isAdmin={isAdmin}
                      onUpdateComment={onUpdateComment}
                      onDeleteComment={onDeleteComment}
                      onToggleReaction={onToggleReaction}
                      onUploadFile={onUploadFile}
                    />
                  ))}

                  {replyingTo === comment.comment_id && (
                    <CommentComposer
                      mentionable={mentionable}
                      placeholder={`Reply to ${comment.author_name}…`}
                      autoFocus
                      submitLabel="Reply"
                      onUploadFile={onUploadFile}
                      onCancel={() => setReplyingTo(null)}
                      onSubmit={async (payload) => {
                        await onCreateComment({
                          ...payload,
                          parent_comment_id: comment.comment_id,
                        });
                        setReplyingTo(null);
                      }}
                    />
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
