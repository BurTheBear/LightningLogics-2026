"use client";

// Pyro's memory, kept in this browser:
// - chats: each demo person's recent conversations survive a refresh
// - kitchen notes: things staff tell Pyro to remember ("remember that the
//   fryer thermostat runs hot"), which Pyro then uses in its answers

import { useSyncExternalStore } from "react";

export type KitchenNote = { id: string; text: string; by: string; at: string };
export type SavedChat<M> = { id: string; title: string; updated: number; messages: M[] };

const NOTES_KEY = "pyro-notes-v1";
const CHATS_KEY = (user: string) => `pyro-chats-v1:${user}`;
const MAX_CHATS = 12;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or blocked: memory just won't persist
  }
}

// ---------- kitchen notes ----------
const noteListeners = new Set<() => void>();
let notesCache: KitchenNote[] | null = null;
const EMPTY_NOTES: KitchenNote[] = [];
function notes() {
  if (notesCache === null) notesCache = read<KitchenNote[]>(NOTES_KEY, []);
  return notesCache;
}
function setNotes(next: KitchenNote[]) {
  notesCache = next;
  write(NOTES_KEY, next);
  noteListeners.forEach((l) => l());
}
export function useKitchenNotes() {
  return useSyncExternalStore(
    (l) => {
      noteListeners.add(l);
      const onStorage = (e: StorageEvent) => {
        if (e.key === null || e.key === NOTES_KEY) {
          notesCache = null;
          l();
        }
      };
      window.addEventListener("storage", onStorage);
      return () => {
        noteListeners.delete(l);
        window.removeEventListener("storage", onStorage);
      };
    },
    notes,
    () => EMPTY_NOTES,
  );
}
export function getKitchenNotes() {
  return typeof window === "undefined" ? EMPTY_NOTES : notes();
}
export function addKitchenNote(text: string, by: string) {
  const note: KitchenNote = { id: `n${Date.now()}`, text, by, at: new Date().toISOString() };
  setNotes([note, ...notes()].slice(0, 30));
  return note;
}
export function removeKitchenNote(id: string) {
  setNotes(notes().filter((n) => n.id !== id));
}
export function clearKitchenNotes() {
  setNotes([]);
}

/** "remember that X" / "recuerda que X" → X */
export function noteToRemember(text: string): string | null {
  const m = text.match(/^\s*(?:pyro[,:]?\s*)?(?:please\s+)?(?:remember|note|keep in mind)(?:\s+that)?[:,]?\s+(.{3,})$/i) ?? text.match(/^\s*(?:pyro[,:]?\s*)?(?:por favor\s+)?(?:recuerda|anota|ten en cuenta)(?:\s+que)?[:,]?\s+(.{3,})$/i);
  return m ? m[1].trim().replace(/[.!]+$/, "") : null;
}
export const ASKS_WHAT_YOU_REMEMBER = /what do you remember|what have i told you|your (kitchen )?notes|qu[eé] recuerdas|tus notas/i;
export const ASKS_TO_FORGET = /^\s*(forget everything|forget all|clear (your )?(memory|notes)|olvida todo|borra (tus )?notas)/i;

/** Notes as a short block for the AI prompt. */
export function notesForPrompt(list: KitchenNote[]) {
  if (!list.length) return "";
  return "KITCHEN NOTES (staff told you these; use them when relevant)\n" + list.slice(0, 8).map((n) => `- ${n.text} (from ${n.by})`).join("\n");
}

// ---------- chats ----------
export function loadChats<M>(user: string): SavedChat<M>[] {
  return read<SavedChat<M>[]>(CHATS_KEY(user), []);
}
export function saveChat<M>(user: string, chat: SavedChat<M>) {
  const rest = loadChats<M>(user).filter((c) => c.id !== chat.id);
  write(CHATS_KEY(user), [chat, ...rest].slice(0, MAX_CHATS));
}
export function deleteChat(user: string, id: string) {
  write(CHATS_KEY(user), loadChats(user).filter((c) => c.id !== id));
}
