import { BALANCE } from '../data/balance';
import type { StickerId, WorkbenchId } from '../data/ids';

/**
 * Pictures the panels show. A picture's file is named after the thing's id, so new content needs
 * a file and nothing here. Every picture is optional: until its file exists the panel shows the
 * stand-in it had before there was art.
 */

const base = import.meta.env.BASE_URL;

export function stickerArt(id: StickerId): string {
  return `${base}assets/stickers/${id}.png`;
}

export function workbenchArt(id: WorkbenchId): string {
  return `${base}assets/workbench/${id}.png`;
}

/** A Shelf jar under the lid of this grade (an index into BALANCE.shelf.grades). */
export function lidArt(grade: number): string {
  const grades = BALANCE.shelf.grades;
  const name = grades[Math.max(0, Math.min(grades.length - 1, grade))]?.name ?? 'Bronze';
  return `${base}assets/shelf/jar_${name.toLowerCase()}.png`;
}

/**
 * An image that is purely decoration. `onShown` runs once the file has loaded, so the caller can
 * hide its stand-in. A missing file takes the image out again and leaves the stand-in.
 */
export function picture(src: string, className: string, onShown?: () => void): HTMLImageElement {
  const image = document.createElement('img');
  image.className = className;
  image.alt = '';
  image.draggable = false;
  image.addEventListener('load', () => onShown?.());
  image.addEventListener('error', () => image.remove());
  image.src = src;
  return image;
}
