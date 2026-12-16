import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { WordAnswer } from '@/types/spelling';

export interface ProgressSnapshot {
  answers: Record<number, WordAnswer>;
  autoMode: boolean;
  currentPage: number;
}

interface SpellingState {
  answers: Record<number, WordAnswer>;
  autoMode: boolean;
  currentPage: number;
  setAnswer: (wordNumber: number, word: string, studentAnswer: string) => void;
  getAnswerStatus: (wordNumber: number) => 'correct' | 'incorrect' | 'unanswered';
  resetTest: () => void;
  getTotalCorrect: () => number;
  getTotalIncorrect: () => number;
  getIncorrectWords: () => WordAnswer[];
  setAutoMode: (enabled: boolean) => void;
  setCurrentPage: (page: number) => void;
  replaceState: (snapshot: ProgressSnapshot) => void;
}

export const useSpellingStore = create<SpellingState>()(
  persist(
    (set, get) => ({
      answers: {},
      autoMode: false,
      currentPage: 1,

      setAnswer: (wordNumber: number, word: string, studentAnswer: string) => {
        const trimmedAnswer = studentAnswer.trim().toLowerCase();
        const correctWord = word.toLowerCase();
        const isCorrect = trimmedAnswer === correctWord;

        set((state) => ({
          answers: {
            ...state.answers,
            [wordNumber]: {
              wordNumber,
              word,
              studentAnswer: studentAnswer.trim(),
              isCorrect,
            },
          },
        }));
      },

      getAnswerStatus: (wordNumber: number) => {
        const answer = get().answers[wordNumber];
        if (!answer) return 'unanswered';
        return answer.isCorrect ? 'correct' : 'incorrect';
      },

      resetTest: () => set({ answers: {}, currentPage: 1 }),

      getTotalCorrect: () => {
        const answers = Object.values(get().answers);
        return answers.filter((a) => a.isCorrect === true).length;
      },

      getTotalIncorrect: () => {
        const answers = Object.values(get().answers);
        return answers.filter((a) => a.isCorrect === false).length;
      },

      getIncorrectWords: () => {
        const answers = Object.values(get().answers);
        return answers.filter((a) => a.isCorrect === false);
      },

      setAutoMode: (enabled: boolean) => set({ autoMode: enabled }),

      setCurrentPage: (page: number) => set({ currentPage: page }),

      replaceState: (snapshot: ProgressSnapshot) =>
        set({
          answers: snapshot.answers,
          autoMode: snapshot.autoMode,
          currentPage: snapshot.currentPage,
        }),
    }),
    {
      name: 'spelling-bee-storage',
    }
  )
);
