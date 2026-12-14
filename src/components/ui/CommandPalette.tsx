import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import { MagnifyingGlass } from '@phosphor-icons/react';
import { $paletteOpen, $shortcutsOpen } from '../../store/uiStore';
import { COMMANDS, formatKeys, runCommand, type Command } from '../../store/actions';

function score(command: Command, tokens: string[]): number {
  const title = command.title.toLowerCase();
  const haystack = `${command.group} ${command.title} ${command.keywords ?? ''}`.toLowerCase();
  let total = 0;
  for (const token of tokens) {
    if (!haystack.includes(token)) return -1;
    total += title.startsWith(token) ? 3 : title.includes(token) ? 2 : 1;
  }
  return total;
}

export function CommandPalette() {
  const open = useStore($paletteOpen);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  const items = useMemo(() => {
    if (!open) return [];
    const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
    const usable = COMMANDS.filter((c) => !c.hidden && (!c.enabled || c.enabled()));
    if (!tokens.length) return usable;
    return usable
      .map((c) => ({ c, s: score(c, tokens) }))
      .filter((x) => x.s >= 0)
      .sort((a, b) => b.s - a.s)
      .map((x) => x.c);
  }, [open, query]);

  useEffect(() => {
    if (open) {
      returnFocus.current = document.activeElement as HTMLElement | null;
      setQuery('');
      setActive(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    } else {
      returnFocus.current?.focus?.();
    }
  }, [open]);

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active, items]);

  if (!open) return null;

  const close = () => $paletteOpen.set(false);
  const choose = (command: Command | undefined) => {
    if (!command) return;
    close();
    // Let the palette unmount and focus return first.
    window.setTimeout(() => void runCommand(command.id), 0);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => (items.length ? (i + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(items[active]);
    }
  };

  return (
    <div className="overlay-backdrop palette-backdrop" onMouseDown={close}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Command palette" onMouseDown={(e) => e.stopPropagation()} onKeyDown={onKeyDown}>
        <div className="palette-input-row">
          <MagnifyingGlass size={16} aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command: export, dark, center, background…"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={items[active] ? `palette-${items[active].id}` : undefined}
            aria-label="Search commands"
            spellCheck={false}
            autoComplete="off"
          />
        </div>
        <ul id="palette-list" ref={listRef} role="listbox" className="palette-list">
          {items.length === 0 && <li className="palette-empty">No matching commands</li>}
          {items.map((command, i) => (
            <li
              key={command.id}
              id={`palette-${command.id}`}
              role="option"
              aria-selected={i === active}
              className="palette-item"
              onMouseMove={() => i !== active && setActive(i)}
              onClick={() => choose(command)}
            >
              <span className="palette-group">{command.group}</span>
              <span className="palette-title">{command.title}</span>
              {command.keys && <kbd className="palette-keys">{formatKeys(command.keys)}</kbd>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const STATIC_SHORTCUTS: [string, string][] = [
  ['Undo / Redo', 'mod+Z · mod+shift+Z'],
  ['Duplicate layer', 'mod+D'],
  ['Delete layer', 'Delete'],
  ['Copy / Cut / Paste layer', 'mod+C · mod+X · mod+V'],
  ['Nudge 1 pt / 10 pt', 'Arrows · Shift+Arrows'],
  ['Forward / Backward', 'mod+] · mod+['],
  ['Copy / Paste style', 'mod+Alt+C · mod+Alt+V'],
];

// Static strings write the modifier as "mod+"; show it the way this platform does.
const prettyStatic = (text: string) =>
  text
    .replace(/mod\+shift\+/gi, formatKeys('mod+shift+x').slice(0, -1))
    .replace(/mod\+alt\+/gi, formatKeys('mod+alt+x').slice(0, -1))
    .replace(/mod\+/gi, formatKeys('mod+x').slice(0, -1));

export function ShortcutsDialog() {
  const open = useStore($shortcutsOpen);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') $shortcutsOpen.set(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  if (!open) return null;
  const withKeys = COMMANDS.filter((c) => c.keys);
  return (
    <div className="overlay-backdrop" onMouseDown={() => $shortcutsOpen.set(false)}>
      <div className="shortcuts-dialog" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" onMouseDown={(e) => e.stopPropagation()}>
        <h2>Keyboard shortcuts</h2>
        <dl>
          {withKeys.map((c) => (
            <div key={c.id}>
              <dt>{c.title}</dt>
              <dd>
                <kbd>{formatKeys(c.keys!)}</kbd>
              </dd>
            </div>
          ))}
          {STATIC_SHORTCUTS.map(([label, keys]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                <kbd>{prettyStatic(keys)}</kbd>
              </dd>
            </div>
          ))}
        </dl>
        <p className="shortcuts-hint">Press {formatKeys('mod+k')} to search every command.</p>
      </div>
    </div>
  );
}
