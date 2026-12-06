import { useEffect, useMemo, useRef, useState } from "react";
import { useWorkspace } from "../app/WorkspaceContext";
import { searchItems } from "../domain/lms";
import type { SearchItem, SearchType } from "../domain/types";
import { searchWorkspaceViaBackend } from "../services/api";
import { Icon } from "./Icon";

function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-lime-200 text-slate-900 rounded px-0.5">
        {text.slice(idx, idx + q.length)}
      </mark>
      {text.slice(idx + q.length)}
    </>
  );
}

const TYPES: SearchType[] = [
  "all",
  "subject",
  "lesson",
  "topic",
  "material",
  "activity",
];

const TYPE_LABELS: Record<SearchType, string> = {
  all: "Everything",
  subject: "Subjects",
  lesson: "Lessons",
  topic: "Modules",
  material: "Materials",
  activity: "Assignments",
};

export function SearchOverlay() {
  const { state, update, searchOpen, setSearchOpen, chooseSearch } =
    useWorkspace();
  const inputRef = useRef<HTMLInputElement>(null);
  const [remoteResults, setRemoteResults] = useState<SearchItem[]>([]);
  const [searchingRemote, setSearchingRemote] = useState(false);

  const localResults = useMemo(
    () => searchItems(state, state.searchQuery),
    [state],
  );

  useEffect(() => {
    const q = state.searchQuery.trim();
    if (!searchOpen || q.length < 2) {
      setRemoteResults([]);
      setSearchingRemote(false);
      return;
    }
    let active = true;
    setSearchingRemote(true);
    const timer = setTimeout(() => {
      void searchWorkspaceViaBackend(q, state.searchType)
        .then((rows) => {
          if (active) setRemoteResults(rows);
        })
        .catch(() => {
          if (active) setRemoteResults([]);
        })
        .finally(() => {
          if (active) setSearchingRemote(false);
        });
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchOpen, state.searchQuery, state.searchType]);

  const results = useMemo(() => {
    const seen = new Set<string>();
    const merged: SearchItem[] = [];
    for (const item of [...localResults, ...remoteResults]) {
      const key = `${item.type}:${item.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }
    return merged.slice(0, 40);
  }, [localResults, remoteResults]);

  const activeIndex = results.length
    ? Math.min(state.searchIndex, results.length - 1)
    : 0;

  useEffect(() => {
    if (!searchOpen) return;
    const id = setTimeout(() => inputRef.current?.focus(), 20);
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setSearchOpen(false);
      } else if (event.key === "ArrowDown" && results.length) {
        event.preventDefault();
        update({
          searchIndex: (activeIndex + 1) % results.length,
        });
      } else if (event.key === "ArrowUp" && results.length) {
        event.preventDefault();
        update({
          searchIndex: (activeIndex - 1 + results.length) % results.length,
        });
      } else if (event.key === "Enter" && results[activeIndex]) {
        event.preventDefault();
        chooseSearch(results[activeIndex]);
      }
    };
    document.addEventListener("keydown", keydown);
    return () => {
      clearTimeout(id);
      document.removeEventListener("keydown", keydown);
    };
  }, [searchOpen, results, activeIndex, chooseSearch, setSearchOpen, update]);

  if (!searchOpen) return null;

  const groups: Array<Exclude<SearchType, "all">> = [
    "subject",
    "lesson",
    "topic",
    "material",
    "activity",
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/45 backdrop-blur-xs pt-16 sm:pt-24 px-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) setSearchOpen(false);
      }}
    >
      <section
        className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-label="Global search"
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-100">
          <Icon name="search" size={19} className="text-slate-400" />
          <input
            ref={inputRef}
            value={state.searchQuery}
            onChange={(event) =>
              update({ searchQuery: event.target.value, searchIndex: 0 })
            }
            placeholder="Search your subjects, lessons, modules, materials, assignments..."
            autoComplete="off"
            className="w-full text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          {state.searchQuery && (
            <button
              type="button"
              onClick={() => update({ searchQuery: "", searchIndex: 0 })}
              className="px-2 py-1 rounded-md text-xs font-medium text-slate-500 hover:bg-slate-100"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center"
            onClick={() => setSearchOpen(false)}
            aria-label="Close search"
          >
            <Icon name="close" size={16} />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 px-4 py-2.5 bg-slate-50/70 border-b border-slate-100">
          {TYPES.map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => update({ searchType: type, searchIndex: 0 })}
              className={`px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                state.searchType === type
                  ? "bg-emerald-900 text-white"
                  : "text-slate-600 hover:bg-slate-200/60"
              }`}
            >
              {TYPE_LABELS[type]}
            </button>
          ))}
        </div>

        <div className="max-h-96 overflow-y-auto p-3">
          {!state.searchQuery.trim() ? (
            <div className="p-4">
              {state.recentSearches.length ? (
                <div>
                  <p className="text-xs font-semibold text-slate-400 mb-2">
                    Recent searches
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {state.recentSearches.map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() =>
                          update({ searchQuery: item, searchIndex: 0 })
                        }
                        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 hover:border-emerald-700 hover:text-emerald-900 transition-colors"
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-500 text-center py-6">
                  Type to search your subjects, lessons, study materials, and assignments.
                </p>
              )}
            </div>
          ) : results.length ? (
            <div className="space-y-3">
              {groups.map((type) => {
                const items = results.filter((item) => item.type === type);
                if (!items.length) return null;
                return (
                  <div key={type}>
                    <p className="px-2 py-1 text-xs font-semibold text-slate-400">
                      {TYPE_LABELS[type]}
                    </p>
                    <div className="space-y-1">
                      {items.map((item) => {
                        const index = results.indexOf(item);
                        const selected = index === activeIndex;
                        return (
                          <button
                            key={`${item.type}-${item.id}`}
                            type="button"
                            onMouseEnter={() => update({ searchIndex: index })}
                            onClick={() => chooseSearch(item)}
                            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${
                              selected
                                ? "bg-emerald-50 text-emerald-950"
                                : "hover:bg-slate-50 text-slate-900"
                            }`}
                          >
                            <span className="w-8 h-8 rounded-lg bg-slate-100 text-emerald-800 flex items-center justify-center shrink-0">
                              <Icon name={item.iconName} size={15} />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-sm font-semibold truncate">
                                <Highlight
                                  text={item.title}
                                  query={state.searchQuery}
                                />
                              </span>
                              <span className="block text-xs text-slate-500 truncate">
                                {item.subtitle}
                              </span>
                            </span>
                            <Icon
                              name="arrow"
                              size={14}
                              className="text-slate-400"
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : searchingRemote ? (
            <p className="text-sm text-slate-500 text-center py-8">
              Searching workspace...
            </p>
          ) : (
            <p className="text-sm text-slate-500 text-center py-8">
              No matching records found in your workspace.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}

export function SearchShortcut() {
  const { searchOpen, setSearchOpen } = useWorkspace();
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(!searchOpen);
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [searchOpen, setSearchOpen]);
  return null;
}
