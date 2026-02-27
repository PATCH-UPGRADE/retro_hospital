/**
 * localStorage-backed save slots and JSON file export/import.
 */

import { SAVE_VERSION, type SaveFile } from './SaveTypes';

const SLOT_PREFIX = 'hospital-twin-save-';
const NUM_SLOTS = 3;

export interface SaveSlotMeta {
  slot: number;
  label: string;
  savedAt: string;
  isEmpty: boolean;
}

/** Get metadata for all 3 save slots. */
export function getSaveSlots(): SaveSlotMeta[] {
  const slots: SaveSlotMeta[] = [];
  for (let i = 1; i <= NUM_SLOTS; i++) {
    const raw = localStorage.getItem(`${SLOT_PREFIX}${i}`);
    if (raw) {
      try {
        const data = JSON.parse(raw) as SaveFile;
        slots.push({ slot: i, label: data.label, savedAt: data.savedAt, isEmpty: false });
      } catch {
        slots.push({ slot: i, label: '', savedAt: '', isEmpty: true });
      }
    } else {
      slots.push({ slot: i, label: '', savedAt: '', isEmpty: true });
    }
  }
  return slots;
}

/** Save data to a numbered slot (1-3). */
export function saveToSlot(slot: number, data: SaveFile): void {
  localStorage.setItem(`${SLOT_PREFIX}${slot}`, JSON.stringify(data));
}

/** Load data from a numbered slot (1-3). Returns null if empty/corrupt. */
export function loadFromSlot(slot: number): SaveFile | null {
  const raw = localStorage.getItem(`${SLOT_PREFIX}${slot}`);
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as SaveFile;
    if (data.version !== SAVE_VERSION) return null;
    return data;
  } catch {
    return null;
  }
}

/** Delete a save slot. */
export function deleteSlot(slot: number): void {
  localStorage.removeItem(`${SLOT_PREFIX}${slot}`);
}

/** Export save data as a downloadable JSON file. */
export function exportToFile(data: SaveFile): void {
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `hospital-save-${data.label.replace(/[^a-zA-Z0-9]/g, '_')}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Import save data from a file picker. Returns the parsed SaveFile or throws. */
export function importFromFile(): Promise<SaveFile> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';

    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        reject(new Error('No file selected'));
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(reader.result as string) as SaveFile;
          if (data.version !== SAVE_VERSION) {
            reject(new Error(`Save version mismatch: expected ${SAVE_VERSION}, got ${data.version}`));
            return;
          }
          resolve(data);
        } catch (err) {
          reject(new Error('Invalid save file'));
        }
      };
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.readAsText(file);
    };

    // Handle cancel (file dialog closed without selection)
    input.oncancel = () => reject(new Error('File selection cancelled'));

    input.click();
  });
}
