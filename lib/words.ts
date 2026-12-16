import { Word } from '@/types/spelling';
import words2027 from '@/data/canada-spelling-bee-2027-school-qualification.json';

export const WORDS: Word[] = (words2027 as any[]).map(word => ({
  ...word,
  number: word.index,
}));

export const WORDS_PER_PAGE = 10;

export function getTotalPages(): number {
  return Math.ceil(WORDS.length / WORDS_PER_PAGE);
}

export function getWordsForPage(page: number): Word[] {
  const startIndex = (page - 1) * WORDS_PER_PAGE;
  const endIndex = startIndex + WORDS_PER_PAGE;
  return WORDS.slice(startIndex, endIndex);
}

export function isValidPage(page: number): boolean {
  return page >= 1 && page <= getTotalPages();
}
