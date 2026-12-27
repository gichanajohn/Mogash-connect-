import { motion } from 'motion/react';
import { useEffect, useState } from 'react';

const REACTION_EMOJIS = ['🔥', '😂', '😍', '👏', '💯'] as const;
type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

const STORAGE_KEY = 'tc_post_reactions_v1';

type ReactionsMap = Record<string, ReactionEmoji>;

function readReactions(): ReactionsMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as ReactionsMap) : {};
  } catch {
    return {};
  }
}

function saveReaction(postId: string, emoji: ReactionEmoji | null) {
  try {
    const map = readReactions();
    if (emoji) map[postId] = emoji;
    else delete map[postId];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

interface PostReactionsBarProps {
  postId: string;
}

export function PostReactionsBar({ postId }: PostReactionsBarProps) {
  const [selected, setSelected] = useState<ReactionEmoji | null>(null);

  useEffect(() => {
    setSelected(readReactions()[postId] ?? null);
  }, [postId]);

  const handleToggle = (emoji: ReactionEmoji) => {
    const next = selected === emoji ? null : emoji;
    setSelected(next);
    saveReaction(postId, next);
  };

  return (
    <div
      className="flex items-center gap-1 pt-0.5"
      role="group"
      aria-label="Quick reactions"
    >
      {REACTION_EMOJIS.map((emoji) => {
        const active = selected === emoji;
        return (
          <motion.button
            key={emoji}
            type="button"
            whileTap={{ scale: 0.8 }}
            onClick={() => handleToggle(emoji)}
            aria-pressed={active}
            aria-label={`React with ${emoji}`}
            className={`inline-flex h-8 min-w-[34px] items-center justify-center rounded-full border px-2 text-sm transition-all cursor-pointer ${
              active
                ? 'border-[#EC4899]/60 bg-[#EC4899]/12 scale-105 shadow-xs'
                : 'border-transparent bg-black/[0.03] dark:bg-white/[0.05] opacity-80 hover:opacity-100 hover:bg-black/[0.06] dark:hover:bg-white/[0.1]'
            }`}
          >
            <span>{emoji}</span>
          </motion.button>
        );
      })}
    </div>
  );
}
