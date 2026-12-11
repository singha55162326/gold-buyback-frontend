'use client';

import { type ReactNode, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface FilterComboboxOption {
  value: string;
  label: string;
  meta?: string;
  badge?: string;
  muted?: boolean;
}

interface FilterComboboxProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: FilterComboboxOption[];
  allLabel?: string;
  headerLabel?: string;
  emptyText?: string;
  ariaLabel: string;
  className?: string;
  wrapperClassName?: string;
  disabled?: boolean;
  minMenuWidth?: number;
  leadingIcon?: ReactNode;
}

interface MenuCoords {
  left: number;
  top?: number;
  bottom?: number;
  width: number;
  maxHeight: number;
  placement: 'bottom' | 'top';
}

const DEFAULT_MIN_MENU_WIDTH = 220;
const MAX_MENU_HEIGHT = 256;
const VIEWPORT_PADDING = 10;
const MENU_OFFSET = 6;

/**
 * Searchable themed filter combobox using clean minimalist input and popover
 * styling, supporting keyboard navigation, match highlighting, and clearing
 * back to "All" (`""`).
 */
export function FilterCombobox({
  id,
  value,
  onChange,
  options,
  allLabel = '— ທັງໝົດ —',
  headerLabel,
  emptyText = 'ບໍ່ພົບລາຍການທີ່ຄົ້ນຫາ',
  ariaLabel,
  className = '',
  wrapperClassName = '',
  disabled = false,
  minMenuWidth = DEFAULT_MIN_MENU_WIDTH,
  leadingIcon,
}: FilterComboboxProps) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const listboxId = `${controlId}-listbox`;

  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const selected = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  );

  const [query, setQuery] = useState(selected?.label ?? '');
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState(false);
  const [isFiltering, setIsFiltering] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [coords, setCoords] = useState<MenuCoords | null>(null);

  useEffect(() => {
    if (!editing) {
      setQuery(selected?.label ?? '');
    }
  }, [selected, editing]);

  const displayValue = editing ? query : (selected?.label ?? '');
  const trimmedQuery = displayValue.trim();
  const normalizedQuery = trimmedQuery.toLowerCase();

  // Include the "All" (`""`) row at the top when not filtering or when it matches the query.
  const navigableItems = useMemo(() => {
    const allEntry: FilterComboboxOption = { value: '', label: allLabel };
    if (!isFiltering || !normalizedQuery) {
      return [allEntry, ...options];
    }
    const startsWith: FilterComboboxOption[] = [];
    const contains: FilterComboboxOption[] = [];
    for (const opt of options) {
      const labelLower = opt.label.toLowerCase();
      const metaLower = (opt.meta ?? '').toLowerCase();
      const badgeLower = (opt.badge ?? '').toLowerCase();
      if (labelLower.startsWith(normalizedQuery) || metaLower.startsWith(normalizedQuery)) {
        startsWith.push(opt);
      } else if (
        labelLower.includes(normalizedQuery) ||
        metaLower.includes(normalizedQuery) ||
        badgeLower.includes(normalizedQuery)
      ) {
        contains.push(opt);
      }
    }
    const matched = [...startsWith, ...contains];
    if (allLabel.toLowerCase().includes(normalizedQuery)) {
      return [allEntry, ...matched];
    }
    return matched;
  }, [options, allLabel, isFiltering, normalizedQuery]);

  const closeMenu = useCallback(
    (committed = false) => {
      setOpen(false);
      setIsFiltering(false);
      setEditing(false);
      if (!committed) {
        setQuery(selected?.label ?? '');
      }
    },
    [selected],
  );

  const updatePosition = useCallback(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const desiredWidth = Math.min(
      Math.max(rect.width, minMenuWidth),
      vw - VIEWPORT_PADDING * 2,
    );
    const left = Math.max(
      VIEWPORT_PADDING,
      Math.min(rect.left, vw - desiredWidth - VIEWPORT_PADDING),
    );

    const spaceBelow = vh - rect.bottom - VIEWPORT_PADDING - MENU_OFFSET;
    const spaceAbove = rect.top - VIEWPORT_PADDING - MENU_OFFSET;
    const openAbove = spaceBelow < 210 && spaceAbove > spaceBelow;

    const availableSpace = openAbove ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(140, Math.min(MAX_MENU_HEIGHT, availableSpace - 44));

    if (openAbove) {
      setCoords({
        left,
        bottom: vh - rect.top + MENU_OFFSET,
        width: desiredWidth,
        maxHeight,
        placement: 'top',
      });
    } else {
      setCoords({
        left,
        top: rect.bottom + MENU_OFFSET,
        width: desiredWidth,
        maxHeight,
        placement: 'bottom',
      });
    }
  }, [minMenuWidth]);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const handleReposition = () => updatePosition();
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (navigableItems.length === 0) {
      setActiveIndex(-1);
    } else if (activeIndex < 0 || activeIndex >= navigableItems.length) {
      setActiveIndex(0);
    }
  }, [navigableItems.length, activeIndex]);

  useEffect(() => {
    if (!open || activeIndex < 0 || !listRef.current) return;
    const item = listRef.current.querySelector<HTMLElement>(
      `[data-option-index="${activeIndex}"]`,
    );
    item?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex]);

  useEffect(() => {
    if (!open) return;

    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (wrapperRef.current?.contains(target) || panelRef.current?.contains(target)) {
        return;
      }
      closeMenu(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        closeMenu(false);
      }
    };

    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, closeMenu]);

  const openMenu = (filtering: boolean) => {
    if (disabled) return;
    setIsFiltering(filtering);
    const currentIdx = value ? options.findIndex((o) => o.value === value) + 1 : 0;
    setActiveIndex(!filtering && currentIdx >= 0 ? currentIdx : 0);
    setOpen(true);
  };

  const selectOption = (opt: FilterComboboxOption) => {
    setEditing(false);
    setQuery(opt.value ? opt.label : '');
    onChange(opt.value);
    closeMenu(true);
    inputRef.current?.focus();
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        openMenu(false);
        return;
      }
      if (navigableItems.length > 0) {
        setActiveIndex((prev) => (prev + 1) % navigableItems.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        openMenu(false);
        return;
      }
      if (navigableItems.length > 0) {
        setActiveIndex((prev) => (prev <= 0 ? navigableItems.length - 1 : prev - 1));
      }
    } else if (e.key === 'Enter' && open) {
      e.preventDefault();
      if (activeIndex >= 0 && activeIndex < navigableItems.length) {
        selectOption(navigableItems[activeIndex]);
      }
    } else if (e.key === 'Tab') {
      closeMenu(false);
    }
  };

  const renderHighlightedLabel = (label: string) => {
    if (!isFiltering || !normalizedQuery) return label;
    const matchIdx = label.toLowerCase().indexOf(normalizedQuery);
    if (matchIdx === -1) return label;
    const before = label.slice(0, matchIdx);
    const match = label.slice(matchIdx, matchIdx + trimmedQuery.length);
    const after = label.slice(matchIdx + trimmedQuery.length);
    return (
      <>
        {before}
        <mark className="bg-transparent font-semibold text-primary underline decoration-primary/40 underline-offset-2">
          {match}
        </mark>
        {after}
      </>
    );
  };

  const showClear = !disabled && Boolean(value || (editing && query));

  return (
    <div ref={wrapperRef} className={`relative ${wrapperClassName}`}>
      {leadingIcon && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--gold-icon)]"
        >
          {leadingIcon}
        </span>
      )}

      <input
        ref={inputRef}
        id={controlId}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={
          open && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined
        }
        aria-label={ariaLabel}
        autoComplete="off"
        disabled={disabled}
        placeholder={allLabel}
        value={displayValue}
        onFocus={() => {
          if (!open) openMenu(false);
        }}
        onClick={() => {
          if (!open) openMenu(false);
        }}
        onChange={(e) => {
          const text = e.target.value;
          setEditing(true);
          setQuery(text);
          if (text === '') {
            onChange('');
          }
          setIsFiltering(true);
          setActiveIndex(0);
          if (!open) setOpen(true);
        }}
        onKeyDown={handleInputKeyDown}
        className={`h-9 w-full rounded-md border bg-card px-3 text-xs text-foreground shadow-sm transition-colors placeholder:text-muted-foreground/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 ${leadingIcon ? 'pl-8 ' : ''}${
          showClear ? 'pr-14' : 'pr-8'
        } ${open ? 'border-ring ring-2 ring-ring/20' : 'border-input hover:border-[var(--border-hover)]'} ${className}`}
      />

      {showClear && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={`ລ້າງ ${ariaLabel}`}
          title="ລ້າງ"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setEditing(false);
            setQuery('');
            onChange('');
            openMenu(false);
            inputRef.current?.focus();
          }}
          className="absolute right-7 top-1/2 -translate-y-1/2 cursor-pointer rounded-md p-1 text-muted-foreground transition-colors duration-150 hover:bg-secondary hover:text-foreground"
        >
          <svg
            className="h-3.5 w-3.5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      )}

      <button
        type="button"
        tabIndex={-1}
        disabled={disabled}
        aria-label={open ? `ປິດ ${ariaLabel}` : `ເປີດ ${ariaLabel}`}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (open) {
            closeMenu(false);
          } else {
            openMenu(false);
            inputRef.current?.focus();
          }
        }}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer rounded-md p-1 text-muted-foreground transition-colors duration-150 hover:bg-secondary hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
      >
        <svg
          className={`h-4 w-4 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={panelRef}
            style={{
              position: 'fixed',
              left: `${coords.left}px`,
              width: `${coords.width}px`,
              ...(coords.placement === 'top'
                ? { bottom: `${coords.bottom}px` }
                : { top: `${coords.top}px` }),
            }}
            className="z-[70] overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-lg"
          >
            <div className="flex items-center justify-between gap-2 border-b border-border bg-secondary/60 px-3 py-1.5 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--gold)]" aria-hidden="true" />
                {isFiltering && trimmedQuery
                  ? `ພົບ ${navigableItems.length} ລາຍການ`
                  : `${headerLabel ?? ariaLabel} (${options.length})`}
              </span>
              <span className="hidden sm:inline text-[10px] text-muted-foreground">↑↓ ເລືອກ · Enter</span>
            </div>

            <div
              ref={listRef}
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel}
              style={{ maxHeight: `${coords.maxHeight}px` }}
              className="overflow-y-auto p-1.5 space-y-0.5"
            >
              {navigableItems.length === 0 ? (
                <div className="px-3 py-4 text-center text-xs text-muted-foreground">{emptyText}</div>
              ) : (
                navigableItems.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={opt.value || '__all__'}
                      id={`${listboxId}-opt-${idx}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      data-option-index={idx}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        selectOption(opt);
                      }}
                      className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors duration-150 ${
                        isSelected
                          ? 'bg-accent font-semibold text-primary'
                          : isActive
                            ? 'bg-secondary text-foreground'
                            : opt.muted
                              ? 'text-muted-foreground hover:bg-secondary'
                              : 'text-foreground hover:bg-secondary'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 shrink-0 rounded-full transition-colors ${
                            isSelected
                              ? 'bg-primary'
                              : isActive
                                ? 'bg-[var(--gold)]'
                                : 'bg-border'
                          }`}
                        />
                        <span className="truncate">{renderHighlightedLabel(opt.label)}</span>
                      </span>

                      <span className="flex shrink-0 items-center gap-1.5">
                        {opt.meta && (
                          <span className="font-mono text-[10px] text-muted-foreground">
                            {renderHighlightedLabel(opt.meta)}
                          </span>
                        )}
                        {opt.badge && (
                          <span className="rounded-md border border-border bg-secondary px-1.5 py-0.5 text-[10px] text-muted-foreground">
                            {opt.badge}
                          </span>
                        )}
                        {isSelected && (
                          <svg
                            className="h-3.5 w-3.5 shrink-0 text-primary"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <path d="m5 12 5 5L20 7" />
                          </svg>
                        )}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
