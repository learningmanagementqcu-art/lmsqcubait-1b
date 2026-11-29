import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { useWorkspace } from "../app/WorkspaceContext";
import { searchItems } from "../domain/lms";
import { Icon } from "./Icon";

function Highlight({ text, query }: { text: string; query: string }) {
  const value = query.trim();
  if (!value) return <>{text}</>;
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = text.split(new RegExp(`(${escaped})`, "ig"));
  return <>{parts.map((part, index) => part.toLowerCase() === value.toLowerCase() ? <mark key={index}>{part}</mark> : <span key={index}>{part}</span>)}</>;
}

export function SearchOverlay() {
  const { state, update, setSearchOpen, rememberSearch, chooseSearch } = useWorkspace();
  const inputRef = useRef<HTMLInputElement>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const results = useMemo(() => searchItems(state, state.searchQuery), [state.courses, state.subjects, state.materials, state.activities, state.enrollments, state.user, state.profile, state.searchQuery, state.searchType]);
  const resultsRef = useRef(results);
  resultsRef.current = results;
  useEffect(() => {
    update({ searchResults: results, searchIndex: Math.min(state.searchIndex, Math.max(0, results.length - 1)) });
  }, [results]);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    inputRef.current?.focus(); inputRef.current?.select();
    document.body.style.overflow = "hidden";
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); setSearchOpen(false); return; }
      if (event.target !== inputRef.current || !["ArrowDown", "ArrowUp", "Enter"].includes(event.key)) return;
      event.preventDefault();
      if (event.key === "ArrowDown") update({ searchIndex: Math.min(stateRef.current.searchIndex + 1, Math.max(0, resultsRef.current.length - 1)) });
      if (event.key === "ArrowUp") update({ searchIndex: Math.max(stateRef.current.searchIndex - 1, 0) });
      if (event.key === "Enter") { const item = resultsRef.current[stateRef.current.searchIndex]; if (item) chooseSearch(item); }
    };
    document.addEventListener("keydown", keydown);
    return () => { document.removeEventListener("keydown", keydown); document.body.style.overflow = ""; previous?.focus(); };
  }, []);
  const groups = ["course", "lesson", "subject", "material", "activity"] as const;
  let content: ReactNode;
  if (!state.searchQuery.trim()) content = state.recentSearches.length ? <><div className="search-group-label">Recent searches</div>{state.recentSearches.map((query) => <button className="search-result" key={query} onClick={() => { rememberSearch(query); update({ searchQuery: query, searchIndex: 0 }); }}><Icon name="clock" size={17} /><span><strong>{query}</strong><span>Search again</span></span></button>)}</> : <div className="search-empty">Start typing to search your entire learning workspace.<br /><span style={{ fontSize: 11 }}>Try “database”, “lesson 3”, or “HTML forms”.</span></div>;
  else if (!results.length) content = <div className="search-empty">No results for “{state.searchQuery}”.<br /><span style={{ fontSize: 11 }}>Try a shorter keyword or a different filter.</span></div>;
  else content = groups.map((type) => {
    const items = results.filter((item) => item.type === type);
    if (!items.length) return null;
    return <div key={type}><div className="search-group-label">{type === "material" ? "Materials" : type === "activity" ? "Activities" : type[0].toUpperCase() + type.slice(1) + "s"}</div>{items.map((item) => { const index = results.indexOf(item); return <button className={`search-result ${index === state.searchIndex ? "selected" : ""}`} key={`${item.type}-${item.id}`} onMouseEnter={() => update({ searchIndex: index })} onClick={() => chooseSearch(item)}><span className="list-icon" style={{ width: 34, height: 34 }}><Icon name={item.iconName} size={16} /></span><span><strong><Highlight text={item.title} query={state.searchQuery} /></strong><span>{item.subtitle}</span></span><Icon name="arrow" size={15} /></button>; })}</div>;
  });
  return <div className="search-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setSearchOpen(false); }}><section className="search-dialog" role="dialog" aria-modal="true" aria-label="Global search"><div className="search-input-wrap"><Icon name="search" size={21} /><input ref={inputRef} value={state.searchQuery} onChange={(event) => update({ searchQuery: event.target.value, searchIndex: 0 })} placeholder="Search courses, lessons, subjects, materials, activities…" autoComplete="off" /><button className="icon-button" style={{ width: 32, height: 32 }} onClick={() => setSearchOpen(false)} aria-label="Close search"><Icon name="close" size={16} /></button></div><div className="toolbar" style={{ padding: "12px 16px 0", marginBottom: 0 }}>{(["all", "course", "lesson", "subject", "material", "activity"] as const).map((type) => <button className={`tab ${state.searchType === type ? "active" : ""}`} key={type} onClick={() => update({ searchType: type, searchIndex: 0 })}>{type === "all" ? "Everything" : type[0].toUpperCase() + type.slice(1)}</button>)}</div><div className="search-body">{content}</div></section></div>;
}

export function SearchShortcut() {
  const { searchOpen, setSearchOpen } = useWorkspace();
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setSearchOpen(!searchOpen); }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [searchOpen, setSearchOpen]);
  return null;
}
