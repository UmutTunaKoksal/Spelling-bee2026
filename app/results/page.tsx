
'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useSpellingStore } from '@/store/useSpellingStore';
import { useAuth, SessionSummary } from '@/components/AuthProvider';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Home,
  RotateCcw,
  Award,
  XCircle,
  History,
  Trash2,
} from 'lucide-react';
import { WORDS } from '@/lib/words';

export default function ResultsPage() {
  const router = useRouter();
  const { username, saveSessionSummary } = useAuth();

  const {
    getTotalCorrect,
    getTotalIncorrect,
    getIncorrectWords,
    resetTest,
    replaceState,
    autoMode,
  } = useSpellingStore();

  const totalCorrect = getTotalCorrect();
  const totalIncorrect = getTotalIncorrect();
  const totalAnswered = totalCorrect + totalIncorrect;
  const incorrectWords = getIncorrectWords();

  const percentage =
    totalAnswered > 0
      ? Math.round((totalCorrect / WORDS.length) * 100)
      : 0;

  const [pastSessions, setPastSessions] = useState<SessionSummary[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [deletingSessionId, setDeletingSessionId] = useState<string | null>(null);

  // Load previous sessions
  useEffect(() => {
    let cancelled = false;

    (async () => {
      const { data, error } = await supabase
        .from('test_sessions')
        .select(
          'id, completed_at, total_correct, total_incorrect, total_words, percentage'
        )
        .order('completed_at', { ascending: false })
        .limit(20);

      if (cancelled) return;

      if (error) {
        console.error('Could not load session history:', error);
      }

      if (!error && data) {
        setPastSessions(
          data.map((s) => ({
            id: s.id,
            completedAt: s.completed_at,
            totalCorrect: s.total_correct,
            totalIncorrect: s.total_incorrect,
            totalWords: s.total_words,
            percentage: s.percentage,
          }))
        );
      }

      if (!cancelled) {
        setLoadingHistory(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Permanently delete a saved session
  const deleteSession = async (sessionId: string) => {
    if (deletingSessionId !== null) return;

    if (
      !window.confirm(
        'Permanently delete this saved session? This cannot be undone.'
      )
    ) {
      return;
    }

    setDeletingSessionId(sessionId);

    try {
      const { data, error } = await supabase
        .from('test_sessions')
        .delete()
        .eq('id', sessionId)
        .select('id');

      if (error) {
        console.error('Session deletion failed:', error);
        alert('Could not delete the session.');
        return;
      }

      if (!data?.length) {
        alert(
          'Session was not deleted. Check database permissions.'
        );
        return;
      }

      setPastSessions((previous) =>
        previous.filter((session) => session.id !== sessionId)
      );

      console.log('Session deleted successfully');
    } catch (error) {
      console.error('Session deletion failed:', error);
      alert('An unexpected error occurred.');
    } finally {
      setDeletingSessionId(null);
    }
  };

  const handleRetake = () => {
    if (
      confirm(
        'Are you sure you want to retake the spelling bee? This will clear all your answers.'
      )
    ) {
      resetTest();
      router.push('/page/1');
    }
  };

const handleArchiveAndRestart = async () => {
  const sessionName = window.prompt('Name this session:');
  if (sessionName === null) return;
  await saveSessionSummary(sessionName.trim());
  router.push('/page/1');
};

  const handleRestoreSession = (session: SessionSummary) => {
    (async () => {
      const { data, error } = await supabase
        .from('test_sessions')
        .select('answers')
        .eq('id', session.id)
        .maybeSingle();

      if (!error && data?.answers) {
        replaceState({
          answers: data.answers,
          autoMode,
          currentPage: 1,
        });

        router.push('/page/1');
      }
    })();
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-indigo-50 to-emerald-50 py-8 px-4">
      <div className="max-w-6xl mx-auto">

        <div className="mb-8">
          <Link href="/">
            <Button
              variant="outline"
              size="sm"
              className="gap-2 mb-4"
            >
              <Home className="h-4 w-4" />
              Home
            </Button>
          </Link>

          <h1 className="text-4xl font-bold text-gray-800 mb-2">
            Spelling Bee Results
          </h1>

          <p className="text-gray-600">
            Here's how you performed on the spelling bee
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">

          <Card className="p-6 bg-white border-2 border-green-200">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-green-100 rounded-full">
                <Award className="h-8 w-8 text-green-600" />
              </div>

              <div>
                <p className="text-sm text-gray-600">
                  Correct
                </p>

                <p className="text-3xl font-bold text-green-600">
                  {totalCorrect}
                </p>
              </div>
            </div>
          </Card>

          <Card className="p-6 bg-white border-2 border-red-200">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-red-100 rounded-full">
                <XCircle className="h-8 w-8 text-red-600" />
              </div>

              <div>
                <p className="text-sm text-gray-600">
                  Incorrect
                </p>

                <p className="text-3xl font-bold text-red-600">
                  {totalIncorrect}
                </p>
              </div>
            </div>
          </Card>

          <Card className="p-6 bg-white border-2 border-blue-200">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-blue-100 rounded-full">
                <RotateCcw className="h-8 w-8 text-blue-600" />
              </div>

              <div>
                <p className="text-sm text-gray-600">
                  Score
                </p>

                <p className="text-3xl font-bold text-blue-600">
                  {percentage}%
                </p>
              </div>
            </div>
          </Card>
        </div>

        {incorrectWords.length > 0 && (
          <Card className="p-6 bg-white mb-8">
            <h2 className="text-2xl font-bold text-gray-800 mb-4">
              Words to Review
            </h2>

            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-20">
                      Word #
                    </TableHead>
                    <TableHead>Your Answer</TableHead>
                    <TableHead>Correct Spelling</TableHead>
                  </TableRow>
                </TableHeader>

                <TableBody>
                  {incorrectWords.map((word) => (
                    <TableRow key={word.wordNumber}>
                      <TableCell className="font-medium">
                        #{word.wordNumber}
                      </TableCell>

                      <TableCell className="text-red-600 font-medium">
                        {word.studentAnswer || '(no answer)'}
                      </TableCell>

                      <TableCell className="text-green-600 font-medium">
                        {word.word}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Card>
        )}

        {totalAnswered === 0 && (
          <Card className="p-8 bg-white text-center">
            <p className="text-gray-600 mb-4">
              You haven't answered any words yet. Start the spelling bee to see your results!
            </p>

            <Link href="/page/1">
              <Button className="bg-blue-600 hover:bg-blue-700">
                Start Spelling Bee
              </Button>
            </Link>
          </Card>
        )}

        {!loadingHistory && pastSessions.length > 0 && (
          <Card className="p-6 bg-white mb-8">

            <h2 className="text-2xl font-bold text-gray-800 mb-4 flex items-center gap-2">
              <History className="h-6 w-6 text-indigo-600" />
              Previous Sessions
            </h2>

            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Correct</TableHead>
                    <TableHead>Incorrect</TableHead>
                    <TableHead>Score</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>

                <TableBody>
                  {pastSessions.map((s) => (
                    <TableRow key={s.id}>

                      <TableCell>
                        {new Date(s.completedAt).toLocaleDateString(
                          undefined,
                          {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          }
                        )}
                      </TableCell>

                      <TableCell className="text-green-600 font-medium">
                        {s.totalCorrect}
                      </TableCell>

                      <TableCell className="text-red-600 font-medium">
                        {s.totalIncorrect}
                      </TableCell>

                      <TableCell className="font-medium">
                        {s.percentage}%
                      </TableCell>

                      <TableCell>
                        <div className="flex items-center gap-2">

                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleRestoreSession(s)}
                          >
                            Load answers
                          </Button>

                          <Button
                            variant="outline"
                            size="sm"
                            disabled={deletingSessionId !== null}
                            className="text-red-600 border-red-300 hover:bg-red-50 gap-1"
                            onClick={() => deleteSession(s.id)}
                          >
                            <Trash2 className="h-4 w-4" />
                            {deletingSessionId === s.id
                              ? 'Deleting...'
                              : 'Delete'}
                          </Button>

                        </div>
                      </TableCell>

                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Card>
        )}

        <div className="flex flex-col sm:flex-row gap-4 justify-center">

          {totalAnswered > 0 && (
            <Button
              onClick={handleArchiveAndRestart}
              className="bg-indigo-600 hover:bg-indigo-700 gap-2"
              size="lg"
            >
              <History className="h-5 w-5" />
              Save Session &amp; Start New
            </Button>
          )}

          <Button
            onClick={handleRetake}
            className="bg-blue-600 hover:bg-blue-700 gap-2"
            size="lg"
          >
            <RotateCcw className="h-5 w-5" />
            Retake Spelling Bee
          </Button>

          <Link href="/page/1">
            <Button variant="outline" size="lg">
              Continue Spelling Bee
            </Button>
          </Link>

        </div>

        {username && (
          <p className="text-center text-sm text-gray-500 mt-6">
            Signed in as {username} — your progress is saved automatically.
          </p>
        )}

      </div>
    </div>
  );
}
