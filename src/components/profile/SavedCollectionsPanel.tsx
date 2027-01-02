import { FolderPlus, Layers, Play, Tag, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import type { FeedPost } from '../../lib/types';

interface SavedStore {
  folders: string[];
  assignments: Record<string, string>; // postId -> folder name
}

const DEFAULT_FOLDERS = ['Inspo', 'Laughs', 'Places', 'Sounds'];

function getStorageKey(userId: string) {
  return `tc_saved_collections_v1_${userId}`;
}

function readStore(userId: string): SavedStore {
  try {
    const raw = localStorage.getItem(getStorageKey(userId));
    if (!raw) return { folders: DEFAULT_FOLDERS, assignments: {} };
    const parsed = JSON.parse(raw) as Partial<SavedStore>;
    const folders =
      Array.isArray(parsed.folders) && parsed.folders.length > 0
        ? Array.from(new Set(parsed.folders.map((f) => String(f).trim()).filter(Boolean)))
        : DEFAULT_FOLDERS;
    const assignments =
      parsed.assignments && typeof parsed.assignments === 'object' ? parsed.assignments : {};
    return { folders, assignments };
  } catch {
    return { folders: DEFAULT_FOLDERS, assignments: {} };
  }
}

function writeStore(userId: string, store: SavedStore) {
  try {
    localStorage.setItem(getStorageKey(userId), JSON.stringify(store));
  } catch {
    // ignore storage errors
  }
}

interface SavedCollectionsPanelProps {
  userId: string;
  posts: FeedPost[];
  onOpenPost: (postId: string) => void;
}

export function SavedCollectionsPanel({
  userId,
  posts,
  onOpenPost,
}: SavedCollectionsPanelProps) {
  const [store, setStore] = useState<SavedStore>(() => readStore(userId));
  const [activeFolder, setActiveFolder] = useState<string>('ALL');
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [assigningPostId, setAssigningPostId] = useState<string | null>(null);

  useEscapeKey(Boolean(assigningPostId) || creating, () => {
    if (assigningPostId) {
      setAssigningPostId(null);
      return;
    }
    setCreating(false);
  });

  useEffect(() => {
    setStore(readStore(userId));
  }, [userId]);

  const updateStore = (next: SavedStore) => {
    setStore(next);
    writeStore(userId, next);
  };

  const handleCreateFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim().slice(0, 20);
    if (!clean) return;
    if (!store.folders.some((f) => f.toLowerCase() === clean.toLowerCase())) {
      updateStore({ ...store, folders: [...store.folders, clean] });
    }
    setActiveFolder(clean);
    setNewName('');
    setCreating(false);
  };

  const handleAssign = (postId: string, folder: string | null) => {
    const nextAssignments = { ...store.assignments };
    if (folder) nextAssignments[postId] = folder;
    else delete nextAssignments[postId];
    updateStore({ ...store, assignments: nextAssignments });
    setAssigningPostId(null);
  };

  const filteredPosts = useMemo(() => {
    if (activeFolder === 'ALL') return posts;
    return posts.filter((p) => store.assignments[p.id] === activeFolder);
  }, [activeFolder, posts, store.assignments]);

  const folderCount = (folder: string) =>
    posts.filter((p) => store.assignments[p.id] === folder).length;

  return (
    <div className="space-y-3 pt-3">
      {/* Collection Folder Strip */}
      <div className="no-scrollbar flex items-center gap-2 overflow-x-auto px-4 pb-1">
        <button
          type="button"
          onClick={() => setActiveFolder('ALL')}
          className={`flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold transition-colors cursor-pointer ${
            activeFolder === 'ALL'
              ? 'bg-brand-gradient text-white shadow-sm'
              : 'border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] text-[#525266] dark:text-[#B4B4C7]'
          }`}
        >
          <span>All</span>
          <span className="tabular-nums opacity-80">{posts.length}</span>
        </button>

        {store.folders.map((folder) => {
          const active = activeFolder === folder;
          const count = folderCount(folder);
          return (
            <button
              key={folder}
              type="button"
              onClick={() => setActiveFolder(folder)}
              className={`flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold transition-colors cursor-pointer ${
                active
                  ? 'bg-brand-gradient text-white shadow-sm'
                  : 'border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] text-[#525266] dark:text-[#B4B4C7] hover:border-[#EC4899]/50'
              }`}
            >
              <span>{folder}</span>
              {count > 0 && <span className="tabular-nums opacity-80">{count}</span>}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setCreating((v) => !v)}
          className="flex min-h-[34px] shrink-0 items-center gap-1 rounded-full border border-dashed border-[#EC4899]/50 px-3 text-xs font-bold text-[#EC4899] hover:bg-[#EC4899]/10 transition-colors cursor-pointer"
        >
          <FolderPlus size={13} />
          <span>New</span>
        </button>
      </div>

      {/* Inline New Collection Creator */}
      {creating && (
        <form onSubmit={handleCreateFolder} className="flex items-center gap-2 px-4">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            maxLength={20}
            autoFocus
            placeholder="Collection name (e.g. Outfits)"
            className="flex-1 min-h-[40px] rounded-xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] px-3 text-xs text-[#111118] dark:text-white focus:border-[#EC4899] focus:outline-none"
          />
          <button
            type="submit"
            className="min-h-[40px] rounded-xl bg-brand-gradient px-4 text-xs font-bold text-white cursor-pointer"
          >
            Add
          </button>
          <button
            type="button"
            onClick={() => setCreating(false)}
            aria-label="Cancel new collection"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-black/10 dark:border-white/12 cursor-pointer"
          >
            <X size={14} />
          </button>
        </form>
      )}

      {/* Grid */}
      {filteredPosts.length === 0 ? (
        <div className="mx-4 rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-8 text-center space-y-1">
          <p className="text-sm font-bold text-[#111118] dark:text-white">
            {activeFolder === 'ALL' ? 'Nothing saved yet 🔖' : `No posts in "${activeFolder}" yet`}
          </p>
          <p className="text-xs text-[#76768C] dark:text-[#9898B0]">
            {activeFolder === 'ALL'
              ? 'Tap the bookmark icon on any post or reel to save it here.'
              : 'Tap the folder badge on any saved post in All to move it here.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-3 md:grid-cols-4 gap-0.5 px-0.5">
          {filteredPosts.map((p) => {
            const isMulti = Array.isArray(p.media) && p.media.length > 1;
            const isVid =
              Boolean(p.is_reel) ||
              (Array.isArray(p.media) && p.media[0]?.kind === 'video') ||
              p.media_url.includes('video');
            const assigned = store.assignments[p.id];

            return (
              <div key={p.id} className="group relative aspect-square overflow-hidden bg-black/10 dark:bg-white/5">
                <button
                  type="button"
                  onClick={() => onOpenPost(p.id)}
                  className="h-full w-full cursor-pointer"
                >
                  <img
                    src={p.media_url}
                    alt={p.caption || 'Saved post'}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                </button>

                {(isMulti || isVid) && (
                  <span className="pointer-events-none absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm">
                    {isVid ? <Play size={11} className="fill-white ml-0.5" /> : <Layers size={11} />}
                  </span>
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setAssigningPostId(p.id);
                  }}
                  aria-label="Organize saved post"
                  className="absolute bottom-1.5 left-1.5 inline-flex max-w-[calc(100%-12px)] items-center gap-1 rounded-full bg-black/68 px-2 py-1 text-[10px] font-bold text-white backdrop-blur-sm hover:bg-black/85 cursor-pointer"
                >
                  <Tag size={10} className="shrink-0" />
                  <span className="truncate">{assigned || 'Organize'}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Assign Folder Modal */}
      {assigningPostId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Move to collection"
          onClick={() => setAssigningPostId(null)}
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/60 backdrop-blur-sm md:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[400px] rounded-t-3xl md:rounded-3xl border-t md:border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] p-5 pb-safe md:pb-5 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-[#111118] dark:text-white">
                Save to Collection
              </h3>
              <button
                type="button"
                onClick={() => setAssigningPostId(null)}
                aria-label="Close"
                className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-black/6 dark:hover:bg-white/10 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {store.folders.map((folder) => {
                const selected = store.assignments[assigningPostId] === folder;
                return (
                  <button
                    key={folder}
                    type="button"
                    onClick={() => handleAssign(assigningPostId, selected ? null : folder)}
                    className={`flex min-h-[42px] items-center justify-center rounded-2xl border px-3 text-xs font-bold transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#EC4899] bg-[#EC4899]/12 text-[#EC4899]'
                        : 'border-black/10 dark:border-white/12 text-[#111118] dark:text-white hover:bg-black/4 dark:hover:bg-white/6'
                    }`}
                  >
                    {folder}
                  </button>
                );
              })}
            </div>
            {store.assignments[assigningPostId] && (
              <button
                type="button"
                onClick={() => handleAssign(assigningPostId, null)}
                className="w-full min-h-[38px] rounded-xl text-xs font-semibold text-rose-500 hover:bg-rose-500/10 cursor-pointer"
              >
                Remove from collection
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
